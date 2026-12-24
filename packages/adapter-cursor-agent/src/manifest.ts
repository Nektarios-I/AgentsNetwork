import type { AdapterManifest } from "@acp/contracts";

export const cursorAgentManifest: AdapterManifest = {
  id: "cursor-agent",
  name: "Cursor Agent",
  version: "0.1.0",
  mode: "interactive_session",
  maturity: "supported",
  capabilities: [
    "can_edit_local_files",
    "can_accept_followup_instructions",
    "can_cancel_run",
    "can_stream_logs",
    "requires_network"
  ],
  description: "Cursor SDK agent for local or cloud autonomous coding tasks"
};
