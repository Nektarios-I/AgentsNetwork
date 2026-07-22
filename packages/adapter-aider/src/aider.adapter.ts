import { ScaffoldCliAdapter } from "@acp/adapter-sdk";
import { buildAiderCommand } from "./aider-command-builder.ts";
import { aiderManifest } from "./manifest.ts";
import type { Task } from "@acp/contracts";

function taskFromContext(context: Parameters<ScaffoldCliAdapter["submitTask"]>[0]): Task {
  return {
    id: context.taskId,
    objective: context.environment.objective ?? "Execute task",
    instructions: context.environment.instructions,
    targetRepository: context.repository,
    workerAdapterId: context.adapterId,
    policyProfile: context.environment.policyProfile ?? "default-review-policy",
    evidenceRequirements: context.evidenceRequirements,
    constraints: [],
    metadata: {}
  };
}

export class AiderAdapter extends ScaffoldCliAdapter {
  constructor(options: {
    mode: "live" | "stub";
    command?: string;
    workspaceRoot?: string;
    asyncEnabled?: boolean;
  }) {
    super({
      adapterId: "aider",
      mode: options.mode,
      command: options.command,
      workspaceRoot: options.workspaceRoot,
      asyncEnabled: options.asyncEnabled,
      manifest: aiderManifest,
      buildArgs: (context) => buildAiderCommand(taskFromContext(context))
    });
  }
}
