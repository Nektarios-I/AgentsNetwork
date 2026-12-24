import type { AdapterManifest } from "@acp/contracts";

export const claudeCodeManifest: AdapterManifest = {
  id: "claude-code",
  name: "Claude Code",
  version: "0.1.0",
  mode: "local_cli",
  maturity: "experimental",
  capabilities: [
    "can_edit_local_files",
    "can_run_tests",
    "can_cancel_run",
    "can_collect_artifacts"
  ],
  description: "Local Claude Code CLI adapter"
};
