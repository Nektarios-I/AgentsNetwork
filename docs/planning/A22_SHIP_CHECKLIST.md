# A22 Ship Checklist (Human)

Agents can prepare docs and local validation. **Only you** can create the GitHub remote, push, open the PR, and publish the release tag.

## Preconditions (agent should have done)

- [ ] Branch `a2-operational-foundation` includes A2–A22 commits
- [ ] Root version is `0.2.0` in `package.json`
- [ ] `pnpm test` and `pnpm test:e2e` pass locally
- [ ] Uncommitted **UI-only** work is either committed separately or left unstaged (do not mix into a confused ship PR)

## 1. Create remote repository (once)

Local clone currently has **no `origin`**. Create an empty GitHub repo (example name: `AgentsNetwork` or `agent-control-plane`), then:

```powershell
cd C:\path\to\AgentsNetwork
git remote add origin https://github.com/<YOU>/<REPO>.git
```

**Default branch recommendation:** create the GitHub repo with default branch **`master`** to match this local history, *or* create as `main` and open the PR with `base: main` after an initial push of `master` renamed/mirrored. CI already triggers on both `main` and `master`.

## 2. Push the feature branch

```powershell
git push -u origin a2-operational-foundation
```

Optional: also push `master` so the PR has a base:

```powershell
git push -u origin master
```

## 3. Open the pull request

```powershell
gh pr create --base master --head a2-operational-foundation --title "A2–A22: operational foundation through ship readiness" --body-file docs/A22_PR_BODY.md
```

Or use the GitHub UI. Review CI: bootstrap, e2e (Redis service), docker-build.

## 4. Merge after review

Merge only when CI is green and you are satisfied with the diff size (large: A2–A22).

## 5. Release tag `v0.2.0` (optional, after merge)

On the default branch after merge:

```powershell
git checkout master   # or main
git pull
git tag -a v0.2.0 -m "ACP v0.2.0 — operational foundation through A22 ship gate"
git push origin v0.2.0
```

This should trigger `.github/workflows/release-images.yml` (GHCR push, cosign, Syft SBOM). Confirm workflow permissions: `packages: write`, `id-token: write`.

## 6. Live integrations (separate from ship)

Still optional after ship — see §4 of [HUMAN_ACTIONS.md](../../HUMAN_ACTIONS.md) and [docs/A3_ENV_SETUP.md](../A3_ENV_SETUP.md).

## Do not

- Force-push `master`/`main` without intent
- Commit `.env`, PEMs, or API keys
- Expect the agent to create the GitHub repo or push without your credentials/remote
