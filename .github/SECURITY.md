# Security Policy

## Supported versions

Security fixes are applied on the latest `main` branch of Spark AI.

| Version | Supported |
| --- | --- |
| `main` (latest) | Yes |
| Older commits / forks | No |

## Reporting a vulnerability

Please **do not** open a public GitHub issue for security problems.

Prefer one of these private channels:

1. **GitHub private vulnerability reporting** — on this repo, open **Security** → **Advisories** → **Report a vulnerability** (if enabled), or use [Security Advisories](https://github.com/DurgeshShewale29/Spark-AI/security/advisories/new).
2. **Email the maintainer** via the contact listed on the [GitHub profile](https://github.com/DurgeshShewale29).

Include:

- A short description of the issue
- Steps to reproduce (or a proof of concept)
- Impact (e.g. data exposure, auth bypass, RCE in the browser shell)
- Your preferred contact method

## What to expect

- We aim to acknowledge reports within **7 days**.
- Valid issues will be fixed or mitigated as soon as practical; we may ask for more detail.
- Please give us a reasonable window to ship a fix before any public disclosure.

## Scope notes

Spark AI runs generated code in the browser (WebContainers) and talks to third-party APIs (auth, LLM providers, database). Reports that involve:

- Secrets or keys leaking from the app or docs
- Auth / session flaws (e.g. Clerk integration misuse)
- Unsafe handling of user-uploaded or agent-generated project files
- Cross-user data exposure in shared/history features

are especially welcome.

Out of scope for this policy: vulnerabilities only in third-party services themselves (report those upstream), or issues that require an already-compromised local machine.
