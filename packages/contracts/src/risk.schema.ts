import { z } from "zod";

export const RiskTierSchema = z.enum(["low", "medium", "high", "critical"]);

export const RiskAutonomyTierConfigSchema = z.object({
  auto_complete: z.boolean().default(true),
  require_human_approval: z.boolean().default(false),
  max_remediation_cycles: z.number().int().nonnegative().optional()
});

export const RiskPolicySchema = z.object({
  default_tier: RiskTierSchema.default("medium"),
  floor_tier: RiskTierSchema.default("low"),
  autonomy: z
    .object({
      low: RiskAutonomyTierConfigSchema.default({
        auto_complete: true,
        require_human_approval: false,
        max_remediation_cycles: 5
      }),
      medium: RiskAutonomyTierConfigSchema.default({
        auto_complete: true,
        require_human_approval: false,
        max_remediation_cycles: 3
      }),
      high: RiskAutonomyTierConfigSchema.default({
        auto_complete: false,
        require_human_approval: true,
        max_remediation_cycles: 2
      }),
      critical: RiskAutonomyTierConfigSchema.default({
        auto_complete: false,
        require_human_approval: true,
        max_remediation_cycles: 1
      })
    })
    .default({
      low: {
        auto_complete: true,
        require_human_approval: false,
        max_remediation_cycles: 5
      },
      medium: {
        auto_complete: true,
        require_human_approval: false,
        max_remediation_cycles: 3
      },
      high: {
        auto_complete: false,
        require_human_approval: true,
        max_remediation_cycles: 2
      },
      critical: {
        auto_complete: false,
        require_human_approval: true,
        max_remediation_cycles: 1
      }
    })
});

export type RiskTier = z.infer<typeof RiskTierSchema>;
export type RiskAutonomyTierConfig = z.infer<typeof RiskAutonomyTierConfigSchema>;
export type RiskPolicy = z.infer<typeof RiskPolicySchema>;

const RISK_RANK: Record<RiskTier, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3
};

export function compare_risk_tier(left: RiskTier, right: RiskTier): number {
  return RISK_RANK[left] - RISK_RANK[right];
}

export function is_risk_tier_below_floor(tier: RiskTier, floor_tier: RiskTier): boolean {
  return compare_risk_tier(tier, floor_tier) < 0;
}
