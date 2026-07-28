import { z } from "zod";

export const UsageSourceSchema = z.enum([
  "provider_reported",
  "locally_estimated",
  "unavailable"
]);

/** Optional raw provider token/cost snippet. Never invent missing fields. */
export const ProviderUsageSnippetSchema = z.object({
  input_tokens: z.number().int().nonnegative().optional(),
  output_tokens: z.number().int().nonnegative().optional(),
  cached_tokens: z.number().int().nonnegative().optional(),
  total_tokens: z.number().int().nonnegative().optional(),
  cost_usd: z.number().nonnegative().optional(),
  model: z.string().min(1).optional(),
  source: UsageSourceSchema.default("unavailable"),
  estimation_confidence: z.enum(["high", "medium", "low", "none"]).default("none"),
  notes: z.string().min(1).optional()
});

export const UsageRecordSchema = z.object({
  id: z.string().min(1),
  provider: z.string().min(1),
  tool: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  task_id: z.string().min(1),
  run_id: z.string().min(1),
  attempt: z.number().int().nonnegative().optional(),
  cycle: z.number().int().nonnegative().optional(),
  input_tokens: z.number().int().nonnegative().optional(),
  output_tokens: z.number().int().nonnegative().optional(),
  cached_tokens: z.number().int().nonnegative().optional(),
  total_tokens: z.number().int().nonnegative().optional(),
  /** Provider-reported or estimated monetary cost in USD when known. Never invent. */
  cost_usd: z.number().nonnegative().optional(),
  request_count: z.number().int().positive().default(1),
  duration_ms: z.number().nonnegative().optional(),
  source: UsageSourceSchema,
  estimation_confidence: z.enum(["high", "medium", "low", "none"]).default("none"),
  notes: z.string().min(1).optional(),
  recorded_at: z.string().datetime()
});

export const UsageAggregateSchema = z.object({
  run_id: z.string().min(1),
  task_id: z.string().min(1).optional(),
  request_count: z.number().int().nonnegative().default(0),
  input_tokens: z.number().int().nonnegative().optional(),
  output_tokens: z.number().int().nonnegative().optional(),
  total_tokens: z.number().int().nonnegative().optional(),
  cost_usd: z.number().nonnegative().optional(),
  provider_breakdown: z
    .array(
      z.object({
        provider: z.string().min(1),
        model: z.string().min(1).optional(),
        request_count: z.number().int().nonnegative(),
        total_tokens: z.number().int().nonnegative().optional(),
        cost_usd: z.number().nonnegative().optional(),
        sources: z.array(UsageSourceSchema).default([])
      })
    )
    .default([]),
  has_unavailable: z.boolean().default(false),
  has_estimated: z.boolean().default(false),
  updated_at: z.string().datetime()
});

export const BudgetPolicySchema = z.object({
  enabled: z.boolean().default(false),
  max_requests_per_run: z.coerce.number().int().positive().optional(),
  max_reviewer_calls_per_run: z.coerce.number().int().positive().optional(),
  max_tokens_per_run: z.coerce.number().int().positive().optional(),
  max_cost_usd_per_run: z.coerce.number().nonnegative().optional(),
  max_context_chars: z.coerce.number().int().positive().optional(),
  warn_ratio: z.coerce.number().min(0).max(1).default(0.8),
  on_exhaustion: z.enum(["await_human", "escalate", "cancel"]).default("await_human"),
  dedupe_identical_task_submits: z.boolean().default(true)
});

export const BudgetStatusSchema = z.object({
  enabled: z.boolean(),
  state: z.enum(["ok", "warning", "exhausted", "unavailable_metrics"]),
  reasons: z.array(z.string().min(1)).default([]),
  limits: z.record(z.string(), z.number()).default({}),
  usage: z.record(z.string(), z.number()).default({}),
  active_limit: z.string().min(1).optional(),
  pause_reason: z.string().min(1).optional()
});

export type UsageSource = z.infer<typeof UsageSourceSchema>;
export type ProviderUsageSnippet = z.infer<typeof ProviderUsageSnippetSchema>;
export type UsageRecord = z.infer<typeof UsageRecordSchema>;
export type UsageAggregate = z.infer<typeof UsageAggregateSchema>;
export type BudgetPolicy = z.infer<typeof BudgetPolicySchema>;
export type BudgetStatus = z.infer<typeof BudgetStatusSchema>;
