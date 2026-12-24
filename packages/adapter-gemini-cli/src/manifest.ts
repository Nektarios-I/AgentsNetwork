import type { AdapterManifest } from "@acp/contracts";

export const geminiCliManifest: AdapterManifest = {
  id: "gemini-cli",
  name: "Gemini CLI",
  version: "0.1.0",
  mode: "ci_job",
  maturity: "experimental",
  capabilities: [
    "can_edit_local_files",
    "can_run_tests",
    "can_create_pr",
    "can_cancel_run",
    "requires_network",
    "requires_github"
  ],
  description: "Gemini CLI adapter for CI and local execution"
};
