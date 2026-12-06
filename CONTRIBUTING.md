# Contributing to ZapAction

Thank you for your interest in contributing to **ZapAction**! Whether you are reporting a bug, proposing a feature, improving documentation, or opening a pull request, this guide outlines our workflow, local development setup, and triage commitments.

---

## Issue & PR Triage SLA

We are committed to timely, transparent communication on all issues and pull requests. All response targets below are measured in business days (Monday–Friday, excluding major holidays), except for critical/security reports.

| Category | First Response / Triage Target | Follow-up / Resolution Target |
| --- | --- | --- |
| **Security vulnerabilities** | **24 hours** (private report) | Mitigation plan or patch within **48 hours** |
| **Critical bugs** (data loss, crashes, severe regressions, broken builds) | **24 hours** | Triage & fix plan within **48 hours** |
| **Regular bug reports** | **2 business days** | Prioritized and scheduled during triage |
| **Pull requests (first review)** | **3 business days** | Follow-up reviews within **2 business days** of updates |
| **Feature requests & RFCs** | **5 business days** | Direction feedback (accepted, needs discussion, or declined) |
| **Questions & general discussions** | **5 business days** | Best-effort community & maintainer support |

> **Security Reports:** Please do **not** open a public GitHub issue for suspected security vulnerabilities. Report them privately via GitHub Security Advisories on the repository so we can coordinate a fix before disclosure.

### Triage, Labeling & Prioritization Workflow

Every incoming issue goes through the following triage process:

1. **Intake (`needs-triage`)** — New issues are reviewed for completeness, checked against existing issues for duplicates, and verified against supported versions.
2. **Classification (Type Labels)** — Maintainers assign one or more type labels:
   - `bug` — Confirmed defect or regression.
   - `enhancement` — Feature request or improvement.
   - `rfc` — Architectural or public API design proposal.
   - `documentation` — Docs, examples, or README improvements.
   - `question` — Usage questions or clarifications.
   - `security` — Security-related issues (after private coordination).
3. **Prioritization (Priority Labels)** — Confirmed issues are assigned a priority level:
   - `priority: critical` (`P0`) — Security vulnerabilities, crashes, or regressions breaking core functionality. Handled immediately.
   - `priority: high` (`P1`) — Significant bugs without a clean workaround or release blockers. Scheduled for the active milestone.
   - `priority: medium` (`P2`) — Standard bugs with workarounds and high-value enhancements. Queued in the backlog.
   - `priority: low` (`P3`) — Minor polish, edge cases, or nice-to-have ideas. Often paired with `help wanted` or `good first issue`.
4. **Status & Follow-up Labels**:
   - `needs-repro` — Additional details or a minimal reproduction are required before investigation can continue. Issues waiting on reporter input for **14 days** without activity may be closed automatically and can be reopened at any time with new information.
   - `accepted` — Confirmed and ready for implementation.
   - `in-progress` — Actively being worked on (linked to an open PR).
   - `blocked` — Waiting on an upstream dependency or another issue.
   - `help wanted` / `good first issue` — Open for community contributors to pick up.

---

## Prerequisites & Local Setup

This monorepo uses **Node.js `>= 22`**, **pnpm** (`pnpm@10.6.0`), and **Turborepo**.

> Published `@zapaction/*` packages support consumers using npm, pnpm, yarn, or bun, but repo development uses `pnpm`.

1. **Enable Corepack** (recommended so pnpm matches `packageManager` in `package.json`):

   ```bash
   corepack enable
   ```

2. **Fork and clone the repository:**

   ```bash
   git clone https://github.com/<your-username>/zapaction.git
   cd zapaction
   ```

3. **Install dependencies:**

   ```bash
   pnpm install
   ```

---

## Monorepo Structure

The pnpm workspace (`pnpm-workspace.yaml`) is organized into:

- `packages/core` — `@zapaction/core` (action definitions, context, query keys, tags, logger)
- `packages/react` — `@zapaction/react` (`useAction`, `ActionErrorBoundary`, `useActionErrorReset`)
- `packages/query` — `@zapaction/query` (`useActionQuery`, `useActionMutation`, tag registry & invalidation)
- `apps/docs` — `@zapaction/docs` (documentation site)
- `examples/next-app` — Next.js example application

---

## Workspace Commands

Run these from the repository root (orchestrated via Turborepo):

```bash
pnpm install        # Install all workspace dependencies
pnpm run dev        # Start the docs app (@zapaction/docs) in dev mode
pnpm run dev:all    # Run dev mode across all workspaces
pnpm build          # Build all packages and apps
pnpm typecheck      # Run TypeScript typechecking across all workspaces
pnpm test           # Run Vitest test suites across all workspaces
pnpm lint           # Run linting across all workspaces
```

To target a single package while iterating, use pnpm's `--filter` flag:

```bash
pnpm --filter @zapaction/core test
pnpm --filter @zapaction/query build
```

---

## Pull Request Guidelines

1. **Branch from `main`** using a descriptive branch name (e.g., `fix/query-tag-invalidation` or `feat/action-context-helper`).
2. **Keep changes focused** — Prefer small, self-contained PRs over sweeping changes. For large features or public API changes, open an issue or RFC first.
3. **Preserve compatibility targets** — Changes to published packages must remain compatible with:
   - Next.js `>= 15` (including Next.js 16)
   - React `>= 18.3` (including React 19)
   - TanStack Query `>= 5`
   - Zod `>= 4`
4. **Add or update tests** — Bug fixes should include a regression test; new features should include unit tests covering core behavior and edge cases.
5. **Update documentation** — Update `README.md` or `apps/docs` when adding or changing public APIs.
6. **Verify locally before opening a PR** — CI (`.github/workflows/ci.yml`) runs `pnpm install --frozen-lockfile`, `pnpm run build`, `pnpm run typecheck`, and `pnpm run test` on Node.js 22 and 24. Run the full suite locally before pushing:

   ```bash
   pnpm build
   pnpm typecheck
   pnpm test
   pnpm lint
   ```

7. **Write a clear PR description** — Summarize what changed, why, how it was verified, and link any related issues (e.g., `Fixes #123`).

---

## Reporting Bugs & Requesting Features

- **Bug reports** should include:
  - Versions of `@zapaction/*`, Next.js, React, TanStack Query, Zod, and Node.js.
  - Clear steps to reproduce (ideally a minimal reproduction repository or snippet).
  - Expected behavior vs. actual behavior, including full error messages or stack traces.
- **Feature requests** should describe the use case, the problem it solves, and a sketch of the proposed API if applicable.

---

## Releasing & Publishing

Releases are automated via `.github/workflows/release.yml` and publish `@zapaction/core`, `@zapaction/react`, and `@zapaction/query` to npm in dependency order, then create a GitHub Release from `CHANGELOG.md`.

### Option 1: Push a version tag on `main`

1. Update `CHANGELOG.md` and sync package versions on `main`:

   ```bash
   pnpm release:version 0.3.1
   git commit -am "chore(release): v0.3.1"
   git push origin main
   ```

2. Create and push the matching tag:

   ```bash
   git tag -a v0.3.1 -m "Release v0.3.1"
   git push origin v0.3.1
   ```

The `Release` workflow verifies the tagged commit is merged into `main`, runs `build`, `typecheck`, and `test:coverage`, publishes all three packages to npm, and creates the GitHub Release.

### Option 2: Trigger manually from GitHub Actions (`workflow_dispatch`)

1. Open **Actions → Release → Run workflow** on the `main` branch.
2. Enter the target SemVer version (e.g. `0.3.1` or `1.0.0-beta.1`) and optionally enable `dry_run`.
3. The workflow syncs all `package.json` versions, runs full verification, commits and tags `v<version>` on `main`, publishes to npm, and creates the GitHub Release.

> **Authentication:** Configure either an `NPM_TOKEN` repository secret (with publish access to `@zapaction/*`) or npm Trusted Publishing (OIDC) for `yabafre/zapaction` / `release.yml`.
