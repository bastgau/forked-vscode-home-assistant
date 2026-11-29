// eslint.config.mjs
import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import prettierConfig from "eslint-config-prettier";
import stylistic from "@stylistic/eslint-plugin";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/**
 * Converts a .gitignore pattern to an ESLint (flat config) ignore pattern,
 * following the same rules as `includeIgnoreFile` of @eslint/compat:
 * - a pattern without a slash, or with only a trailing one, matches at any depth;
 * - a leading slash anchors the pattern to the root of the repository;
 * - a leading `!` keeps negating the pattern.
 */
function gitignoreToEslintPattern(line) {
  const negated = line.startsWith("!");
  const pattern = (negated ? line.slice(1) : line).trimEnd();
  const slashIndex = pattern.indexOf("/");
  const anyDepth = slashIndex < 0 || slashIndex === pattern.length - 1 ? "**/" : "";
  const fromRoot = slashIndex === 0 ? pattern.slice(1) : pattern;
  return `${negated ? "!" : ""}${anyDepth}${fromRoot}`;
}

// Files ignored by git (e.g. the generated src/language-service/dist) are not linted
let gitignorePatterns = [];
try {
  gitignorePatterns = readFileSync(`${__dirname}/.gitignore`, "utf8")
    .split(/\r?\n/)
    .filter(line => line.trim() !== "" && !line.startsWith("#"))
    .map(gitignoreToEslintPattern);
} catch {
  // Could not read the .gitignore file: only the patterns below are ignored
}

export default tseslint.config(
  {
    // An object with only `ignores` holds global ignores: these files are not linted at all
    ignores: ["**/node_modules/**", "**/out/**", ...gitignorePatterns],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  ...tseslint.configs.stylistic,
  prettierConfig,
  {
    plugins: {
      "@stylistic": stylistic
    },
    languageOptions: {
      ecmaVersion: 2020,
      sourceType: "module",
    },
    rules: {
      // Base rules
      "curly": "warn",
      
      // TypeScript rules
      "@typescript-eslint/no-explicit-any": 0,
      "@typescript-eslint/no-unused-vars": ["warn", { "argsIgnorePattern": "^_" }],
      "@typescript-eslint/consistent-indexed-object-style": 0, // Allow index signatures
      
      // Stylistic rules
      "@stylistic/semi": ["warn", "always"],
      "@stylistic/quotes": ["warn", "double"],
      "@stylistic/indent": ["warn", 2],
    },
  },
);
