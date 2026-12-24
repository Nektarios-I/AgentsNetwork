import type { AdapterManifest } from "@acp/contracts";

export const copilotPrManifest: AdapterManifest = {
  id: "copilot-pr",
  name: "GitHub Copilot PR",
  version: "0.1.0",
  mode: "remote_pr",
  maturity: "experimental",
  capabilities: [
    "can_create_pr",
    "can_accept_followup_instructions",
    "can_cancel_run",
    "requires_network",
    "requires_github"
  ],
  description: "GitHub Copilot background PR worker"
};
