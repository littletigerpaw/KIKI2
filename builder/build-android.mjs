// Builds one business's Android app (a Trusted Web Activity: its KIKI site, full screen) as a signed .aab
// ready to upload in the business's own Play Console. Never asks questions; reads one job file:
//
//   node build-android.mjs job.json
//
// job.json: { "twa": {...twa-manifest fields...}, "workDir": "...", "out": ".../app.aab",
//             "keystore": { "path": "...", "alias": "android", "password": "...", "create": { "name": "...", "country": "US" } } }
// Passwords can also come from KIKI_KEYSTORE_PASSWORD. Prints one line at the end: RESULT {json}.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { BufferedLog, Config, ConsoleLog, JarSigner, JdkHelper, KeyTool, TwaGenerator, TwaManifest } from "@bubblewrap/core";

const done = (result) => { console.log(`RESULT ${JSON.stringify(result)}`); process.exit(result.ok ? 0 : 1); };

function jdkPath() {
  if (process.env.KIKI_JDK) return process.env.KIKI_JDK;
  try { return execFileSync("/usr/libexec/java_home", ["-v", "17"]).toString().trim(); } catch { return process.env.JAVA_HOME; }
}
const sdkPath = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(process.env.HOME_REAL || process.env.HOME, "Library/Android/sdk");

async function main() {
  const job = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const ks = job.keystore;
  const password = ks.password || process.env.KIKI_KEYSTORE_PASSWORD;
  if (!password) return done({ ok: false, error: "No keystore password" });
  const log = new ConsoleLog("build");
  const config = new Config(jdkPath(), sdkPath);
  const jdk = new JdkHelper(process, config);
  const keytool = new KeyTool(jdk, log);
  const keyOptions = { path: ks.path, alias: ks.alias, password, keypassword: password };

  // 1. The business's signing key (made once, then kept by KIKI for every update)
  if (!fs.existsSync(ks.path)) {
    if (!ks.create) return done({ ok: false, error: "No signing key" });
    fs.mkdirSync(path.dirname(ks.path), { recursive: true });
    await keytool.createSigningKey({ ...keyOptions, fullName: ks.create.name, organizationalUnit: "Apps", organization: ks.create.name, country: ks.create.country || "US" });
  }

  // 2. The Android project, from the store's settings
  fs.rmSync(job.workDir, { recursive: true, force: true });
  fs.mkdirSync(job.workDir, { recursive: true });
  const twa = new TwaManifest({
    display: "standalone", themeColorDark: "#000000", navigationColor: "#000000", navigationColorDark: "#000000",
    navigationDividerColor: "#00000000", navigationDividerColorDark: "#00000000", backgroundColor: "#FFFFFF",
    enableNotifications: false, splashScreenFadeOutDuration: 300, startUrl: "/", fallbackType: "customtabs",
    enableSiteSettingsShortcut: true, isChromeOSOnly: false, isMetaQuest: false, orientation: "default",
    features: {}, alphaDependencies: { enabled: false }, shortcuts: [], fingerprints: [], additionalTrustedOrigins: [],
    retainedBundles: [], generatorApp: "kiki", appVersion: "1.0.0", appVersionCode: 1,
    ...job.twa,
    signingKey: { path: ks.path, alias: ks.alias },
  });
  await new TwaGenerator().createTwaProject(job.workDir, twa, new BufferedLog(log));

  // 3. Build the app bundle (Gradle directly, with this machine's JDK and Android SDK)
  execFileSync("./gradlew", ["bundleRelease", "--stacktrace", "--no-daemon"], {
    cwd: job.workDir, stdio: "inherit",
    env: { ...process.env, JAVA_HOME: jdkPath(), ANDROID_HOME: sdkPath, ANDROID_SDK_ROOT: sdkPath },
  });
  const built = path.join(job.workDir, "app/build/outputs/bundle/release/app-release.aab");
  if (!fs.existsSync(built)) return done({ ok: false, error: "The build didn't produce an app bundle" });

  // 4. Sign it with the business's key
  fs.mkdirSync(path.dirname(job.out), { recursive: true });
  await new JarSigner(jdk).sign({ path: ks.path, alias: ks.alias }, password, password, built, job.out);

  // 5. The key's fingerprint (the site's assetlinks.json names it)
  const info = await keytool.keyInfo(keyOptions);
  const sha256 = (info.fingerprints.get("SHA256") || "").trim();
  done({ ok: true, out: job.out, bytes: fs.statSync(job.out).size, sha256, versionCode: twa.appVersionCode, versionName: twa.appVersionName });
}

main().catch((e) => done({ ok: false, error: String(e && e.message ? e.message : e).slice(0, 2000) }));
