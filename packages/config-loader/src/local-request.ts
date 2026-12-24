function host_name(value: string): string | undefined {
  try {
    return new URL(value.includes("://") ? value : `http://${value}`).hostname.toLowerCase();
  } catch {
    return undefined;
  }
}

/**
 * The API and the UI have no login. A website in the user's browser can still reach them,
 * but then the Host or Origin header names that website. Other names of this machine or of a
 * container go into ACP_HTTP_ALLOWED_HOSTS, separated by commas.
 */
export function is_local_request(
  headers: { host?: string; origin?: string | string[] },
  env: NodeJS.ProcessEnv = process.env
): boolean {
  const allowed = new Set([
    "localhost",
    "127.0.0.1",
    "[::1]",
    ...(env.ACP_HTTP_ALLOWED_HOSTS ?? "").toLowerCase().split(",").map((name) => name.trim()).filter(Boolean)
  ]);
  const origin = Array.isArray(headers.origin) ? headers.origin[0] : headers.origin;
  return [headers.host ?? "", ...(origin === undefined ? [] : [origin])].every((value) => {
    const name = host_name(value);
    return name !== undefined && allowed.has(name);
  });
}
