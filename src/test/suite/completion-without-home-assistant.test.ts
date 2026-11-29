import * as assert from "assert";
import { TextDocument } from "vscode-languageserver-textdocument";
import { getLanguageService } from "yaml-language-server/out/server/src/languageservice/yamlLanguageService";
import { HomeAssistantLanguageService } from "../../language-service/src/haLanguageService";
import { HaConnection } from "../../language-service/src/home-assistant/haConnection";

/**
 * When Home Assistant is not configured or cannot be reached, HaConnection
 * rejects with `undefined` (no connection) or with a numeric error code from
 * home-assistant-js-websocket (e.g. 1 = ERR_CANNOT_CONNECT, 2 = ERR_INVALID_AUTH).
 * None of them is an Error, so a completion request that let them through failed
 * with "-32603 Request textDocument/completion failed unexpectedly without
 * providing any details". Completion must keep working without Home Assistant.
 */
suite("Completion without Home Assistant", () => {
  const text = `automation:
  - trigger:
      - trigger: state
        entity_id:
    action:
      - action:
        target:
          area_id:
`;
  const document = TextDocument.create(
    "file:///completion-without-home-assistant.yaml",
    "home-assistant",
    1,
    text,
  );
  const positions = {
    entity_id: { line: 3, character: 19 },
    action: { line: 5, character: 16 },
    area_id: { line: 7, character: 19 },
  };

  const createLanguageService = (haConnection: unknown): HomeAssistantLanguageService => {
    const yamlLanguageService = getLanguageService({
      schemaRequestService: async () => "",
      workspaceContext: { resolveRelativePath: (relativePath: string) => relativePath },
    } as any);

    return new HomeAssistantLanguageService(
      yamlLanguageService,
      { getAllFiles: (): [] => [], getFileAccessor: () => ({ getFileContents: async () => "" }) } as any,
      haConnection as any,
      [],
      { getSchemaContributions: async (): Promise<[]> => [] } as any,
      () => { /* mock sendDiagnostics */ },
      () => { /* mock diagnoseAllFiles */ },
      { isConfigured: false } as any,
    );
  };

  const rejectingConnection = (reason: unknown): unknown => {
    const reject = async (): Promise<never> => {
      throw reason;
    };
    return {
      getAreaCompletions: reject,
      getEntityCompletions: reject,
      getDomainCompletions: reject,
      getFloorCompletions: reject,
      getLabelCompletions: reject,
      getServiceCompletions: reject,
    };
  };

  test("real HaConnection without configuration rejects with undefined (precondition)", async () => {
    const haConnection = new HaConnection({ isConfigured: false } as any);

    await assert.rejects(
      haConnection.getEntityCompletions(),
      (reason: unknown) => reason === undefined,
    );
  });

  test("completion works when Home Assistant is not configured", async () => {
    const languageService = createLanguageService(
      new HaConnection({ isConfigured: false } as any),
    );

    for (const [property, position] of Object.entries(positions)) {
      const completions = await languageService.onCompletion(document, position);
      assert.ok(Array.isArray(completions.items), `No completion list for ${property}`);
    }
  });

  for (const [label, reason] of [
    ["undefined (no connection)", undefined],
    ["1 (ERR_CANNOT_CONNECT)", 1],
    ["2 (ERR_INVALID_AUTH)", 2],
  ] as const) {
    test(`completion falls back to the schema completions when Home Assistant rejects with ${label}`, async () => {
      const languageService = createLanguageService(rejectingConnection(reason));
      const none = async (): Promise<[]> => [];
      const withoutHomeAssistant = createLanguageService({
        getAreaCompletions: none,
        getEntityCompletions: none,
        getDomainCompletions: none,
        getFloorCompletions: none,
        getLabelCompletions: none,
        getServiceCompletions: none,
      });

      for (const [property, position] of Object.entries(positions)) {
        const completions = await languageService.onCompletion(document, position);
        const expected = await withoutHomeAssistant.onCompletion(document, position);
        assert.deepStrictEqual(
          completions.items.map((item) => item.label),
          expected.items.map((item) => item.label),
          `Unexpected completions for ${property}`,
        );
      }
    });
  }
});
