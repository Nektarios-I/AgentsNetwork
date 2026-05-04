---
applyTo: "**/*.ts,**/*.tsx,**/*.mts,**/*.cts,package.json,tsconfig*.json"
---

# TypeScript and Node Instructions

## Goal

These instructions apply to TypeScript and Node.js work in this repository.

Write code that is explicit, typed, easy to review, and consistent with a contracts-first monorepo.
Prefer stable, boring correctness over clever abstractions.

## TypeScript style

- Prefer precise types over `any`.
- Avoid `as` casts unless they are genuinely unavoidable and locally justified.
- Prefer narrowing, parsing, and validation over unchecked assertions.
- Use explicit return types on exported functions and public methods when it improves clarity.
- Keep internal helper types local unless they are clearly shared concepts.
- Do not create duplicate interfaces when a schema-derived or shared contract type already exists.
- Prefer `type` or `interface` based on existing local style; do not introduce inconsistency for no reason.
- Avoid deep generic abstractions unless the repository already uses them naturally.

## Runtime and module expectations

- Assume modern Node.js and ESM-style imports/exports unless the surrounding package clearly uses something else.
- Preserve existing module resolution and import path conventions.
- Do not mix incompatible module styles inside the same package.
- Keep runtime-specific logic explicit; avoid hiding environment assumptions.

## Function and file design

- Prefer small cohesive functions with one clear responsibility.
- Prefer explicit parameters over hidden state.
- Keep side effects near orchestration boundaries.
- Separate client/adapters, parsing/mapping, business logic, and error definitions when the package structure already supports that separation.
- Avoid utility dumping grounds.

## Error handling

- Use explicit error paths.
- Prefer typed/custom error classes where the package already follows that pattern.
- Include useful metadata in errors when it helps debugging or handling.
- Do not swallow errors without reason.
- Do not convert every error into a generic string; preserve structure where useful.

## Validation boundaries

- Validate untrusted input at the edge of the system.
- If the repository uses Zod or contract schemas for a boundary, stay consistent with that approach.
- Normalize loose external payloads into internal stable types immediately.
- Do not pass raw external JSON shapes throughout the codebase unless the file is specifically an adapter/parser layer.

## Dependency discipline

Before adding a dependency, prefer:

1. existing repository utilities,
2. built-in platform features,
3. very small local code,
4. and only then a new package.

Do not add a dependency merely for convenience if the same result can be achieved clearly with existing tools.

## Imports and exports

- Preserve local import ordering/style already used in the package.
- Avoid circular import patterns.
- Re-export only what the package intentionally exposes.
- Do not create barrels that hide ownership boundaries unless the package already uses them.

## Package.json and tsconfig behavior

When editing `package.json` or TypeScript config:

- make the smallest necessary change,
- preserve existing script naming patterns,
- avoid speculative scripts,
- avoid changing module/build settings unless the task requires it,
- and explain downstream impact if config changes affect multiple packages.

## Preferred implementation style for this repository

Given the project goals, prefer:

- schema-backed parsers
- thin external clients
- explicit mapper/normalizer functions
- service layers with narrow responsibilities
- structured error classes
- minimal but meaningful comments
- clear naming over short naming

## Avoid these mistakes

- `any` used to silence uncertainty
- provider response shapes leaking everywhere
- hidden config lookups deep in logic
- giant multi-purpose service files
- unnecessary class hierarchies
- dependency additions without strong need
- claiming runtime behavior without verification

## Preferred response behavior

For TypeScript implementation tasks, respond with:

1. Understanding
2. Affected TypeScript files/config
3. Type and boundary considerations
4. Plan
5. Proposed code
6. Consistency check
7. Validation
