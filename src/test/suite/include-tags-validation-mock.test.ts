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
 * yaml-language-server validates the value of a tagged scalar without its tag:
 * for "sensor: !include_dir_merge_list sensors/" the schema only sees "sensors/".
 * Those values can never match the integration schema, so the diagnostics on
 * them must be dropped for every include tag, not only for "!include".
 */
suite("Include Tags Validation Mock Tests", () => {
  const configuration = `homeassistant:
  name: Home
  customize: !include_dir_merge_named configuration_customize/
  customize_glob: !include_dir_merge_named configuration_customize_glob/
automation: !include automations.yaml
binary_sensor: !include_dir_merge_list configuration_binary_sensors/
sensor: !include_dir_merge_list configuration_sensors/
template: !include_dir_merge_list configuration_templates/
light: !include_dir_list configuration_lights/
group: !include_dir_named configuration_groups/
script:   !include_dir_merge_named configuration_scripts/
`;

  let tempDir: string;
  let document: TextDocument;
  let yamlLanguageService: ReturnType<typeof getLanguageService>;
  let languageService: HomeAssistantLanguageService;

  setup(async () => {
    tempDir = fs.realpathSync(
      fs.mkdtempSync(path.join(os.tmpdir(), "ha-include-tags-")),
    );
    const configurationFile = path.join(tempDir, "configuration.yaml");
    fs.writeFileSync(configurationFile, configuration);

    document = TextDocument.create(
      pathToFileURL(configurationFile).toString(),
      "home-assistant",
      1,
      configuration,
    );

    yamlLanguageService = getLanguageService({
      schemaRequestService: async () => "",
      workspaceContext: { resolveRelativePath: (relativePath: string) => relativePath },
    } as any);

    const haConfig = {
      getAllFiles: () => [
        { filename: configurationFile, path: "configuration.yaml" },
      ],
      getFileAccessor: () => ({
        getFileContents: async (): Promise<string> => "",
      }),
    };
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
      haConfig as any,
      haConnection as any,
      [],
      await SchemaServiceForIncludes.create(),
      () => { /* mock sendDiagnostics */ },
      () => { /* mock diagnoseAllFiles */ },
      { isConfigured: true, autoRenderTemplates: true } as any,
    );

    // Applies the configuration.yaml schema and the custom YAML tags,
    // exactly like the extension does at runtime.
    await languageService.findAndApplySchemas();
  });

  teardown(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  test("schema validation flags the values of include tags (precondition)", async () => {
    // Guards against a test that passes only because no schema was applied.
    const rawDiagnostics = await yamlLanguageService.doValidation(document, false);
    const flaggedLines = new Set(rawDiagnostics.map((d) => d.range.start.line));

    for (let line = 2; line <= 10; line++) {
      assert.ok(
        flaggedLines.has(line),
        `Expected yaml-language-server to flag line ${line + 1}: '${configuration.split("\n")[line]}'`,
      );
    }
  });

  test("no diagnostics are reported for any include tag", async () => {
    const diagnostics = await languageService.getDiagnostics(document);

    assert.deepStrictEqual(
      diagnostics.map((d) => ({
        line: d.range.start.line + 1,
        text: configuration.split("\n")[d.range.start.line],
        message: d.message,
      })),
      [],
    );
  });

  test("real schema errors next to include tags are still reported", async () => {
    const invalidConfiguration = configuration.replace(
      "  name: Home\n",
      "  name: Home\n  unit_system: not_a_unit_system\n",
    );
    const invalidDocument = TextDocument.create(
      document.uri,
      "home-assistant",
      2,
      invalidConfiguration,
    );

    const diagnostics = await languageService.getDiagnostics(invalidDocument);

    assert.deepStrictEqual(
      [...new Set(diagnostics.map((d) => d.range.start.line + 1))],
      [3],
      `Expected only the invalid unit_system (line 3) to be reported, got: ${JSON.stringify(diagnostics.map((d) => [d.range.start.line + 1, d.message]))}`,
    );
  });
});
