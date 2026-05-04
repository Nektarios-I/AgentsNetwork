import type { Run } from "@acp/contracts";

export class RunRepository {
  private readonly runs = new Map<string, Run>();

  save(run: Run): Run {
    this.runs.set(run.id, run);
    return run;
  }

  findById(runId: string): Run | undefined {
    return this.runs.get(runId);
  }
}
