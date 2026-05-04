export interface InMemoryDatabase {
  readonly name: string;
}

export function createInMemoryDatabase(name = "acp-db"): InMemoryDatabase {
  return { name };
}
