# Support Policy

This document outlines the release lifecycle, Long-Term Support (LTS) commitment, versioning policy, and support channels for **ZapAction** across all official packages:

- `@zapaction/core`
- `@zapaction/react`
- `@zapaction/query`

All three packages are versioned and supported in lockstep.

## Long-Term Support (LTS) Commitment

ZapAction **`1.x`** is backed by a formal **Long-Term Support (LTS) commitment of at least 24 months** from the `1.0.0` release date:

- **Active Support:** From the `1.0.0` release until `2.0.0` is released (or for at least 12 months from `1.0.0`).
- **Maintenance / Security LTS:** At least **12 months** following the release of `2.0.0`, and never ending earlier than **24 months** after the `1.0.0` release date (whichever is later).

This guarantees production teams adopting `1.x` a predictable, minimum 24-month stability window before needing to plan a major upgrade.

## Release Lines & Support Status

| Release Line | Status | Initial Release | Active Support Ends | Maintenance / Security LTS Ends |
| --- | --- | --- | --- | --- |
| `0.x` (current: `0.3.x`) | Pre-1.0 (Active Development) | 2026-02-15 | On `1.0.0` release | No LTS (pre-1.0) |
| `1.x` (LTS) | Planned | TBD (`1.0.0`) | On `2.0.0` release (min. 12 months from `1.0.0`) | Min. 24 months from `1.0.0`, or 12 months after `2.0.0` (whichever is later) |

> Dates for `1.x` will be filled in when `1.0.0` is published.

## Support Phases

### Active Support

During Active Support, a release line receives:

- New backwards-compatible features and API enhancements
- General bug fixes and performance improvements
- Compatibility patches for supported peer dependencies (**Next.js**, **React**, **TanStack Query**, and **Zod**)
- Security patches

### Maintenance / Security LTS

During Maintenance / Security LTS, a release line receives:

- **Security patches** for confirmed vulnerabilities
- **Critical bug fixes** (e.g., runtime crashes, cache synchronization/invalidation regressions, server/client boundary leaks)
- **Essential ecosystem compatibility patches** to keep working with supported Next.js, React, TanStack Query, and Zod releases

No new features or non-critical refactors are backported during Maintenance / Security LTS.

### End of Life (EOL)

Once a release line reaches End of Life, it no longer receives bug fixes, compatibility updates, or security patches. Users on EOL versions should upgrade to an active or LTS release line.

## Ecosystem Compatibility Baseline

ZapAction targets the following peer dependency ranges (see `README.md` for the latest matrix):

- **Next.js:** `>= 15` (including Next.js 16)
- **React:** `>= 18.3` (including React 19)
- **TanStack Query:** `>= 5`
- **Zod:** `>= 4`

Minimum supported peer dependency versions will not be raised in a breaking way within a `1.x` minor or patch release.

## Semantic Versioning & Deprecation Policy

Starting with `1.0.0`, ZapAction strictly follows [Semantic Versioning 2.0.0](https://semver.org/):

- **MAJOR (`X.0.0`):** Breaking changes to public APIs, runtime contracts, or minimum peer dependency versions.
- **MINOR (`1.X.0`):** Backwards-compatible new features, options, and non-breaking enhancements.
- **PATCH (`1.0.X`):** Backwards-compatible bug fixes, compatibility patches, and security fixes.

### Pre-1.0 (`0.x`)

Prior to `1.0.0`, minor versions (`0.x.0`) may introduce breaking changes as APIs stabilize. Breaking changes are always documented in `CHANGELOG.md`.

### Deprecation Policy (`1.x` and later)

- Public APIs will not be removed or changed incompatibly within a major release line.
- Any planned deprecation will be announced at least **one minor version** prior to removal in a future major release.
- Deprecations are communicated via:
  1. `@deprecated` JSDoc tags with recommended replacements
  2. Dedicated entries in `CHANGELOG.md`
  3. Migration guidance ahead of the next major version

## Where to Get Help

- **Bug Reports & Feature Requests:** Open an issue in [GitHub Issues](https://github.com/yabafre/zapaction/issues) with a minimal reproduction and your versions of `@zapaction/*`, Next.js, React, TanStack Query, and Zod.
- **Questions, Usage Help & RFCs:** Start a thread in [GitHub Discussions](https://github.com/yabafre/zapaction/discussions).
- **Security Vulnerabilities:** Please report security issues privately using [GitHub Security Advisories](https://github.com/yabafre/zapaction/security/advisories/new). Do not open public issues for undisclosed security vulnerabilities.
