import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";

const EDGE = [process.env.ACP_TEST_BROWSER ?? "", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome"].find(
  (path) => path && existsSync(path)
)!;
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" };
type Reply = { status?: number; body?: unknown; drop?: boolean; wait_ms?: number };

/** Opens a page of the UI in a real, headless browser. The API behind it is replaced. */
export async function open_page(page: string, api: (method: string, url: string, body: unknown) => Reply) {
  const server = createServer((request, response) => {
    let raw = "";
    request.on("data", (chunk) => (raw += chunk));
    request.on("end", () => {
      const path = request.url!.split("?")[0]!;
      const file = join("apps/acp-ui/public", path);
      if (!path.startsWith("/api/")) {
        const found = existsSync(file);
        response.writeHead(found ? 200 : 404, { "content-type": TYPES[extname(file)] ?? "text/plain" }).end(found ? readFileSync(file) : "");
        return;
      }
      const reply = api(request.method!, request.url!, raw ? JSON.parse(raw) : undefined);
      setTimeout(() => {
        if (reply.drop) {
          request.socket.destroy();
        } else {
          response.writeHead(reply.status ?? 200, { "content-type": "application/json" }).end(JSON.stringify(reply.body));
        }
      }, reply.wait_ms ?? 0);
    });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const profile = mkdtempSync(join(tmpdir(), "acp-browser-"));
  const browser = spawn(EDGE, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "--disable-extensions", "about:blank"]);
  const port = await new Promise<string>((done, fail) => {
    let text = "";
    browser.stderr.on("data", (chunk) => {
      const match = /ws:\/\/127\.0\.0\.1:(\d+)/.exec((text += chunk));
      if (match) {
        done(match[1]!);
      }
    });
    setTimeout(() => fail(new Error(`The browser did not start: ${text}`)), 30_000);
  });
  const target = ((await (await fetch(`http://127.0.0.1:${port}/json`)).json()) as Array<{ type: string; webSocketDebuggerUrl: string }>).find(
    ({ type }) => type === "page"
  )!;
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done) => socket.addEventListener("open", done));
  let count = 0;
  const waiting = new Map<number, (value: Record<string, never>) => void>();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(String(data));
    waiting.get(message.id)?.(message.result);
  });
  const send = (method: string, params: object = {}) =>
    new Promise<Record<string, never>>((done) => {
      waiting.set(++count, done);
      socket.send(JSON.stringify({ id: count, method, params }));
    });
  const run = async <T>(code: string): Promise<T> => {
    const { result, exceptionDetails } = (await send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true })) as unknown as {
      result: { value: T };
      exceptionDetails?: { exception?: { description?: string } };
    };
    if (exceptionDetails) {
      throw new Error(exceptionDetails.exception?.description ?? "The page failed");
    }
    return result.value;
  };
  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: "window.questions = []; window.answer = true; window.confirm = (text) => { window.questions.push(text); return window.answer; };"
  });
  await send("Page.navigate", { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/${page}` });
  return {
    run,
    async until(code: string): Promise<void> {
      for (let index = 0; index < 100; index += 1) {
        if (await run<boolean>(`Boolean(${code})`)) {
          return;
        }
        await new Promise((done) => setTimeout(done, 50));
      }
      throw new Error(`Never true: ${code}. Page: ${await run("document.body.innerText")}`);
    },
    async close(): Promise<void> {
      const ended = new Promise((done) => browser.once("exit", done));
      void send("Browser.close");
      const late = setTimeout(() => browser.kill(), 5_000);
      if (browser.exitCode === null) {
        await ended;
      }
      clearTimeout(late);
      server.closeAllConnections();
      server.close();
      rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  };
}
