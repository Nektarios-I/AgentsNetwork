import type { AdapterManifest } from "@acp/contracts";

export const claudeCodeManifest: AdapterManifest = {
  id: "claude-code",
  name: "Claude Code",
  version: "0.2.0",
  mode: "local_cli",
  maturity: "experimental",
  capabilities: [
    "can_edit_local_files",
    "can_cancel_run",
    "can_collect_artifacts"
  ],
  description: "Local Claude Code sessions, paid by a claude.ai plan"
};
