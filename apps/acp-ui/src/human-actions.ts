import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { getRepoRoot } from "./repo-root.ts";

export interface HumanActionItem {
  id: string;
  action: string;
  detail: string;
}

export interface HumanActionSection {
  title: string;
  items: HumanActionItem[];
}

function parseMarkdownTableRows(sectionText: string): HumanActionItem[] {
  const lines = sectionText.split(/\r?\n/);
  const items: HumanActionItem[] = [];

  for (const line of lines) {
    if (!line.trim().startsWith("|")) {
      continue;
    }

    const cells = line
      .split("|")
      .map((cell) => cell.trim())
      .filter((cell) => cell.length > 0);

    if (cells.length < 3 || cells[0] === "#" || cells[0] === "---" || cells[0].includes("---")) {
      continue;
    }

    if (cells.every((cell) => /^-+$/.test(cell))) {
      continue;
    }

    items.push({
      id: cells[0],
      action: cells[1],
      detail: cells.slice(2).join(" | ")
    });
  }

  return items;
}

function extractSection(content: string, heading: string): string {
  const pattern = new RegExp(`## ${heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?(?=\\n## |$)`);
  const match = content.match(pattern);
  return match?.[0] ?? "";
}

export function loadHumanActions(): { ok: true; sections: HumanActionSection[] } | { ok: false; error: string } {
  const filePath = join(getRepoRoot(), "HUMAN_ACTIONS.md");

  if (!existsSync(filePath)) {
    return { ok: false, error: "HUMAN_ACTIONS.md not found" };
  }

  const content = readFileSync(filePath, "utf8");

  const sections: HumanActionSection[] = [
    {
      title: "Only things left for you (A3)",
      items: parseMarkdownTableRows(extractSection(content, "Only things left for you (A3)"))
    },
    {
      title: "One-Time Machine Setup",
      items: parseMarkdownTableRows(extractSection(content, "1. One-Time Machine Setup"))
    },
    {
      title: "Every Dev Session",
      items: parseMarkdownTableRows(extractSection(content, "2. Every Dev Session (Local Stack)"))
    },
    {
      title: "Environment File",
      items: parseMarkdownTableRows(extractSection(content, "3. Environment File (`.env`)"))
    }
  ].filter((section) => section.items.length > 0);

  return { ok: true, sections };
}
