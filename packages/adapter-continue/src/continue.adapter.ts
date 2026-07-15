import { ScaffoldCliAdapter } from "@acp/adapter-sdk";
import { continueManifest } from "./manifest.ts";

export class ContinueAdapter extends ScaffoldCliAdapter {
  constructor(options: { mode: "live" | "stub"; command?: string; workspaceRoot?: string }) {
    super({
      adapterId: "continue",
      mode: options.mode,
      command: options.command,
      workspaceRoot: options.workspaceRoot,
      manifest: continueManifest,
      buildArgs: (context) => ["--prompt", context.environment.objective ?? "Execute task"]
    });
  }
}
