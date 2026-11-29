import * as fs from "fs";
import * as path from "path";
import * as l10n from "@vscode/l10n";

/**
 * yaml-language-server reports its diagnostics with l10n keys
 * (e.g. "patternWarning", "incorrectType") and relies on its own language
 * server to load the matching message bundle. This extension only uses its
 * language service, so the bundle has to be loaded here, otherwise the raw
 * keys are shown to the user instead of the messages.
 */
export function configureYamlLanguageServiceL10n(locale?: string): void {
  try {
    const l10nFolder = path.join(
      path.dirname(require.resolve("yaml-language-server/package.json")),
      "l10n",
    );
    const language = (locale ?? "en").toLowerCase();
    const candidates = [
      `bundle.l10n.${language}.json`,
      `bundle.l10n.${language.split("-")[0]}.json`,
      "bundle.l10n.json",
    ].map((file) => path.join(l10nFolder, file));
    const bundle = candidates.find((file) => fs.existsSync(file));

    if (bundle) {
      l10n.config({ fsPath: bundle });
    }
  } catch (error) {
    console.log(`Could not load the yaml-language-server messages: ${error}`);
  }
}
