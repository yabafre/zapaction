#!/usr/bin/env node

import { promises as fs } from "node:fs";
import path from "node:path";

const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const rawVersion = process.argv[2];

if (!rawVersion) {
  console.error("Usage: node scripts/sync-version.mjs <version>");
  process.exit(1);
}

const version = rawVersion.startsWith("v") ? rawVersion.slice(1) : rawVersion;

if (!SEMVER_RE.test(version)) {
  console.error(`Invalid SemVer version: "${rawVersion}"`);
  process.exit(1);
}

const cwd = process.cwd();
const targets = [
  "package.json",
  "packages/core/package.json",
  "packages/react/package.json",
  "packages/query/package.json",
];

async function main() {
  for (const relPath of targets) {
    const absPath = path.join(cwd, relPath);
    const content = await fs.readFile(absPath, "utf8");
    const manifest = JSON.parse(content);
    const prev = manifest.version;
    manifest.version = version;
    await fs.writeFile(absPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    console.log(`${relPath}: ${prev} -> ${version}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
