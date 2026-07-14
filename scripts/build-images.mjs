#!/usr/bin/env node

import { spawnSync } from "node:child_process";

const targets = [
  { name: "control-plane", image: "acp/control-plane:latest" },
  { name: "worker", image: "acp/worker:latest" }
];

const tag = process.env.ACP_IMAGE_TAG;
const extraArgs = process.argv.slice(2);

for (const target of targets) {
  const image = tag ? target.image.replace(":latest", `:${tag}`) : target.image;
  const args = ["build", "--target", target.name, "-t", image, ".", ...extraArgs];

  console.log(`[build-images] docker ${args.join(" ")}`);
  const result = spawnSync("docker", args, { stdio: "inherit" });

  if (result.status !== 0) {
    console.error(`[build-images] failed to build ${target.name}`);
    process.exit(result.status ?? 1);
  }
}

console.log("[build-images] all images built successfully");
