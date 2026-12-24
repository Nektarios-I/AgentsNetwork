import { z } from "zod";
import { RiskTierSchema } from "./risk.schema.ts";

export const HumanRequestKindSchema = z.enum(["clarification", "manual_action"]);

export const HumanRequestStatusSchema = z.enum([
  "open",
  "answered",
  "deferred",
  "rejected",
  "expired",
  "completed"
]);

/**
 * What an answer does: `revise` sends it to the worker, `continue` goes on without a
 * new fix (submit, or test and review again), `cancel` ends the run.
 */
export const HumanAnswerEffectSchema = z.enum(["revise", "continue", "cancel"]);

/** `budget`: continuing allows the same amount again. */
export const HumanRequestTopicSchema = z.enum(["review", "budget", "duplicate"]);

export const HumanRequestOptionSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  description: z.string().min(1).optional(),
  effect: HumanAnswerEffectSchema.optional()
});

export const HumanRequestSchema = z.object({
  id: z.string().min(1),
  task_id: z.string().min(1),
  run_id: z.string().min(1),
  correlation_id: z.string().min(1).optional(),
  kind: HumanRequestKindSchema,
  topic: HumanRequestTopicSchema.optional(),
  /** Equal for the same question, so that an answered one is not asked again. */
  fingerprint: z.string().min(1).optional(),
  risk_tier: RiskTierSchema.optional(),
  question: z.string().min(1).optional(),
  instructions: z.string().min(1).optional(),
  context_summary: z.string().min(1),
  options: z.array(HumanRequestOptionSchema).default([]),
  recommendation: z.string().min(1).optional(),
  consequences: z.string().min(1).optional(),
  required_input_format: z.string().min(1).optional(),
  deadline: z.string().datetime().optional(),
  status: HumanRequestStatusSchema.default("open"),
  secret_ref: z.string().min(1).optional(),
  completion_attestation: z.string().min(1).optional(),
  response_payload: z.record(z.string(), z.unknown()).optional(),
  responded_by: z.string().min(1).optional(),
  created_at: z.string().datetime(),
  responded_at: z.string().datetime().optional()
});

/** An answer or comment of the user, given to every later worker and reviewer cycle. */
export const HumanAnswerSchema = z.object({
  request_id: z.string().min(1),
  question: z.string().min(1),
  answer: z.string().min(1),
  effect: HumanAnswerEffectSchema,
  fingerprint: z.string().min(1).optional(),
  attempt: z.number().int().nonnegative(),
  answered_at: z.string().datetime()
});

export const HumanRespondActionSchema = z.enum(["answer", "defer", "reject", "complete_manual"]);

const SECRET_FIELD_NAMES = new Set([
  "secret",
  "secrets",
  "api_key",
  "apikey",
  "token",
  "password",
  "credential",
  "credentials",
  "oauth_token",
  "access_token",
  "refresh_token",
  "private_key"
]);

export function human_response_contains_secret_fields(payload: Record<string, unknown>): string[] {
  return Object.keys(payload).filter((key) => SECRET_FIELD_NAMES.has(key.toLowerCase()));
}

export const HumanRespondRequestSchema = z
  .object({
    action: HumanRespondActionSchema,
    selected_option_id: z.string().min(1).optional(),
    answer_text: z.string().min(1).optional(),
    secret_ref: z.string().min(1).optional(),
    completion_attestation: z.string().min(1).optional(),
    comment: z.string().min(1).optional(),
    responded_by: z.string().min(1).default("human"),
    response_payload: z.record(z.string(), z.unknown()).optional()
  })
  .superRefine((value, ctx) => {
    const payload = value.response_payload ?? {};
    const banned = human_response_contains_secret_fields(payload);
    if (banned.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Secret fields are not allowed in response_payload: ${banned.join(", ")}`,
        path: ["response_payload"]
      });
    }

    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (SECRET_FIELD_NAMES.has(key.toLowerCase()) && key !== "secret_ref") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `Secret field "${key}" is not allowed. Use secret_ref or completion_attestation only.`,
          path: [key]
        });
      }
    }
  });

export type HumanAnswerEffect = z.infer<typeof HumanAnswerEffectSchema>;
export type HumanRequestTopic = z.infer<typeof HumanRequestTopicSchema>;
export type HumanAnswer = z.infer<typeof HumanAnswerSchema>;
export type HumanRequestKind = z.infer<typeof HumanRequestKindSchema>;
export type HumanRequestStatus = z.infer<typeof HumanRequestStatusSchema>;
export type HumanRequestOption = z.infer<typeof HumanRequestOptionSchema>;
export type HumanRequest = z.infer<typeof HumanRequestSchema>;
export type HumanRespondAction = z.infer<typeof HumanRespondActionSchema>;
export type HumanRespondRequest = z.infer<typeof HumanRespondRequestSchema>;
