# ACP UI — Start stack + multi-hour independent loop

> **Historical document.** ACP is a completed experiment. This text is not current; see the [case study](CASE_STUDY.md).

Open: **http://127.0.0.1:3080/stack.html**

UI must already be running (`pnpm -F acp-ui dev` or `pnpm dev:ui` from repo root).

---

## A. Start from the UI (preferred)

### 1) Stack screen — bring infra up

1. Open **http://127.0.0.1:3080/stack.html**
2. Click **Start Redis**
   - Wait until status shows Redis reachable (not red / not “down”).
   - If it fails: Redis is often WSL-only. See CLI fallback below.
3. Click **Start stack** (primary blue button)
   - Wait until status shows stack up / control-plane healthy.
4. Optional: click **Diagnose (ready)** — should report ready.

**Port conflict:** if Start stack fails because something else owns `:3000`, stop that process or set in `.env`:

```env
ACP_HTTP_PORT=3010
PORT=3010
```

Then click **Start stack** again (or use CLI fallback with the same env).

### 2) New Task — submit an autonomous (low-interrupt) run

1. Open **New Task** → **http://127.0.0.1:3080/task-new.html**
2. Fill:

| Field | Value for a multi-hour independent loop |
|-------|----------------------------------------|
| Objective | A real, bounded but long-running goal (e.g. implement + iterate on a feature in your target repo until review passes) |
| Adapter | Live worker you use for real work (e.g. `copilot-pr` / Cursor adapter — whatever appears in the dropdown and has keys in `.env`) |
| Policy | `local-dev-policy` (higher remediation cycles: `maxCycles: 5`) |
| Risk tier | `low` or `medium` — both can auto-complete under local-dev-policy |
| Owner / Repo | Your real GitHub owner + repo (not `dev-sandbox` if you want live PRs) |
| Review simulation | leave **— none —** for live work |

3. Click **Submit task**
4. You land on **Run Detail** (auto-polls every ~2s). Copy the `runId`.

### 3) Leave it alone — operator loop for hours

While it runs independently:

| Screen | When to open |
|--------|----------------|
| **Run Detail** | Watch `state`, `phase`, `cycle`, waiting reason, usage/budget |
| **Attention** (`/attention.html`) | Only when state is `awaiting_approval` or `awaiting_human` |
| **Runs** | See risk/phase/cycle/waiting columns |
| **Logs** | If adapter or control-plane looks stuck |

**Do not** keep clicking Resume while it is waiting — waiting is intentional.

When Attention shows an item:

- **Approval:** choose decide → usually `approve` / `request_changes` / `reject`
- **Human request:** answer / complete_manual / defer / reject  
  Never paste secrets into UI fields — use `secret_ref` + attestation only.

Terminal states (run is done): e.g. `completed`, `failed`, `cancelled`, `escalated`.  
Non-terminal (keep waiting): `running`, `awaiting_approval`, `awaiting_human`, `waiting_for_external_event`.

### 4) Stop when finished

1. **Stack** → **Stop stack**
2. Only if you also want Docker/infra down: **Stop + Docker**

---

## B. CLI fallback (same machine)

Run from repo root in PowerShell.

### Start UI only

```powershell
pnpm -F acp-ui dev
```

→ http://127.0.0.1:3080/stack.html

### Start Redis (Windows / WSL)

```powershell
node scripts/ui-redis-start.mjs
```

If that fails:

```powershell
wsl -e bash -lc "sudo service redis-server start && redis-cli ping"
```

Windows must be able to open `127.0.0.1:6379`. If Redis is bound only inside WSL and Windows times out, fix WSL Redis bind / portproxy before starting the stack.

### Start full stack (detached)

```powershell
node scripts/dev-start-detached.mjs
```

Optional alternate HTTP port (when `:3000` is taken):

```powershell
$env:ACP_HTTP_PORT = "3010"
$env:PORT = "3010"
node scripts/dev-start-detached.mjs
```

### Probe

```powershell
curl.exe -s http://127.0.0.1:3000/health
curl.exe -s http://127.0.0.1:3000/ready
# if you used 3010:
curl.exe -s http://127.0.0.1:3010/health
```

### Submit + follow (CLI mirror of UI)

```powershell
node scripts/dev-cli.mjs task submit `
  --objective "Your multi-hour objective here" `
  --adapter copilot-pr `
  --policy local-dev-policy `
  --risk-tier medium `
  --owner YOUR_OWNER `
  --repo YOUR_REPO

node scripts/dev-cli.mjs run follow <runId>
node scripts/dev-cli.mjs run status <runId>
```

### Stop

```powershell
node scripts/dev-down.mjs
```

---

## C. What “independent for some hours” actually means here

ACP does **not** have a wall-clock “run for N hours” switch. A long independent loop is:

1. **Low/medium risk** + **`local-dev-policy`** so the worker↔reviewer remediation loop can continue without you.
2. A **live adapter** that does real work (PR checks, waits for external events can span hours).
3. You only intervene on **Attention** (approval, human question, budget exhaustion, non-progress).
4. M6 durability: waiting runs survive control-plane restart; cancel/resume/expiry behave predictably.

Budget in `local-dev-policy` is **disabled by default**. If you enable budget later, exhaustion pauses as `awaiting_human` instead of burning forever.

---

## D. Quick checklist before you walk away

- [ ] UI open on :3080  
- [ ] Redis reachable  
- [ ] Stack up / `/ready` ok  
- [ ] Task submitted with `local-dev-policy` + `low`/`medium`  
- [ ] Live adapter + real owner/repo + keys in `.env`  
- [ ] Bookmark **Attention** + your **Run Detail** URL  
- [ ] Know how to **Stop stack** when done  
