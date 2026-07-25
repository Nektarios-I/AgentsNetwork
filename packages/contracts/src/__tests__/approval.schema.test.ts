import { describe, expect, it } from "vitest";
import { ApprovalDecideRequestSchema, ApprovalRecordSchema } from "../index.ts";

describe("approval contracts", () => {
  it("requires proposal, risk_tier, evidence_hash, and timestamps", () => {
    expect(() =>
      ApprovalRecordSchema.parse({
        id: "a1",
        task_id: "t1",
        run_id: "r1"
      })
    ).toThrow();

    const record = ApprovalRecordSchema.parse({
      id: "a1",
      task_id: "t1",
      run_id: "r1",
      risk_tier: "high",
      action_proposal: {
        action_type: "complete_run",
        summary: "Complete after review approve"
      },
      evidence_hash: "hash-1",
      requested_human_action: "Approve completion of this high-risk run",
      created_at: new Date().toISOString()
    });
    expect(record.status).toBe("pending");
  });

  it("requires constraints for approve_with_constraints at decide layer", () => {
    const parsed = ApprovalDecideRequestSchema.parse({
      decision: "approve_with_constraints",
      constraints: { one_iteration_only: true },
      decided_by: "operator"
    });
    expect(parsed.constraints?.one_iteration_only).toBe(true);
  });
});
