import { startWorker } from "./worker";

async function main() {
  try {
    await startWorker();
  } catch (err) {
    console.error("[worker] failed to start:", err);
    process.exit(1);
  }
}

void main();
