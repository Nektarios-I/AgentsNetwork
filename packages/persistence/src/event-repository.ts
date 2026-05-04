import type { Event } from "@acp/contracts";

export class EventRepository {
  private readonly events = new Map<string, Event>();

  append(event: Event): Event {
    this.events.set(event.id, event);
    return event;
  }

  listByRunId(runId: string): Event[] {
    return [...this.events.values()].filter((event) => event.runId === runId);
  }
}
