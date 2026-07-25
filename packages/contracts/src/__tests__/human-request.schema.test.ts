import { describe, expect, it } from "vitest";
import { HumanRequestSchema, HumanRespondRequestSchema } from "../index.ts";

describe("human request contracts", () => {
  it("accepts clarification and manual_action kinds", () => {
    const clarification = HumanRequestSchema.parse({
      id: "h1",
      task_id: "t1",
      run_id: "r1",
      kind: "clarification",
      context_summary: "Need architecture choice",
      question: "A or B?",
      created_at: new Date().toISOString()
    });
    expect(clarification.kind).toBe("clarification");

    const manual = HumanRequestSchema.parse({
      id: "h2",
      task_id: "t1",
      run_id: "r1",
      kind: "manual_action",
      context_summary: "OAuth required",
      instructions: "Complete browser OAuth, then attest",
      created_at: new Date().toISOString()
    });
    expect(manual.kind).toBe("manual_action");
  });

  it("rejects secret fields in response_payload", () => {
    expect(() =>
      HumanRespondRequestSchema.parse({
        action: "answer",
        response_payload: { api_key: "secret-value" }
      })
    ).toThrow(/Secret fields/);
  });

  it("allows secret_ref attestation only", () => {
    const parsed = HumanRespondRequestSchema.parse({
      action: "complete_manual",
      secret_ref: "ACP_EXAMPLE_API_KEY",
      completion_attestation: "set in local .env"
    });
    expect(parsed.secret_ref).toBe("ACP_EXAMPLE_API_KEY");
  });
});
