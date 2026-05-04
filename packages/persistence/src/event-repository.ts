import type { Event } from "@acp/contracts";

export class EventRepository {
  private readonly events: Event[] = [];

  append(event: Event): Event {
    this.events.push(event);
    return event;
  }

  listByRunId(runId: string): Event[] {
    return this.events.filter((event) => event.runId === runId);
  }
}
