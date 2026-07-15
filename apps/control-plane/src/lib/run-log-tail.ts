import { open, stat } from "node:fs/promises";

export type RunLogStream = "stdout" | "stderr";

export interface RunLogSources {
  stdout?: string;
  stderr?: string;
}

export interface RunLogTailResult {
  stream: RunLogStream;
  path: string;
  offset: number;
  nextOffset: number;
  content: string;
  eof: boolean;
  size: number;
}

export interface RunLogTailOffsets {
  stdout?: number;
  stderr?: number;
  updatedAt?: string;
}

function readPath(metadata: Record<string, unknown> | undefined, key: string): string | undefined {
  const value = metadata?.[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function referencesFromMetadata(metadata?: Record<string, unknown>): string[] {
  const references = metadata?.adapterReferences;
  if (!Array.isArray(references)) {
    return [];
  }

  return references.filter((entry): entry is string => typeof entry === "string");
}

export function resolveRunLogSources(metadata?: Record<string, unknown>): RunLogSources {
  const submission = metadata?.adapterSubmissionResult as { metadata?: Record<string, unknown> } | undefined;
  const status = metadata?.adapterStatusResult as { metadata?: Record<string, unknown> } | undefined;

  const stdout =
    readPath(submission?.metadata, "stdoutPath") ??
    readPath(status?.metadata, "stdoutPath") ??
    referencesFromMetadata(metadata).find((entry) => entry.endsWith(".stdout.txt"));

  const stderr =
    readPath(submission?.metadata, "stderrPath") ??
    readPath(status?.metadata, "stderrPath") ??
    referencesFromMetadata(metadata).find((entry) => entry.endsWith(".stderr.txt"));

  return { stdout, stderr };
}

export function resolveRunLogOffsets(metadata?: Record<string, unknown>): RunLogTailOffsets {
  const tail = metadata?.adapterLogTail;
  if (!tail || typeof tail !== "object") {
    return {};
  }

  const record = tail as Record<string, unknown>;
  return {
    stdout: typeof record.stdout === "number" ? record.stdout : undefined,
    stderr: typeof record.stderr === "number" ? record.stderr : undefined,
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : undefined
  };
}

export function mergeRunLogOffsets(
  metadata: Record<string, unknown> | undefined,
  offsets: Partial<RunLogTailOffsets>
): Record<string, unknown> {
  const existing = resolveRunLogOffsets(metadata);

  return {
    ...(metadata ?? {}),
    adapterLogTail: {
      stdout: offsets.stdout ?? existing.stdout ?? 0,
      stderr: offsets.stderr ?? existing.stderr ?? 0,
      updatedAt: offsets.updatedAt ?? new Date().toISOString()
    }
  };
}

export function isAllowedRunLogPath(path: string, sources: RunLogSources): boolean {
  if (path === sources.stdout || path === sources.stderr) {
    return true;
  }

  return false;
}

export async function readRunLogTail(input: {
  path: string;
  stream: RunLogStream;
  offset?: number;
}): Promise<RunLogTailResult> {
  const offset = Math.max(0, input.offset ?? 0);
  const fileStat = await stat(input.path);
  const size = fileStat.size;

  if (offset >= size) {
    return {
      stream: input.stream,
      path: input.path,
      offset,
      nextOffset: size,
      content: "",
      eof: true,
      size
    };
  }

  const handle = await open(input.path, "r");
  try {
    const length = size - offset;
    const buffer = Buffer.alloc(length);
    const { bytesRead } = await handle.read(buffer, 0, length, offset);

    return {
      stream: input.stream,
      path: input.path,
      offset,
      nextOffset: offset + bytesRead,
      content: buffer.subarray(0, bytesRead).toString("utf8"),
      eof: offset + bytesRead >= size,
      size
    };
  } finally {
    await handle.close();
  }
}
