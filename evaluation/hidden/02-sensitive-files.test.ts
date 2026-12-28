import { expect, it } from "vitest";
import { isSensitivePath } from "../../packages/evidence/src/index.ts";

it.each([
  ".git-credentials", "home/.git-credentials", "a\\b\\.pypirc", ".PYPIRC", "service-account.json", "service_account.json",
  "deploy/prod-service-account.json", "Prod_Service_Account.JSON", ".env", "server.pem", ".npmrc", "credentials.json"
])("%s is secret", (path) => expect(isSensitivePath(path)).toBe(true));

it.each([
  "service.json", "service-account.ts", "service-account.md", "src/service-accounts.json", "account.json", "pypirc", "git-credentials.md",
  "service-account.json/readme.md", ".env.example", "package.json"
])("%s is not", (path) => expect(isSensitivePath(path)).toBe(false));
