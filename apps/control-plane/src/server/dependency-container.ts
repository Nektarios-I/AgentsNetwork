import Redis from "ioredis";
import { createInMemoryDatabase, EventRepository, RunRepository, TaskRepository } from "@acp/persistence";

const REDIS_URL = process.env.ACP_REDIS_URL || "redis://localhost:6379";

export interface DependencyContainer {
  database: ReturnType<typeof createInMemoryDatabase>;
  taskRepository: TaskRepository;
  runRepository: RunRepository;
  eventRepository: EventRepository;
  redis: Redis;
}

export function createDependencyContainer(): DependencyContainer {
  return {
    database: createInMemoryDatabase("control-plane"),
    taskRepository: new TaskRepository(),
    runRepository: new RunRepository(),
    eventRepository: new EventRepository(),
    redis: new Redis(REDIS_URL, { maxRetriesPerRequest: null })
  };
}
