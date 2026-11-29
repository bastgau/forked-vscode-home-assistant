import * as assert from "assert";
import * as l10n from "@vscode/l10n";
import { TextDocument } from "vscode-languageserver-textdocument";
import { getLanguageService } from "yaml-language-server/out/server/src/languageservice/yamlLanguageService";
import { configureYamlLanguageServiceL10n } from "../../server/yamlL10n";

suite("yaml-language-server messages", () => {
  const getPatternMessage = async (): Promise<string> => {
    const yamlLanguageService = getLanguageService({
      schemaRequestService: async () => "",
      workspaceContext: { resolveRelativePath: (relativePath: string) => relativePath },
    } as any);
    yamlLanguageService.configure({
      validate: true,
      schemas: [
        {
          uri: "http://schemas.test/pattern",
          fileMatch: ["*.yaml"],
          schema: {
            type: "object",
            properties: { name: { type: "string", pattern: "^a+$" } },
          },
        },
      ],
    });
    const document = TextDocument.create("file:///test.yaml", "yaml", 1, "name: b\n");
    const diagnostics = await yamlLanguageService.doValidation(document, false);
    assert.strictEqual(diagnostics.length, 1, JSON.stringify(diagnostics));
    return diagnostics[0].message;
  };

  teardown(() => {
    // The l10n bundle is global to the process, do not leak it into other tests.
    l10n.config({ contents: {} });
  });

  test("shows the English message instead of the l10n key", async () => {
    configureYamlLanguageServiceL10n("en");

    assert.strictEqual(
      await getPatternMessage(),
      "String does not match the pattern of \"^a+$\".",
    );
  });

  test("falls back from a regional locale to its language", async () => {
    configureYamlLanguageServiceL10n("fr-FR");

    assert.strictEqual(
      await getPatternMessage(),
      "La chaîne ne correspond pas au modèle de '^a+$'.",
    );
  });

  test("falls back to English for an unknown locale", async () => {
    configureYamlLanguageServiceL10n("xx");

    assert.strictEqual(
      await getPatternMessage(),
      "String does not match the pattern of \"^a+$\".",
    );
  });
});
