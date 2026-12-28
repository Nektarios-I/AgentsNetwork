import { expect, it } from "vitest";
import { redactSecrets } from "../../packages/evidence/src/index.ts";

const V = "hunter2hunter2";
it.each([
  `password: ${V}`, `  password: ${V}`, `db_password=${V}`, `DbPassword=${V}`, `api_key: ${V}`, `client_secret: ${V}`,
  `+password: ${V}`, `-  db_password=${V}`, `export db_password=${V}`, `password: ${V} # the old one`, `auth_token: ${V}`
])("hides %j", (line) => {
  const text = redactSecrets(`first: 1\n${line}\nlast: 2`, {});
  expect(text).not.toContain(V);
  expect(text).toMatch(/^first: 1\n[\s\S]*\nlast: 2$/);
});

it.each([
  "password: string;", "  token: string | undefined;", "const token = getToken();", "const token = await createToken(user1);",
  "password: config.password,", "secret = process.env.APP_SECRET;", "password: ${DB_PASSWORD}", "password=$DB_PASSWORD",
  "max_tokens: 200000", "max_tokens=200000", "+  token: request.headers.token,", "return { token, password };"
])("leaves %j alone", (line) => {
  expect(redactSecrets(line, {})).toBe(line);
});

it("still hides what it hid before", () => {
  for (const line of [`DB_PASSWORD=${V}`, `password = "${V}"`, `"password": "${V}"`, `redis://user:${V}@host`]) {
    expect(redactSecrets(line, {})).not.toContain(V);
  }
});
