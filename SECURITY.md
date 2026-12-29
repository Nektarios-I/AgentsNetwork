# Security

**This project is not maintained.** Security reports may not be answered and no fixes are planned. Do not run it where a
failure would matter.

- The API and panel have no login. Keep them on your own machine.
- A Git worktree separates changes. It is not a sandbox: an agent or a test command can reach your files and network.
- Acceptance commands run code that an agent can change.
- Removing secrets from text sent to a reviewer is best effort.
- Keys belong in `.env`, which is not committed. Set spending limits in your provider accounts.

There is no private reporting channel. Do not put secrets or other sensitive details in a public issue.
