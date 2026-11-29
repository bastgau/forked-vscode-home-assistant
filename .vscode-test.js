// .vscode-test.js
const { defineConfig } = require('@vscode/test-cli');
const os = require('os');
const path = require('path');

module.exports = defineConfig({
  label: 'Home Assistant Extension Tests',
  files: 'out/test/**/*.test.js',
  workspaceFolder: './test-workspace',
  mocha: {
    ui: 'tdd',
    timeout: 20000,
    color: true
  },
  // Use stable version of VS Code, except on macOS: since VS Code 1.131.0 the
  // macOS executable is "Contents/MacOS/Code", while @vscode/test-electron
  // (2.5.2) still starts "Contents/MacOS/Electron" (spawn ... ENOENT).
  // 1.130.0 is the last version that still ships it. Remove this once
  // @vscode/test-electron supports the new name.
  version: process.platform === 'darwin' ? '1.130.0' : 'stable',
  // Use Insiders version for development (uncomment to use Insiders)
  // version: 'insiders',
  // Disable all other extensions during tests
  launchArgs: [
    '--disable-extensions',
    // VS Code creates a unix socket in its user data directory, and the path of a socket is
    // limited to 103 characters on macOS. The default directory is inside the checkout
    // (<runner>/work/<repo>/<repo>/.vscode-test/user-data), which is too long when the
    // repository has a long name: "listen EINVAL" and no test runs.
    `--user-data-dir=${path.join(os.tmpdir(), 'vscode-ha-test')}`
  ]
});
