"""KIKI's app builder: builds the store apps businesses ask for. Runs on a machine with the build tools (Java 17,
the Android SDK, and Node with builder/ installed), next to the API's database:

    cd backend && uv run python -m app.app_builder          # keeps going, checking for new builds
    cd backend && uv run python -m app.app_builder --once   # builds what's waiting, then stops

Android: makes the business's signing key the first time (kept encrypted, see app/secrets_box.py), builds and
signs the .aab, and saves the key's fingerprint on the listing so the store's assetlinks.json names the app."""

import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import select

from app.api.app_listings import twa_fields
from app.config import get_settings
from app.db import SessionLocal, use_tenant
from app.models import AppBuild, AppListing, AppSigningKey, Business
from app.secrets_box import seal, unseal


POLL_SECONDS = 10


def claim() -> uuid.UUID | None:
    """Takes the oldest waiting build (safe with several builders running)."""
    with SessionLocal() as session:
        build = session.scalar(select(AppBuild).where(AppBuild.status == "queued").order_by(AppBuild.created_at).limit(1).with_for_update(skip_locked=True))
        if build is None:
            return None
        build.status, build.started_at = "building", datetime.now(UTC)
        session.commit()
        return build.id


def ios_job(session, build: AppBuild, business: Business, listing: AppListing | None, work: Path) -> dict:
    """The iPhone build: the business's site in the app, signed in and uploaded to its own Apple account."""
    key = session.get(AppSigningKey, (build.business_id, "ios"))
    if key is None:
        raise RuntimeError("The Apple account isn't connected")
    creds = json.loads(unseal(key.password))
    key_path = work / f"AuthKey_{creds['key_id']}.p8"
    key_path.write_bytes(unseal(key.keystore))
    twa = twa_fields(session, business, listing, build.version_code)
    site = twa["webManifestUrl"].rsplit("/manifest.webmanifest", 1)[0]
    return {"mode": "upload", "site": site, "host": twa["host"], "name": twa["launcherName"], "brand": twa["themeColor"],
            "bundleId": build.package, "teamId": (listing.ios_team_id if listing else "") or "", "version": build.version_name,
            "build": build.version_code, "iconUrl": twa["iconUrl"].replace("/app-icon/512", "/app-icon/1024"), "workDir": str(work / "project"),
            "asc": {"issuerId": creds["issuer_id"], "keyId": creds["key_id"], "keyPath": str(key_path)}}


def run(build_id: uuid.UUID) -> None:
    s = get_settings()
    builder = Path(s.app_builder_dir).resolve()
    out_root = Path(s.app_builds_dir).resolve()
    with SessionLocal() as session:
        build = session.get(AppBuild, build_id)
        assert build is not None
        use_tenant(session, business_id=build.business_id)
        business = session.get(Business, build.business_id)
        listing = session.scalar(select(AppListing).where(AppListing.business_id == build.business_id))
        key = session.get(AppSigningKey, (build.business_id, "android"))
        twa = {**twa_fields(session, business, listing, build.version_code), "packageId": build.package}  # type: ignore[arg-type]
        work = Path(tempfile.mkdtemp(prefix="kiki-build-"))
        try:
            if build.platform == "ios":
                (work / "job.json").write_text(json.dumps(ios_job(session, build, business, listing, work)))  # type: ignore[arg-type]
                proc = subprocess.run(["node", str(builder / "build-ios.mjs"), str(work / "job.json")], cwd=builder, capture_output=True, text=True, timeout=3600)
                lines = (proc.stdout + proc.stderr).splitlines()
                result = next((json.loads(x[7:]) for x in reversed(lines) if x.startswith("RESULT ")), {"ok": False, "error": "The builder stopped unexpectedly"})
                build.log_tail = "\n".join(lines[-80:])[-20000:]
                build.status, build.error = ("ready", None) if result.get("ok") else ("failed", str(result.get("error"))[:2000])
                return
            keystore = work / "signing.keystore"
            password = unseal(key.password).decode() if key else secrets.token_urlsafe(24)
            if key:
                keystore.write_bytes(unseal(key.keystore))
            relative = Path(str(build.business_id)) / f"android-v{build.version_code}-{build.id.hex[:8]}.aab"
            job = {"twa": twa, "workDir": str(work / "project"), "out": str(out_root / relative),
                   "keystore": {"path": str(keystore), "alias": key.alias if key else "android",
                                "create": None if key else {"name": business.name[:60], "country": "US"}}}  # type: ignore[union-attr]
            (work / "job.json").write_text(json.dumps(job))
            env = {**os.environ, "KIKI_KEYSTORE_PASSWORD": password, "GRADLE_USER_HOME": str(builder / ".gradle")}
            proc = subprocess.run(["node", str(builder / "build-android.mjs"), str(work / "job.json")], cwd=builder, env=env,
                                  capture_output=True, text=True, timeout=1800)
            lines = (proc.stdout + proc.stderr).splitlines()
            result = next((json.loads(x[7:]) for x in reversed(lines) if x.startswith("RESULT ")), {"ok": False, "error": "The builder stopped unexpectedly"})
            build.log_tail = "\n".join(lines[-80:])[-20000:]
            if not result.get("ok"):
                build.status, build.error = "failed", str(result.get("error"))[:2000]
            else:
                if key is None:  # keep the new signing key (encrypted) for every future update
                    key = AppSigningKey(business_id=build.business_id, platform="android", keystore=seal(keystore.read_bytes()),
                                        password=seal(password.encode()), alias="android")
                    session.add(key)
                key.sha256 = result.get("sha256") or key.sha256
                build.status, build.file, build.size_bytes = "ready", str(relative), int(result.get("bytes") or 0)
                if listing is not None and key.sha256:  # the store's assetlinks.json now names the app
                    listing.android_sha256, listing.android_package = key.sha256, build.package
        except Exception as e:  # noqa: BLE001 (record any failure on the build)
            build.status, build.error = "failed", f"{type(e).__name__}: {e}"[:2000]
        finally:
            shutil.rmtree(work, ignore_errors=True)  # the key file never stays on disk unencrypted
            build.finished_at = datetime.now(UTC)
            session.commit()
        print(f"{build.status}: {business.name} {build.platform} v{build.version_code}" + (f" ({build.error})" if build.error else ""), flush=True)  # type: ignore[union-attr]


def main() -> None:
    once = "--once" in sys.argv
    print("KIKI app builder: waiting for builds", flush=True)
    while True:
        build_id = claim()
        if build_id:
            run(build_id)
            continue
        if once:
            return
        time.sleep(POLL_SECONDS)


if __name__ == "__main__":
    main()
