import { ScaffoldCliAdapter } from "@acp/adapter-sdk";
import { claudeCodeManifest } from "./manifest.ts";

export class ClaudeCodeAdapter extends ScaffoldCliAdapter {
  constructor(options: { mode: "live" | "stub"; command?: string; workspaceRoot?: string }) {
    super({
      adapterId: "claude-code",
      mode: options.mode,
      command: options.command,
      workspaceRoot: options.workspaceRoot,
      manifest: claudeCodeManifest,
      buildArgs: (context) => ["--print", context.environment.objective ?? "Execute task"]
    });
  }
}
