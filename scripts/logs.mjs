#!/usr/bin/env node

import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { basename } from "node:path";
import { readActiveSession } from "./dev-session.mjs";

function parseArgs(argv) {
  const follow = argv.includes("--follow") || argv.includes("-f");
  const tailIndex = argv.findIndex((value) => value === "--tail");
  const tail = tailIndex !== -1 ? Number.parseInt(argv[tailIndex + 1] ?? "50", 10) : 50;
  const serviceIndex = argv.findIndex((value) => value === "--service");
  const service = serviceIndex !== -1 ? argv[serviceIndex + 1] : "all";

  return { follow, tail, service };
}

function readTailLines(filePath, lineCount) {
  if (!existsSync(filePath)) {
    return [];
  }

  const content = readFileSync(filePath, "utf8");
  const lines = content.split(/\r?\n/).filter((line) => line.length > 0);
  return lines.slice(Math.max(0, lines.length - lineCount));
}

function printTail(session, service, lineCount) {
  const targets =
    service === "all"
      ? Object.entries(session.processes)
      : Object.entries(session.processes).filter(([name]) => name === service);

  if (targets.length === 0) {
    console.error(`[logs] unknown service "${service}". Available: ${Object.keys(session.processes).join(", ")}`);
    process.exit(1);
  }

  for (const [name, entry] of targets) {
    console.log(`--- ${name} (${entry.log}) ---`);
    for (const line of readTailLines(entry.log, lineCount)) {
      console.log(line);
    }
  }
}

function followLogs(session, service) {
  const targets =
    service === "all"
      ? Object.entries(session.processes)
      : Object.entries(session.processes).filter(([name]) => name === service);

  if (targets.length === 0) {
    console.error(`[logs] unknown service "${service}". Available: ${Object.keys(session.processes).join(", ")}`);
    process.exit(1);
  }

  const offsets = new Map(targets.map(([name, entry]) => [name, existsSync(entry.log) ? statSync(entry.log).size : 0]));

  console.log(`[logs] following ${targets.map(([name]) => name).join(", ")} (Ctrl+C to exit)`);

  const interval = setInterval(() => {
    for (const [name, entry] of targets) {
      if (!existsSync(entry.log)) {
        continue;
      }

      const size = statSync(entry.log).size;
      const offset = offsets.get(name) ?? 0;

      if (size <= offset) {
        continue;
      }

      const stream = createReadStream(entry.log, { start: offset, end: size - 1, encoding: "utf8" });
      let buffer = "";

      stream.on("data", (chunk) => {
        buffer += chunk;
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (line.length > 0) {
            console.log(`[${name}] ${line}`);
          }
        }
      });

      stream.on("end", () => {
        if (buffer.length > 0) {
          console.log(`[${name}] ${buffer}`);
        }
        offsets.set(name, size);
      });
    }
  }, 500);

  process.on("SIGINT", () => {
    clearInterval(interval);
    process.exit(0);
  });
}

function main() {
  const { follow, tail, service } = parseArgs(process.argv.slice(2));
  const session = readActiveSession();

  if (!session) {
    console.error("[logs] no active dev session. Start one with: node scripts/dev.mjs");
    process.exit(1);
  }

  console.log(`[logs] session ${session.id} at ${basename(session.sessionPath)}`);

  printTail(session, service, tail);

  if (follow) {
    followLogs(session, service);
  }
}

main();
