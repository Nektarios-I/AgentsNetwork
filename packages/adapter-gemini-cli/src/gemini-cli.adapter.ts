import { ScaffoldCliAdapter } from "@acp/adapter-sdk";
import { geminiCliManifest } from "./manifest.ts";

export class GeminiCliAdapter extends ScaffoldCliAdapter {
  constructor(options: {
    mode: "live" | "stub";
    command?: string;
    workspaceRoot?: string;
    asyncEnabled?: boolean;
  }) {
    super({
      adapterId: "gemini-cli",
      mode: options.mode,
      command: options.command,
      workspaceRoot: options.workspaceRoot,
      asyncEnabled: options.asyncEnabled,
      manifest: geminiCliManifest,
      buildArgs: (context) => [context.environment.objective ?? "Execute task"]
    });
  }
}
