import { afterAll, beforeAll, expect, it } from "vitest";
import { startLoop, type Loop } from "../e2e/support/loop-harness.ts";

let loop: Loop;
beforeAll(async () => {
  loop = await startLoop();
});
afterAll(() => loop.close());

const routes = ["/runs", "/approvals", "/approvals?open=1", "/human-requests", "/human-requests?open=1", "/attention", "/webhooks/deliveries"];
const get = (route: string, query: string) => loop.app.inject({ method: "GET", url: `${route}${route.includes("?") ? "&" : "?"}${query}` });

it.each(routes)("%s refuses unusable limits", async (route) => {
  for (const value of ["abc", "5abc", "1.5", "0", "-1"]) {
    const response = await get(route, `limit=${value}`);
    expect(response.statusCode, value).toBe(400);
    expect(response.json().message, value).toContain("limit");
  }
});

it.each(routes)("%s still accepts the others", async (route) => {
  for (const query of ["limit=1", "limit=50", "limit=5000", ""]) {
    expect((await get(route, query)).statusCode, query).toBe(200);
  }
});

it("returns at most as many entries as before", async () => {
  const run_id = await loop.submit();
  const projection = await loop.run(run_id);
  for (let index = 0; index < 104; index += 1) {
    await loop.deps.runProjectionStore.save({ ...projection, run: { ...projection.run, id: `run-extra-${index}` } });
  }
  const count = async (query: string) => (await get("/runs", query)).json().length;
  expect([await count(""), await count("limit=3"), await count("limit=5000")]).toEqual([20, 3, 100]);
});
