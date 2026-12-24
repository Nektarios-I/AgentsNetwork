const TOKEN_PATTERNS: Array<[RegExp, string]> = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g, "private key"],
  [/\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g, "GitHub token"],
  [/\bpplx-[A-Za-z0-9]{20,}/g, "Perplexity key"],
  [/\b(?:sk|pk|rk)[-_](?:[A-Za-z]+[-_])*[A-Za-z0-9_-]{20,}/g, "API key"],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, "AWS key"],
  [/\bAIza[A-Za-z0-9_-]{35}/g, "Google key"],
  [/\bxox[abprs]-[A-Za-z0-9-]{10,}/g, "Slack token"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, "JWT"]
];

const SECRET_NAME = "[A-Za-z0-9_.-]*(?:password|passwd|secret|token|api[_-]?key|private[_-]?key|credential)[A-Za-z0-9_]*";
const QUOTED_VALUE = new RegExp(`(${SECRET_NAME}["']?\\s*[:=]\\s*)(["'\`])([^"'\`\\n]{6,})\\2`, "gi");
const ENV_VALUE = /^([+\- ]?\s*(?:export\s+)?[A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|PRIVATE_KEY|CREDENTIAL)[A-Z0-9_]*=)(?!["'])(\S{6,})/gm;
const URL_PASSWORD = /(\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]*:)([^\s@/]+)(@)/gi;
const BEARER = /(\bBearer\s+)[A-Za-z0-9._~+/-]{12,}=*/g;

const SECRET_ENV_NAME = /(PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|PRIVATE_KEY|CREDENTIAL)/i;

/**
 * Best effort: removes known key formats, values assigned to secret-looking names,
 * and the exact values of secrets in this process's own environment.
 */
export function redactSecrets(text: string, env: NodeJS.ProcessEnv = process.env): string {
  let result = text;

  for (const [name, value] of Object.entries(env)) {
    if (value && value.length >= 8 && SECRET_ENV_NAME.test(name)) {
      result = result.replaceAll(value, `[REDACTED ${name}]`);
    }
  }

  for (const [pattern, label] of TOKEN_PATTERNS) {
    result = result.replace(pattern, `[REDACTED ${label}]`);
  }

  return result
    .replace(QUOTED_VALUE, "$1$2[REDACTED]$2")
    .replace(ENV_VALUE, "$1[REDACTED]")
    .replace(URL_PASSWORD, "$1[REDACTED]$3")
    .replace(BEARER, "$1[REDACTED]");
}

/** Files whose content never leaves this machine, whatever it looks like. */
export function isSensitivePath(path: string): boolean {
  const name = path.split(/[\\/]/).pop()?.toLowerCase() ?? "";
  if (/^\.env(\..+)?$/.test(name)) {
    return !/\.(example|sample|template)$/.test(name);
  }

  return /\.(pem|key|p12|pfx|jks|keystore|kdbx)$/.test(name) || /^(id_(rsa|dsa|ecdsa|ed25519)|\.npmrc|\.netrc|\.pgpass|credentials(\.json)?)$/.test(name);
}
