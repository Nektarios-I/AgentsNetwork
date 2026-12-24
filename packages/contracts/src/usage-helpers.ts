import type { ProviderUsageSnippet, UsageAggregate, UsageRecord } from "./usage.schema.ts";
import { UsageAggregateSchema, UsageRecordSchema } from "./usage.schema.ts";

export function empty_usage_aggregate(run_id: string, task_id?: string): UsageAggregate {
  return UsageAggregateSchema.parse({
    run_id,
    task_id,
    request_count: 0,
    provider_breakdown: [],
    has_unavailable: false,
    has_estimated: false,
    updated_at: new Date().toISOString()
  });
}

export function aggregate_usage_records(
  run_id: string,
  records: UsageRecord[],
  task_id?: string
): UsageAggregate {
  let request_count = 0;
  let input_tokens = 0;
  let output_tokens = 0;
  let total_tokens = 0;
  let cost_usd = 0;
  let has_input = false;
  let has_output = false;
  let has_total = false;
  let has_cost = false;
  let has_unavailable = false;
  let has_estimated = false;

  const by_provider = new Map<
    string,
    {
      provider: string;
      model?: string;
      request_count: number;
      total_tokens?: number;
      cost_usd?: number;
      sources: Set<UsageRecord["source"]>;
    }
  >();

  for (const record of records) {
    request_count += record.request_count ?? 1;
    if (record.source === "unavailable") {
      has_unavailable = true;
    }
    if (record.source === "locally_estimated") {
      has_estimated = true;
    }
    if (typeof record.input_tokens === "number") {
      input_tokens += record.input_tokens;
      has_input = true;
    }
    if (typeof record.output_tokens === "number") {
      output_tokens += record.output_tokens;
      has_output = true;
    }
    if (typeof record.total_tokens === "number") {
      total_tokens += record.total_tokens;
      has_total = true;
    } else if (typeof record.input_tokens === "number" || typeof record.output_tokens === "number") {
      total_tokens += (record.input_tokens ?? 0) + (record.output_tokens ?? 0);
      has_total = true;
    }
    if (typeof record.cost_usd === "number") {
      cost_usd += record.cost_usd;
      has_cost = true;
    }

    const key = `${record.provider}::${record.model ?? ""}`;
    const existing = by_provider.get(key) ?? {
      provider: record.provider,
      model: record.model,
      request_count: 0,
      sources: new Set<UsageRecord["source"]>()
    };
    existing.request_count += record.request_count ?? 1;
    if (typeof record.total_tokens === "number") {
      existing.total_tokens = (existing.total_tokens ?? 0) + record.total_tokens;
    }
    if (typeof record.cost_usd === "number") {
      existing.cost_usd = (existing.cost_usd ?? 0) + record.cost_usd;
    }
    existing.sources.add(record.source);
    by_provider.set(key, existing);
  }

  return UsageAggregateSchema.parse({
    run_id,
    task_id,
    request_count,
    input_tokens: has_input ? input_tokens : undefined,
    output_tokens: has_output ? output_tokens : undefined,
    total_tokens: has_total ? total_tokens : undefined,
    cost_usd: has_cost ? cost_usd : undefined,
    provider_breakdown: [...by_provider.values()].map((entry) => ({
      provider: entry.provider,
      model: entry.model,
      request_count: entry.request_count,
      total_tokens: entry.total_tokens,
      cost_usd: entry.cost_usd,
      sources: [...entry.sources]
    })),
    has_unavailable,
    has_estimated,
    updated_at: new Date().toISOString()
  });
}

export function build_usage_record(input: {
  provider: string;
  tool?: string;
  task_id: string;
  run_id: string;
  attempt?: number;
  cycle?: number;
  duration_ms?: number;
  request_count?: number;
  snippet?: ProviderUsageSnippet;
}): UsageRecord {
  const snippet = input.snippet;
  const has_numeric =
    typeof snippet?.input_tokens === "number" ||
    typeof snippet?.output_tokens === "number" ||
    typeof snippet?.total_tokens === "number" ||
    typeof snippet?.cost_usd === "number";

  const source = snippet?.source ?? (has_numeric ? "provider_reported" : "unavailable");

  return UsageRecordSchema.parse({
    id: `usage-${input.run_id}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    provider: input.provider,
    tool: input.tool,
    model: snippet?.model,
    task_id: input.task_id,
    run_id: input.run_id,
    attempt: input.attempt,
    cycle: input.cycle,
    input_tokens: snippet?.input_tokens,
    output_tokens: snippet?.output_tokens,
    cached_tokens: snippet?.cached_tokens,
    total_tokens: snippet?.total_tokens,
    cost_usd: snippet?.cost_usd,
    request_count: input.request_count ?? 1,
    duration_ms: input.duration_ms,
    source,
    estimation_confidence:
      snippet?.estimation_confidence ?? (source === "unavailable" ? "none" : "high"),
    notes:
      snippet?.notes ?? (source === "unavailable" ? "Provider did not report usage." : undefined),
    recorded_at: new Date().toISOString()
  });
}

export function count_reviewer_calls(records: UsageRecord[]): number {
  return records
    .filter((record) => (record.tool ?? "").toLowerCase().includes("review"))
    .reduce((sum, record) => sum + (record.request_count ?? 1), 0);
}

export function snippet_from_provider_payload(payload: unknown): ProviderUsageSnippet | undefined {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }
  const usage = (payload as { usage?: Record<string, unknown> }).usage;
  if (!usage || typeof usage !== "object") {
    return {
      source: "unavailable",
      estimation_confidence: "none",
      notes: "Provider response did not include usage."
    };
  }

  const as_number = (value: unknown): number | undefined =>
    typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;

  const input_tokens = as_number(usage.prompt_tokens ?? usage.input_tokens);
  const output_tokens = as_number(usage.completion_tokens ?? usage.output_tokens);
  const total_tokens = as_number(usage.total_tokens);
  const cost_usd = as_number(usage.cost_usd ?? usage.cost);

  const has_numeric =
    input_tokens !== undefined ||
    output_tokens !== undefined ||
    total_tokens !== undefined ||
    cost_usd !== undefined;

  if (!has_numeric) {
    return {
      source: "unavailable",
      estimation_confidence: "none",
      notes: "Provider usage object present but numeric fields missing."
    };
  }

  return {
    input_tokens,
    output_tokens,
    total_tokens,
    cost_usd,
    source: "provider_reported",
    estimation_confidence: "high"
  };
}
