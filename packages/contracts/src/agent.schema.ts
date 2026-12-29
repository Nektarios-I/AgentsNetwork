import { z } from "zod";

export const AdapterModeSchema = z.enum([
  "remote_pr",
  "local_cli",
  "local_repo_edit",
  "interactive_session",
  "ci_job"
]);

export const AdapterCapabilitySchema = z.enum([
  "can_create_pr",
  "can_edit_local_files",
  "can_run_tests",
  "can_stream_logs",
  "can_accept_followup_instructions",
  "can_cancel_run",
  "can_resume_run",
  "can_collect_artifacts",
  "can_operate_without_git",
  "requires_network",
  "requires_github"
]);

/** Only adapters proven in live use are "supported". */
export const AdapterMaturitySchema = z.enum(["supported", "experimental"]);

export const AdapterManifestSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  version: z.string().min(1),
  mode: AdapterModeSchema,
  maturity: AdapterMaturitySchema.default("experimental"),
  capabilities: z.array(AdapterCapabilitySchema).default([]),
  description: z.string().optional(),
  configSchemaRef: z.string().optional()
});

export const ExecutionContextSchema = z.object({
  taskId: z.string().min(1),
  runId: z.string().min(1),
  adapterId: z.string().min(1),
  repository: z.object({
    owner: z.string().min(1),
    name: z.string().min(1),
    ref: z.string().min(1).optional()
  }),
  workingDirectory: z.string().min(1),
  /** The folder on this machine that ACP prepared for this run. The worker must change only this one. */
  workspace_path: z.string().min(1).optional(),
  environment: z.record(z.string(), z.string()).default({}),
  evidenceRequirements: z.array(z.string().min(1)).default([])
});

export type AdapterMaturity = z.infer<typeof AdapterMaturitySchema>;
export type AdapterMode = z.infer<typeof AdapterModeSchema>;
export type AdapterCapability = z.infer<typeof AdapterCapabilitySchema>;
export type AdapterManifest = z.infer<typeof AdapterManifestSchema>;
export type ExecutionContext = z.infer<typeof ExecutionContextSchema>;