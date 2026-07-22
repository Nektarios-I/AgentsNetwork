import { buildApp } from "./server.ts";

const port = Number.parseInt(process.env.ACP_UI_PORT ?? "3080", 10);
const host = process.env.ACP_UI_HOST ?? "127.0.0.1";

const app = await buildApp();

try {
  await app.listen({ port, host });
  console.log(`[acp-ui] listening on http://${host}:${port}`);
} catch (error) {
  console.error(`[acp-ui] failed to start: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}
