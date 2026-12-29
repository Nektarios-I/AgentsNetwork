import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { open_page } from "./browser.ts";

type Page = Awaited<ReturnType<typeof open_page>>;
let page: Page;
let sent: Array<{ url: string; body: Record<string, unknown> }>;
let reply: { status?: number; body?: unknown; drop?: boolean; wait_ms?: number };
const attention = {
  count: 2,
  approvals: [{ id: "approval-1", run_id: "run-1", risk_tier: "low", requested_human_action: "Approve?" }],
  human_requests: [{ id: "human-1", run_id: "run-2", kind: "question", question: "Which?" }]
};

beforeAll(async () => {
  page = await open_page("attention.html", (method, url, body) => {
    if (method === "GET") {
      return { body: { ok: true, attention } };
    }
    sent.push({ url, body: body as never });
    return reply;
  });
});
afterAll(() => page?.close(), 60_000);
beforeEach(async () => {
  sent = [];
  reply = { body: { ok: true } };
  await page.run("location.reload()");
  await page.until("document.querySelectorAll('article button').length >= 2 && document.readyState === 'complete'");
  await page.run("window.questions = []; window.answer = true;");
});

const pause = () => new Promise((done) => setTimeout(done, 300));
/** Finds the card by its text, so that the page may be built differently. */
const card = (id: string) => `[...document.querySelectorAll('article')].find((node) => node.textContent.includes('${id}'))`;
const choose = (id: string, value: string) => page.run(`{
  const select = [...${card(id)}.querySelectorAll('select')].find((node) => [...node.options].some((option) => option.value === '${value}'));
  select.value = '${value}'; select.dispatchEvent(new Event('change', { bubbles: true })); }`);
const click = (id: string, times = 1) => page.run(`{ const button = ${card(id)}.querySelector('button'); for (let i = 0; i < ${times}; i++) button.click(); }`);
const questions = () => page.run<string[]>("window.questions");

const risky = [["approval-1", "cancel"], ["approval-1", "reject"], ["human-1", "reject"]] as const;
const plain = [["approval-1", "approve"], ["approval-1", "request_changes"], ["human-1", "answer"], ["human-1", "complete_manual"], ["human-1", "defer"]] as const;

it.each(risky)("%s: asks before %s, and sends nothing after no", async (id, choice) => {
  await choose(id, choice);
  await page.run("window.answer = false");
  await click(id);
  await pause();
  expect(await questions()).toHaveLength(1);
  expect(sent).toEqual([]);
  await page.run("window.answer = true");
  await click(id);
  await pause();
  expect(await questions()).toHaveLength(2);
  expect(sent).toHaveLength(1);
  expect(Object.values(sent[0]!.body)).toContain(choice);
});

it.each(plain)("%s: sends %s without a question", async (id, choice) => {
  await choose(id, choice);
  await click(id);
  await pause();
  expect(await questions()).toEqual([]);
  expect(sent).toHaveLength(1);
});

it.each(["approval-1", "human-1"])("%s: a double click sends once", async (id) => {
  reply = { body: { ok: true }, wait_ms: 250 };
  await click(id, 2);
  await click(id);
  await pause();
  await pause();
  expect(sent).toHaveLength(1);
});

it.each([
  ["approval-1", { status: 500, body: { ok: false, error: "It broke" } }],
  ["human-1", { status: 500, body: { ok: false, error: "It broke" } }],
  ["approval-1", { drop: true }],
  ["human-1", { drop: true }]
])("%s: can be sent again after %j", async (id, failure) => {
  reply = failure;
  await click(id);
  await pause();
  const failed_attempts = sent.length; // A browser may repeat a dropped request by itself.
  expect(failed_attempts).toBeGreaterThan(0);
  const message = await page.run<string>("[...document.querySelectorAll('[role=status], [role=alert], .message-error')].filter((n) => !n.hidden).map((n) => n.textContent).join(' ')");
  expect(message.trim()).not.toBe("");
  expect(message).not.toContain("Submitting");
  reply = { body: { ok: true } };
  await click(id);
  await pause();
  expect(sent).toHaveLength(failed_attempts + 1);
});
