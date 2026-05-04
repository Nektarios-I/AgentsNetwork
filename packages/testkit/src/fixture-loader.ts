import { readFileSync } from "node:fs";

export function loadFixtureAsText(filePath: string): string {
  return readFileSync(filePath, "utf8");
}

export function loadFixtureAsJson<T>(filePath: string): T {
  return JSON.parse(readFileSync(filePath, "utf8")) as T;
}
