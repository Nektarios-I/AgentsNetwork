export interface LoadedEnvironment {
  values: Record<string, string | undefined>;
  missing: string[];
}

export function readEnvironment(requiredKeys: string[]): LoadedEnvironment {
  const values: Record<string, string | undefined> = {};
  const missing: string[] = [];

  for (const key of requiredKeys) {
    const value = process.env[key];
    values[key] = value;
    if (value === undefined || value.length === 0) {
      missing.push(key);
    }
  }

  return { values, missing };
}
