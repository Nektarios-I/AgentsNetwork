import { checkEnvironment } from "./env-check.ts";

export interface IntegrationStatus {
  id: string;
  label: string;
  mode: "live" | "stub";
  envVar: string;
}

export function getIntegrationStatus(): IntegrationStatus[] {
  const check = checkEnvironment();
  const byKey = new Map(check.variables.map((variable) => [variable.key, variable]));

  const integrations: Array<{ id: string; label: string; envVar: string }> = [
    { id: "github", label: "GitHub", envVar: "ACP_GITHUB_TOKEN" },
    { id: "perplexity", label: "Perplexity reviewer", envVar: "ACP_PERPLEXITY_API_KEY" },
    { id: "cursor", label: "Cursor agent", envVar: "ACP_CURSOR_API_KEY" }
  ];

  return integrations.map((integration) => {
    const variable = byKey.get(integration.envVar);
    const live = Boolean(variable?.hasValue);

    return {
      ...integration,
      mode: live ? "live" : "stub"
    };
  });
}

export function extractRunIntegrationModes(run: unknown): Record<string, string> | null {
  if (!run || typeof run !== "object") {
    return null;
  }

  const metadata = (run as { metadata?: { integrationModes?: Record<string, string> } }).metadata;
  return metadata?.integrationModes ?? null;
}
