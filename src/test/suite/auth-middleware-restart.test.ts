import * as assert from "assert";
import * as vscode from "vscode";
import { DidChangeConfigurationNotification } from "vscode-languageserver-protocol";
import { AuthMiddleware } from "../../auth/middleware";

/**
 * The language client creates a new connection each time the language server (re)starts,
 * e.g. after a crash. The token and the URL are injected by a middleware installed on the
 * connection: a restarted server received none and was left "Not Configured".
 */
suite("Auth middleware on server restart Tests", () => {
  const context = {
    secrets: {
      get: async (key: string): Promise<string> =>
        key.toLowerCase().includes("token") ? "secret-token" : "http://homeassistant.local:8123",
      store: async (): Promise<void> => undefined,
      delete: async (): Promise<void> => undefined,
    },
  } as unknown as vscode.ExtensionContext;

  const createConnection = (): { connection: any; sent: any[] } => {
    const sent: any[] = [];
    const connection = {
      sendRequest: async (): Promise<undefined> => undefined,
      sendNotification: async (type: unknown, params: unknown): Promise<void> => {
        sent.push({ type, params });
      },
    };
    return { connection, sent };
  };

  const configurationsSent = (sent: any[]): any[] =>
    sent.filter((message) => message.type === DidChangeConfigurationNotification.type);

  test("a new connection (restarted server) receives the token and the URL", async () => {
    const first = createConnection();
    await AuthMiddleware.install(context, first.connection);

    const restarted = createConnection();
    await AuthMiddleware.install(context, restarted.connection);

    for (const { sent } of [first, restarted]) {
      const configurations = configurationsSent(sent);
      assert.strictEqual(configurations.length, 1);
      assert.strictEqual(
        configurations[0].params.settings["vscode-home-assistant"].longLivedAccessToken,
        "secret-token",
      );
      assert.strictEqual(
        configurations[0].params.settings["vscode-home-assistant"].hostUrl,
        "http://homeassistant.local:8123",
      );
    }
  });

  test("installing twice on the same connection does not send the token twice", async () => {
    const { connection, sent } = createConnection();
    await AuthMiddleware.install(context, connection);
    await AuthMiddleware.install(context, connection);

    assert.strictEqual(configurationsSent(sent).length, 1);
  });
});
