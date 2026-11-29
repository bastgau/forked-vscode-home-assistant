import * as assert from "assert";
import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import WebSocket from "ws";

/**
 * The prebuilt binaries of native addons (bufferutil, utf-8-validate) use CPU instructions
 * such as AVX2: on a CPU or an emulator without them the language server was killed with
 * SIGILL while talking to Home Assistant. ws falls back to plain JavaScript without them.
 */
suite("No native modules Tests", () => {
  const root = path.resolve(__dirname, "..", "..", "..");

  const findNativeBinaries = (directory: string): string[] => {
    const found: string[] = [];
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        found.push(...findNativeBinaries(fullPath));
      } else if (entry.name.endsWith(".node")) {
        found.push(fullPath);
      }
    }
    return found;
  };

  test("production dependencies ship no native binary", () => {
    const productionPackages = execSync("npm ls --omit=dev --all --parseable", {
      cwd: root,
      encoding: "utf8",
    })
      .split("\n")
      .filter((line) => line.trim() !== "" && line !== root);

    const binaries = productionPackages.flatMap((packagePath) =>
      findNativeBinaries(packagePath).map((file) => path.relative(root, file)),
    );

    assert.deepStrictEqual([...new Set(binaries)], []);
  });

  test("ws works without its optional native addons", () => {
    assert.strictEqual(typeof WebSocket, "function");
  });
});
