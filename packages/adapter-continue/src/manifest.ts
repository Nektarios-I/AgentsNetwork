import type { AdapterManifest } from "@acp/contracts";

export const continueManifest: AdapterManifest = {
  id: "continue",
  name: "Continue",
  version: "0.1.0",
  mode: "interactive_session",
  maturity: "experimental",
  capabilities: [
    "can_edit_local_files",
    "can_run_tests",
    "can_cancel_run",
    "can_resume_run",
    "can_collect_artifacts"
  ],
  description: "Continue session adapter"
};
