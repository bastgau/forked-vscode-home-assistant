import * as assert from "assert";
import { TextDocument } from "vscode-languageserver-textdocument";
import { getLanguageService } from "yaml-language-server/out/server/src/languageservice/yamlLanguageService";
import { HomeAssistantLanguageService } from "../../language-service/src/haLanguageService";

/**
 * The validations of entities, areas, devices, floors, labels and actions looked for the
 * property of a "- value" line by walking up the previous lines until a blank line, so
 * every "- key: value" item that followed an "area_id:" list (the automations of
 * automations.yaml have no blank line between them) was reported as an unknown area.
 */
suite("Multi-line list validation Mock Tests", () => {
  const automations = `- id: '1619871139170'
  alias: 'Light - Kitchen: auto turn off'
  triggers:
  - entity_id:
    - binary_sensor.human_detector_cuisine_occupancy
    to: 'off'
    for:
      hours: 0
      minutes: 0
      seconds: 30
    trigger: state
  conditions:
  - condition: state
    entity_id: binary_sensor.human_detector_cuisine_occupancy
    state: 'off'
  actions:
  - data: {}
    action: light.turn_off
    target:
      area_id:
      - cuisine
      - buanderie
  mode: single
- id: '1619871270146'
  alias: 'Light - Kitchen: auto turn on'
  triggers:
  - entity_id:
    - binary_sensor.human_detector_cuisine_occupancy
    to: 'on'
    trigger: state
  - entity_id:
    - sensor.brightness_0x04cf8cdf3c7cbf7a_illuminance
    below: 20
    trigger: numeric_state
  conditions:
  - condition: and
    conditions:
    - condition: numeric_state
      entity_id: sensor.brightness_0x04cf8cdf3c7cbf7a_illuminance
      below: 25
    - condition: state
      entity_id: binary_sensor.human_detector_cuisine_occupancy
      state: 'on'
  actions:
  - target:
      entity_id:
      - light.light_0x001788010c04a761
    data: {}
    action: light.turn_on
  mode: single
`;

  const entities = [
    "binary_sensor.human_detector_cuisine_occupancy",
    "sensor.brightness_0x04cf8cdf3c7cbf7a_illuminance",
    "light.light_0x001788010c04a761",
  ];

  const createLanguageService = (): HomeAssistantLanguageService => {
    const yamlLanguageService = getLanguageService({
      schemaRequestService: async () => "",
      workspaceContext: { resolveRelativePath: (relativePath: string) => relativePath },
    } as any);
    const entityMap = Object.fromEntries(
      entities.map((id) => [id, { entity_id: id, attributes: {} }]),
    );
    const haConnection = {
      getHassEntities: async (): Promise<unknown> => entityMap,
      getAreaCompletions: async (): Promise<{ label: string }[]> => [
        { label: "cuisine" },
        { label: "buanderie" },
      ],
      getDeviceCompletions: async (): Promise<[]> => [],
      getFloorCompletions: async (): Promise<[]> => [],
      getLabelCompletions: async (): Promise<[]> => [],
      getHassServices: async (): Promise<undefined> => undefined,
    };

    return new HomeAssistantLanguageService(
      yamlLanguageService,
      {
        getAllFiles: (): [] => [],
        getFileAccessor: () => ({ getFileContents: async (): Promise<string> => "" }),
      } as any,
      haConnection as any,
      [],
      { getSchemaContributions: async (): Promise<[]> => [] } as any,
      () => { /* mock sendDiagnostics */ },
      () => { /* mock diagnoseAllFiles */ },
      { isConfigured: true, autoRenderTemplates: true } as any,
    );
  };

  const diagnose = async (text: string): Promise<{ line: number; text: string; message: string }[]> => {
    const document = TextDocument.create("file:///automations.yaml", "home-assistant", 1, text);
    const diagnostics = await createLanguageService().getDiagnostics(document);
    const lines = text.split("\n");
    return diagnostics
      .filter((d) => d.source === "home-assistant")
      .map((d) => ({
        line: d.range.start.line + 1,
        text: lines[d.range.start.line],
        message: d.message,
      }));
  };

  test("valid automations that follow each other without a blank line have no diagnostics", async () => {
    assert.deepStrictEqual(await diagnose(automations), []);
  });

  test("an unknown area in an area_id list is still reported", async () => {
    const diagnostics = await diagnose(
      automations.replace("      - buanderie", "      - inconnue"),
    );

    assert.deepStrictEqual(
      diagnostics.map((d) => [d.line, d.message]),
      [[22, "Area 'inconnue' does not exist in your Home Assistant instance"]],
    );
  });

  test("an unknown entity in an entity_id list is still reported", async () => {
    const diagnostics = await diagnose(
      automations.replace("- light.light_0x001788010c04a761", "- light.inconnue"),
    );

    assert.deepStrictEqual(
      diagnostics.map((d) => d.line),
      [47],
      JSON.stringify(diagnostics),
    );
  });
});
