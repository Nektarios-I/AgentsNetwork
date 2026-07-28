function stripQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }

  return trimmed;
}

function parseScalar(value: string): string | boolean | number {
  const trimmed = stripQuotes(value);

  if (trimmed === "true") {
    return true;
  }

  if (trimmed === "false") {
    return false;
  }

  if (/^-?\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10);
  }

  if (/^-?\d+\.\d+$/.test(trimmed)) {
    return Number.parseFloat(trimmed);
  }

  return trimmed;
}

type YamlNode = Record<string, unknown>;

const ARRAY_KEYS = new Set(["blockOnSeverities", "blockOnVerdicts", "requiredGitHubChecks"]);

export function parsePolicyYaml(raw: string): YamlNode {
  const root: YamlNode = {};
  const stack: Array<{ indent: number; container: YamlNode | unknown[] }> = [{ indent: -1, container: root }];

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const indent = line.length - line.trimStart().length;

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }

    if (trimmed.startsWith("- ")) {
      const parent = stack[stack.length - 1].container;
      if (!Array.isArray(parent)) {
        throw new Error("Invalid policy YAML: list item without array parent.");
      }

      parent.push(parseScalar(trimmed.slice(2)));
      continue;
    }

    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, colonIndex).trim();
    const valuePart = trimmed.slice(colonIndex + 1).trim();
    const parent = stack[stack.length - 1].container as YamlNode;

    if (valuePart.length === 0) {
      if (ARRAY_KEYS.has(key)) {
        const array: unknown[] = [];
        parent[key] = array;
        stack.push({ indent, container: array });
        continue;
      }

      const child: YamlNode = {};
      parent[key] = child;
      stack.push({ indent, container: child });
      continue;
    }

    if (valuePart === "[]") {
      parent[key] = [];
      stack.push({ indent, container: parent[key] as unknown[] });
      continue;
    }

    parent[key] = parseScalar(valuePart);
  }

  return root;
}
