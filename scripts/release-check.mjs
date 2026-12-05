#!/usr/bin/env node
// Pre-submission guard for App Store / Play builds. Run after `npm run cap:sync`:
//   npm run release:check
// Fails (exit 1) on anything that would ship a broken or dev-pointed binary.
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const read = (p) => readFileSync(resolve(root, p), "utf8");
const errors = [];
const warnings = [];

// 1. Native configs must load the bundled app, never a dev server (live reload).
for (const p of ["ios/App/App/capacitor.config.json", "android/app/src/main/assets/capacitor.config.json"]) {
  if (!existsSync(resolve(root, p))) {
    warnings.push(`${p} missing: run \`npm run cap:sync\` first`);
    continue;
  }
  const cfg = JSON.parse(read(p));
  if (cfg.server?.url) errors.push(`${p} points at ${cfg.server.url}. Run \`npx cap sync\` without CAP_SERVER_URL.`);
  if (cfg.server?.cleartext) errors.push(`${p} allows cleartext HTTP.`);
}

// 2. One version everywhere.
const pkgVersion = JSON.parse(read("package.json")).version;
const gradle = read("android/app/build.gradle");
const gradleName = gradle.match(/versionName\s+"([^"]+)"/)?.[1];
const gradleCode = Number(gradle.match(/versionCode\s+(\d+)/)?.[1]);
const pbx = read("ios/App/App.xcodeproj/project.pbxproj");
const iosVersions = [...new Set([...pbx.matchAll(/MARKETING_VERSION = ([^;]+);/g)].map((m) => m[1]))];
const iosBuilds = [...new Set([...pbx.matchAll(/CURRENT_PROJECT_VERSION = ([^;]+);/g)].map((m) => Number(m[1])))];

if (gradleName !== pkgVersion) errors.push(`Android versionName ${gradleName} ≠ package.json ${pkgVersion}`);
if (iosVersions.length !== 1 || iosVersions[0] !== pkgVersion)
  errors.push(`iOS MARKETING_VERSION ${iosVersions.join(",")} ≠ package.json ${pkgVersion}`);
if (iosBuilds.length !== 1) errors.push(`iOS CURRENT_PROJECT_VERSION differs between Debug and Release: ${iosBuilds.join(",")}`);
if (iosBuilds[0] !== gradleCode) warnings.push(`iOS build ${iosBuilds[0]} and Android versionCode ${gradleCode} differ (allowed, but keep them in step)`);

// 3. iOS plist sanity.
const plist = read("ios/App/App/Info.plist");
if (plist.includes("<string>armv7</string>")) errors.push("Info.plist requires armv7; use arm64.");
if (!plist.includes("ITSAppUsesNonExemptEncryption")) warnings.push("Info.plist has no ITSAppUsesNonExemptEncryption key.");

// 4. Store builds must not ship local-only data mode.
for (const env of [".env.production", ".env"]) {
  if (existsSync(resolve(root, env)) && /^VITE_DATA_MODE\s*=\s*local/m.test(read(env)))
    errors.push(`${env} sets VITE_DATA_MODE=local; store builds must use the cloud backend.`);
}

// 5. Android release signing.
if (!existsSync(resolve(root, "android/keystore.properties")))
  warnings.push("android/keystore.properties missing: `bundleRelease` will produce an unsigned bundle.");

for (const w of warnings) console.warn(`warn  ${w}`);
for (const e of errors) console.error(`FAIL  ${e}`);
if (errors.length) process.exit(1);
console.log(`ok    Sella ${pkgVersion} (iOS build ${iosBuilds[0]}, Android code ${gradleCode}) ready to archive`);
