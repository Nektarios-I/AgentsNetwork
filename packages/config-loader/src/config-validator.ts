import { PolicyConfigSchema, TaskSchema } from "@acp/contracts";

export function validateTaskConfig(input: unknown) {
  return TaskSchema.parse(input);
}

export function validatePolicyConfig(input: unknown) {
  return PolicyConfigSchema.parse(input);
}
