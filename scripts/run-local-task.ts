import { randomUUID } from "node:crypto";

const taskId = process.argv[2] ?? `task-${randomUUID()}`;
const adapterId = process.argv[3] ?? "copilot-pr";

console.log(
  JSON.stringify(
    {
      taskId,
      adapterId,
      status: "queued"
    },
    null,
    2
  )
);
