// Builds one business's iPhone app (its KIKI site, full screen, in a small native app) and, with the business's
// App Store Connect API key, signs it in their Apple account and uploads it to their App Store Connect.
//
//   node build-ios.mjs job.json
//
// job.json: { "mode": "simulator" | "upload", "site": "https://…", "host": "glow.kiki.app", "name": "Glow",
//   "brand": "#be185d", "bundleId": "com.glow.app", "teamId": "ABCDE12345", "version": "1.0.3", "build": 3,
//   "iconUrl": "…/app-icon/1024", "workDir": "…", "asc": { "issuerId": "…", "keyId": "…", "keyPath": "…/AuthKey_X.p8" } }
// Prints one line at the end: RESULT {json}. Needs a Mac with Xcode.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const done = (result) => { console.log(`RESULT ${JSON.stringify(result)}`); process.exit(result.ok ? 0 : 1); };
const swift = (s) => JSON.stringify(String(s)); // a safe Swift string literal
const pbx = (s) => String(s).replace(/["\\\n]/g, "");
function rgb(hex) {
  const h = String(hex || "#ffffff").replace("#", "");
  const n = [0, 2, 4].map((i) => (parseInt(h.slice(i, i + 2), 16) || 0) / 255);
  return `Color(red: ${n[0].toFixed(3)}, green: ${n[1].toFixed(3)}, blue: ${n[2].toFixed(3)})`;
}
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });

async function main() {
  const job = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  if (!/^[A-Za-z0-9.-]+$/.test(job.bundleId || "")) return done({ ok: false, error: "Bad app ID" });

  // 1. The project, from the template, made for this business
  fs.rmSync(job.workDir, { recursive: true, force: true });
  fs.cpSync(path.join(here, "ios-template"), job.workDir, { recursive: true });
  const projectFile = path.join(job.workDir, "KikiApp.xcodeproj/project.pbxproj");
  let project = fs.readFileSync(projectFile, "utf8");
  project = project.replaceAll("__BUNDLE_ID__", pbx(job.bundleId)).replaceAll("__DISPLAY_NAME__", pbx(job.name).slice(0, 30))
    .replaceAll("__TEAM_ID__", pbx(job.teamId || "")).replaceAll("__VERSION__", pbx(job.version || "1.0.0")).replaceAll("__BUILD__", String(Number(job.build) || 1));
  fs.writeFileSync(projectFile, project);
  const offline = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;font-family:-apple-system,system-ui;text-align:center;padding:24px;color:#0f172a}p{margin:0;color:#64748b}</style></head><body><b style="font-size:22px">${String(job.name).replace(/[<>&"]/g, "")}</b><p>You're offline. Pull down to try again.</p></body></html>`;
  fs.writeFileSync(path.join(job.workDir, "KikiApp/Config.swift"), `// Written by KIKI's builder for this business.
import SwiftUI

enum AppConfig {
    static let startURL = URL(string: ${swift(job.site)})!
    static let host = ${swift(String(job.host).toLowerCase())}
    static let name = ${swift(job.name)}
    static let brand = ${rgb(job.brand)}
    static let background = ${rgb(job.background || "#ffffff")}
    static let offlineHTML = ${swift(offline)}
}
`);

  // 2. The app icon: 1024 px with no transparency (Apple's rule)
  const res = await fetch(job.iconUrl);
  if (!res.ok) return done({ ok: false, error: `Couldn't get the app icon (${res.status})` });
  const tmp = path.join(job.workDir, "icon-source.png");
  fs.writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
  const flat = path.join(job.workDir, "icon-flat.jpg");
  run("sips", ["-s", "format", "jpeg", tmp, "--out", flat], { stdio: "ignore" });
  run("sips", ["-s", "format", "png", "-z", "1024", "1024", flat, "--out", path.join(job.workDir, "KikiApp/Assets.xcassets/AppIcon.appiconset/AppIcon.png")], { stdio: "ignore" });

  const xcode = ["-project", path.join(job.workDir, "KikiApp.xcodeproj"), "-scheme", "KikiApp", "-derivedDataPath", path.join(job.workDir, "dd")];
  if (job.mode === "simulator") {
    // 3a. A test build for the iPhone simulator (no Apple account needed)
    run("xcodebuild", [...xcode, "-configuration", "Debug", "-sdk", "iphonesimulator", "-destination", "generic/platform=iOS Simulator", "CODE_SIGNING_ALLOWED=NO", "build"]);
    const app = path.join(job.workDir, "dd/Build/Products/Debug-iphonesimulator/KikiApp.app");
    if (!fs.existsSync(app)) return done({ ok: false, error: "The build didn't produce an app" });
    return done({ ok: true, mode: "simulator", app });
  }

  // 3b. Archive, signed in the business's own Apple account (automatic signing with their API key), and upload
  const asc = job.asc || {};
  if (!asc.issuerId || !asc.keyId || !asc.keyPath || !job.teamId) return done({ ok: false, error: "Connect your Apple account first" });
  const auth = ["-allowProvisioningUpdates", "-authenticationKeyPath", asc.keyPath, "-authenticationKeyID", asc.keyId, "-authenticationKeyIssuerID", asc.issuerId];
  const archive = path.join(job.workDir, "KikiApp.xcarchive");
  run("xcodebuild", [...xcode, "-configuration", "Release", "-destination", "generic/platform=iOS", "-archivePath", archive, ...auth, "archive"]);
  const options = path.join(job.workDir, "ExportOptions.plist");
  fs.writeFileSync(options, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>method</key><string>app-store-connect</string>
<key>destination</key><string>upload</string>
<key>signingStyle</key><string>automatic</string>
<key>teamID</key><string>${pbx(job.teamId)}</string>
<key>uploadSymbols</key><true/>
<key>manageAppVersionAndBuildNumber</key><false/>
</dict></plist>`);
  run("xcodebuild", ["-exportArchive", "-archivePath", archive, "-exportOptionsPlist", options, "-exportPath", path.join(job.workDir, "export"), ...auth]);
  done({ ok: true, mode: "upload", version: job.version, build: job.build });
}

main().catch((e) => done({ ok: false, error: String(e && e.message ? e.message : e).slice(0, 2000) }));
