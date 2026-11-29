import * as assert from "assert";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { pathToFileURL } from "url";
import { TextDocument } from "vscode-languageserver-textdocument";
import { getLanguageService } from "yaml-language-server/out/server/src/languageservice/yamlLanguageService";
import { HomeAssistantLanguageService } from "../../language-service/src/haLanguageService";
import { SchemaServiceForIncludes } from "../../language-service/src/schemas/schemaService";

/**
 * Files included from configuration.yaml (e.g. "binary_sensor: !include_dir_merge_list
 * configuration_binary_sensors/") are validated against the schema of their integration.
 * typescript-json-schema used to generate the automation schema for most of them
 * (binary_sensor, sensor, light, switch, script...) because several files declared a
 * `File` type, so every key of a valid entry was reported as "DisallowedExtraPropWarning".
 */
suite("Integration File Schemas Tests", () => {
  const files: { [mappingPath: string]: string } = {
    "configuration.yaml/binary_sensor": `- platform: rest
  name: "GitHub - docstring-linter - CI [main]"
  unique_id: github_docstring_linter_ci_main
  resource: "https://api.github.com/repos/bastgau/docstring-linter/actions/workflows/ci.yml/runs?branch=main&status=completed&per_page=1"
  headers: &github_headers
    Authorization: !secret github_api_authorization
    Accept: application/vnd.github+json
    X-GitHub-Api-Version: "2022-11-28"
  value_template: >-
    {% set r = value_json.workflow_runs | default([], true) %}
    {{ r | length > 0 and r[0].conclusion in ['failure', 'timed_out', 'startup_failure'] }}
  device_class: problem
  scan_interval: 900
- platform: rest
  name: "GitHub - docstring-linter - CI [dev]"
  unique_id: github_docstring_linter_ci_dev
  resource: "https://api.github.com/repos/bastgau/docstring-linter/actions/workflows/ci.yml/runs?branch=dev&status=completed&per_page=1"
  headers: *github_headers
  value_template: "{{ value_json.total_count > 0 }}"
  device_class: problem
`,
    "configuration.yaml/sensor": `- platform: rest
  name: GitHub stars
  resource: https://api.github.com/repos/home-assistant/core
  value_template: "{{ value_json.stargazers_count }}"
  scan_interval: 3600
`,
    "configuration.yaml/light": `- platform: hue_custom
  host: 192.168.1.10
`,
    "configuration.yaml/switch": `- platform: command_line_custom
  switches:
    garage:
      command_on: "echo on"
`,
    "configuration.yaml/camera": `- platform: generic
  still_image_url: https://example.com/snapshot.jpg
`,
    "configuration.yaml/template": `- triggers:
    - trigger: time_pattern
      minutes: "/1"
  conditions:
    - condition: template
      value_template: "{{ now() - states('sensor.uptime') | as_datetime > timedelta(minutes=5) }}"
  sensor:
    - name: "Unavailable Entities Not Flagged"
      unique_id: unavailable_entities_not_flagged
      icon: mdi:alert-circle-outline
      state_class: measurement
      variables:
        ignored: >
          {{ (label_entities('known_offline')
              + label_entities('experimental')) | unique | list }}
        unavailable: >
          {{ states | selectattr('state','eq','unavailable')
                    | rejectattr('entity_id','in',ignored)
                    | map(attribute='entity_id') | list }}
      state: "{{ unavailable | count }}"
      attributes:
        entities: "{{ unavailable }}"
- trigger_variables:
    prefix: kitchen
  triggers:
    - trigger: event
      event_type: "{{ prefix }}_motion"
  variables:
    label: "{{ prefix }} motion"
  actions:
    - action: logbook.log
      data:
        name: Kitchen
        message: "{{ label }}"
  binary_sensor:
    - name: "Kitchen motion"
      variables:
        my_entity: sensor.watts
      state: "{{ my_entity | has_value }}"
`,
    "configuration.yaml/script": `notify_me:
  alias: Notify me
  sequence:
    - delay: 1
`,
  };

  let tempDir: string;
  let documents: { [mappingPath: string]: TextDocument };
  let languageService: HomeAssistantLanguageService;

  setup(async () => {
    tempDir = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "ha-integration-files-")),
    );
    documents = {};
    const haFiles: { filename: string; path: string }[] = [];
    for (const [mappingPath, content] of Object.entries(files)) {
      const filename = path.join(tempDir, `${mappingPath.split("/")[1]}.yaml`);
      fs.writeFileSync(filename, content);
      haFiles.push({ filename, path: mappingPath });
      documents[mappingPath] = TextDocument.create(
        pathToFileURL(filename).toString(),
        "home-assistant",
        1,
        content,
      );
    }

    const yamlLanguageService = getLanguageService({
      schemaRequestService: async () => "",
      workspaceContext: { resolveRelativePath: (relativePath: string) => relativePath },
    } as any);
    // Not connected to Home Assistant: the entity/area/... validations are skipped.
    const haConnection = {
      getHassEntities: async (): Promise<undefined> => undefined,
      getAreaCompletions: async (): Promise<[]> => [],
      getDeviceCompletions: async (): Promise<[]> => [],
      getFloorCompletions: async (): Promise<[]> => [],
      getLabelCompletions: async (): Promise<[]> => [],
      getHassServices: async (): Promise<undefined> => undefined,
    };

    languageService = new HomeAssistantLanguageService(
      yamlLanguageService,
      {
        getAllFiles: () => haFiles,
        getFileAccessor: () => ({ getFileContents: async (): Promise<string> => "" }),
      } as any,
      haConnection as any,
      [],
      await SchemaServiceForIncludes.create(),
      () => { /* mock sendDiagnostics */ },
      () => { /* mock diagnoseAllFiles */ },
      { isConfigured: true, autoRenderTemplates: true } as any,
    );
    await languageService.findAndApplySchemas();
  });

  teardown(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  for (const mappingPath of Object.keys(files)) {
    test(`valid ${mappingPath.split("/")[1]} file has no diagnostics`, async () => {
      const document = documents[mappingPath];
      const diagnostics = await languageService.getDiagnostics(document);

      assert.deepStrictEqual(
        diagnostics.map((d) => ({
          line: d.range.start.line + 1,
          text: document.getText().split("\n")[d.range.start.line],
          message: d.message,
          source: d.source,
        })),
        [],
      );
    });
  }

  test("an unknown key in a template block is still reported", async () => {
    const document = TextDocument.create(
      documents["configuration.yaml/template"].uri,
      "home-assistant",
      2,
      files["configuration.yaml/template"].replace("  triggers:", "  triggerz:"),
    );

    const diagnostics = await languageService.getDiagnostics(document);

    assert.ok(
      diagnostics.some((d) => document.getText().split("\n")[d.range.start.line].includes("triggerz")),
      `Expected "triggerz" to be reported, got: ${JSON.stringify(diagnostics.map((d) => [d.range.start.line + 1, d.message]))}`,
    );
  });

  test("invalid platform in a binary_sensor file is still reported", async () => {
    const document = TextDocument.create(
      documents["configuration.yaml/binary_sensor"].uri,
      "home-assistant",
      2,
      files["configuration.yaml/binary_sensor"].replace(
        "- platform: rest",
        "- platform: not a valid platform",
      ),
    );

    const diagnostics = await languageService.getDiagnostics(document);

    assert.ok(
      diagnostics.some((d) => d.range.start.line === 0),
      `Expected the invalid platform (line 1) to be reported, got: ${JSON.stringify(diagnostics.map((d) => [d.range.start.line + 1, d.message]))}`,
    );
  });
});
