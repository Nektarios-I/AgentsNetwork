import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { worker } from "../e2e/support/fake-worker.ts";
import { RIGHT, approve, startLoop, write, type Loop } from "../e2e/support/loop-harness.ts";
import { queue_helpers } from "../e2e/support/queue-helpers.ts";
import { format_check_in } from "../../scripts/check-in-text.mjs";
import { open_page } from "./browser.ts";

vi.mock("../../apps/worker/src/adapters/resolve-adapter.ts", async () => (await import("../e2e/support/fake-worker.ts")).fakeAdapterModule);

let loop: Loop;
beforeEach(async () => {
  loop = await startLoop();
});
afterEach(() => loop.close());
const { add, run_of, states, tick } = queue_helpers(() => loop);
const GROUPS = ["needs_me", "finished", "failed", "cancelled", "running", "waiting"];

it("shows cancelled runs in their own group everywhere", async () => {
  worker.edits = [write(RIGHT)];
  loop.verdicts.push(approve);
  loop.hooks.before_review = async () => {
    await loop.post(`/runs/${await run_of(cancelled)}/cancel`);
  };
  const cancelled = await add({ objective: "Cancelled one" });
  await tick();
  await tick();
  loop.hooks.before_review = undefined;
  worker.state = "failed";
  const failed = await add({ objective: "Failed one" });
  await tick();
  await tick();

  const check_in = await loop.get("/check-in");
  const where = (id: string) => GROUPS.filter((group) => check_in[group].some((item: { queue_id: string }) => item.queue_id === id));
  expect(where(cancelled)).toEqual(["cancelled"]);
  expect(where(failed)).toEqual(["failed"]);
  expect(check_in.cancelled[0]).toMatchObject({ objective: "Cancelled one", state: "cancelled", run_id: await run_of(cancelled) });
  expect(check_in.cancelled[0].cost_usd).toBeGreaterThan(0);
  expect(check_in.cost.period_usd).toBeGreaterThanOrEqual(check_in.cancelled[0].cost_usd);
  expect(await states()).toEqual({ [cancelled]: "failed", [failed]: "failed" });

  const text: string = format_check_in(check_in);
  expect(text).toMatch(/CANCELLED \(1\)\n- Cancelled one/);
  expect(text).toMatch(/FAILED \(1\)\n- Failed one/);
  expect(format_check_in({ ...check_in, cancelled: [] })).not.toContain("CANCELLED");

  const page = await open_page("checkin.html", () => ({ body: { ok: true, check_in } }));
  try {
    await page.until("document.body.innerText.includes('Cancelled one')");
    const sections = await page.run<string[]>("[...document.querySelectorAll('h2')].map((h) => h.textContent + ' | ' + h.parentElement.textContent)");
    expect(sections.find((section) => /^Cancelled \(1\)/.test(section))).toContain("Cancelled one");
    expect(sections.find((section) => /^Failed \(1\)/.test(section))).not.toContain("Cancelled one");
  } finally {
    await page.close();
  }
}, 120_000);
