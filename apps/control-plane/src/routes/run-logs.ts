import type { FastifyInstance } from "fastify";
import type { DependencyContainer } from "../server/dependency-container.ts";
import {
  isAllowedRunLogPath,
  mergeRunLogOffsets,
  readRunLogTail,
  resolveRunLogOffsets,
  resolveRunLogSources,
  type RunLogStream,
  type RunLogTailOffsets
} from "../lib/run-log-tail.ts";

function parseStream(value: string | undefined): RunLogStream | "all" {
  if (value === "stderr") {
    return "stderr";
  }

  if (value === "all") {
    return "all";
  }

  return "stdout";
}

function resolveOffset(
  stream: RunLogStream,
  hasExplicitOffset: boolean,
  explicitOffset: number,
  storedOffsets: RunLogTailOffsets
): number {
  if (hasExplicitOffset) {
    return explicitOffset;
  }

  return stream === "stderr" ? (storedOffsets.stderr ?? 0) : (storedOffsets.stdout ?? 0);
}

async function persistLogOffsets(
  dependencies: DependencyContainer,
  projection: NonNullable<Awaited<ReturnType<DependencyContainer["runProjectionStore"]["findByRunId"]>>>,
  offsets: Partial<RunLogTailOffsets>
): Promise<void> {
  const updatedAt = new Date().toISOString();
  const metadata = mergeRunLogOffsets(projection.run.metadata, {
    ...offsets,
    updatedAt
  });

  await dependencies.runProjectionStore.save({
    ...projection,
    run: {
      ...projection.run,
      metadata,
      updatedAt
    },
    updatedAt
  });
}

export function registerRunLogsRoutes(app: FastifyInstance, dependencies: DependencyContainer): void {
  app.get<{
    Params: { runId: string };
    Querystring: { stream?: string; offset?: string; persist?: string };
  }>("/runs/:runId/logs", async (request, reply) => {
    const projection = await dependencies.runProjectionStore.findByRunId(request.params.runId);
    const metadata = projection?.run.metadata;
    const sources = resolveRunLogSources(metadata);
    const stream = parseStream(request.query.stream);
    const hasExplicitOffset = request.query.offset !== undefined;
    const explicitOffset = Number.parseInt(request.query.offset ?? "0", 10);
    const storedOffsets = resolveRunLogOffsets(metadata);
    const shouldPersist = request.query.persist !== "false";

    if (!sources.stdout && !sources.stderr) {
      reply.code(404);
      return { message: "No adapter log paths recorded for this run." };
    }

    if (stream === "all") {
      const results = [];
      const nextOffsets: Partial<RunLogTailOffsets> = {};

      if (sources.stdout) {
        const tail = await readRunLogTail({
          path: sources.stdout,
          stream: "stdout",
          offset: resolveOffset("stdout", hasExplicitOffset, explicitOffset, storedOffsets)
        });
        results.push(tail);
        nextOffsets.stdout = tail.nextOffset;
      }

      if (sources.stderr) {
        const tail = await readRunLogTail({
          path: sources.stderr,
          stream: "stderr",
          offset: resolveOffset("stderr", hasExplicitOffset, explicitOffset, storedOffsets)
        });
        results.push(tail);
        nextOffsets.stderr = tail.nextOffset;
      }

      if (projection && shouldPersist) {
        await persistLogOffsets(dependencies, projection, nextOffsets);
      }

      return {
        runId: request.params.runId,
        paths: sources,
        offsets: mergeRunLogOffsets(metadata, nextOffsets).adapterLogTail,
        streams: results
      };
    }

    const path = stream === "stderr" ? sources.stderr : sources.stdout;
    if (!path || !isAllowedRunLogPath(path, sources)) {
      reply.code(404);
      return { message: `No ${stream} log path recorded for this run.` };
    }

    try {
      const tail = await readRunLogTail({
        path,
        stream,
        offset: resolveOffset(stream, hasExplicitOffset, explicitOffset, storedOffsets)
      });

      const nextOffsets =
        stream === "stderr" ? { stderr: tail.nextOffset } : { stdout: tail.nextOffset };

      if (projection && shouldPersist) {
        await persistLogOffsets(dependencies, projection, nextOffsets);
      }

      return {
        runId: request.params.runId,
        paths: sources,
        offsets: mergeRunLogOffsets(metadata, nextOffsets).adapterLogTail,
        ...tail
      };
    } catch (error) {
      reply.code(404);
      return {
        message: `Log file not readable: ${error instanceof Error ? error.message : String(error)}`,
        paths: sources
      };
    }
  });
}
