import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createContext, runInContext } from "node:vm";
import { expect, it } from "vitest";

const folder = join(import.meta.dirname, "..", "public");
const EVIL = `"><img src=x onerror=alert(1)>`;

const run = {
  id: EVIL, runId: EVIL, taskId: EVIL, adapterId: EVIL, adapter: EVIL, state: EVIL, risk_tier: EVIL, phase: EVIL, actor: EVIL,
  cycle: EVIL, cycle_reason: EVIL, next_action: EVIL, last_review_verdict: EVIL, updatedAt: EVIL, submittedAt: EVIL, objective: EVIL,
  findings: [{ classification: EVIL, summary: EVIL }],
  collaboration_summary: { compact_summary: EVIL },
  waiting: { kind: EVIL, ref_id: EVIL, reason: EVIL },
  usage_summary: { request_count: EVIL },
  budget_status: { enabled: true, state: EVIL, pause_reason: EVIL }
};
const item = { id: EVIL, run_id: EVIL, risk_tier: EVIL, kind: EVIL, requested_human_action: EVIL, question: EVIL };
const answer = {
  ok: true, state: EVIL, terminal: true, run, runs: [run], integrationModes: { [EVIL]: EVIL },
  events: [{ occurredAt: EVIL, type: EVIL, source: EVIL, payload: { text: EVIL } }],
  attention: { count: 1, approvals: [item], human_requests: [item] }
};

/** Runs the page's own scripts and returns all HTML they wrote. */
async function written_html(page: string, body: object): Promise<string> {
  const written: string[] = [];
  const nodes = new Map<string, object>();
  const node = (id: string) => {
    if (!nodes.has(id)) {
      let html = "";
      nodes.set(id, {
        set innerHTML(value: unknown) {
          html = String(value);
          written.push(html);
        },
        get innerHTML() {
          return html;
        },
        dataset: {}, style: {}, classList: { add() {}, remove() {}, toggle() {} },
        addEventListener() {}, querySelectorAll: () => [], querySelector: () => node(`${id}>`), appendChild() {}
      });
    }
    return nodes.get(id);
  };
  const document = { getElementById: node, querySelector: node, querySelectorAll: () => [], createElement: node, addEventListener() {}, body: node("body") };
  const window = { location: { search: "?runId=run-1" }, document } as Record<string, unknown>;
  const context = createContext({
    window, document, URLSearchParams, console, navigator: {}, setInterval: () => 1, clearInterval() {}, setTimeout, clearTimeout,
    fetch: async () => ({ status: 200, ok: true, text: async () => JSON.stringify(body) })
  });
  const html = readFileSync(join(folder, page), "utf8");
  runInContext(readFileSync(join(folder, "app.js"), "utf8"), context);
  for (const [, script] of html.matchAll(/<script>([\s\S]*?)<\/script>/g)) {
    runInContext(script!, context);
  }
  await new Promise((resolve) => setTimeout(resolve, 50));
  return written.join("\n");
}

it.each(["attention.html", "runs.html", "run-detail.html"])("%s shows text of agents as text", async (page) => {
  const html = (await written_html(page, answer)) + (await written_html(page, { ok: false, error: EVIL }));
  expect(html).toContain("&lt;img src=x");
  expect(html).not.toContain("<img");
});
