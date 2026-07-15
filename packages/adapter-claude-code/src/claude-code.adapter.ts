import { ScaffoldCliAdapter } from "@acp/adapter-sdk";
import { claudeCodeManifest } from "./manifest.ts";

export class ClaudeCodeAdapter extends ScaffoldCliAdapter {
  constructor(options: {
    mode: "live" | "stub";
    command?: string;
    workspaceRoot?: string;
    asyncEnabled?: boolean;
  }) {
    super({
      adapterId: "claude-code",
      mode: options.mode,
      command: options.command,
      workspaceRoot: options.workspaceRoot,
      asyncEnabled: options.asyncEnabled,
      manifest: claudeCodeManifest,
      buildArgs: (context) => ["--print", context.environment.objective ?? "Execute task"]
    });
  }
}
