import { describe, expect, it } from "vitest";
import {
  BudgetPolicySchema,
  UsageRecordSchema,
  aggregate_usage_records,
  build_usage_record,
  snippet_from_provider_payload
} from "../index.ts";

describe("usage contracts", () => {
  it("accepts provider_reported usage records", () => {
    const record = UsageRecordSchema.parse({
      id: "u1",
      provider: "perplexity",
      tool: "reviewer",
      task_id: "t1",
      run_id: "r1",
      input_tokens: 10,
      output_tokens: 5,
      total_tokens: 15,
      source: "provider_reported",
      recorded_at: new Date().toISOString()
    });
    expect(record.total_tokens).toBe(15);
  });

  it("allows unavailable records without inventing tokens", () => {
    const record = build_usage_record({
      provider: "perplexity",
      tool: "reviewer",
      task_id: "t1",
      run_id: "r1",
      snippet: { source: "unavailable", estimation_confidence: "none" }
    });
    expect(record.source).toBe("unavailable");
    expect(record.total_tokens).toBeUndefined();
    expect(record.cost_usd).toBeUndefined();
  });

  it("parses provider usage payloads without fabricating fields", () => {
    const with_usage = snippet_from_provider_payload({
      usage: { prompt_tokens: 11, completion_tokens: 4, total_tokens: 15 }
    });
    expect(with_usage?.source).toBe("provider_reported");
    expect(with_usage?.input_tokens).toBe(11);

    const missing = snippet_from_provider_payload({ choices: [] });
    expect(missing?.source).toBe("unavailable");
    expect(missing?.total_tokens).toBeUndefined();
  });

  it("aggregates without inventing cost when absent", () => {
    const aggregate = aggregate_usage_records("r1", [
      build_usage_record({
        provider: "perplexity",
        tool: "reviewer",
        task_id: "t1",
        run_id: "r1",
        snippet: {
          source: "provider_reported",
          total_tokens: 20,
          estimation_confidence: "high"
        }
      })
    ]);
    expect(aggregate.total_tokens).toBe(20);
    expect(aggregate.cost_usd).toBeUndefined();
  });

  it("defaults budget policy to disabled", () => {
    const budget = BudgetPolicySchema.parse({});
    expect(budget.enabled).toBe(false);
    expect(budget.on_exhaustion).toBe("await_human");
  });
});
