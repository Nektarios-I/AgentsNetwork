import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const source = resolve("config", "app.config.yaml");
const target = resolve(".acp", "config", "app.config.yaml");

mkdirSync(dirname(target), { recursive: true });
copyFileSync(source, target);

console.log(`seeded config: ${target}`);
