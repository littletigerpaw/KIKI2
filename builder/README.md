# KIKI app builder

Builds businesses' store apps when they press "Build my Android app" (dashboard → Online store → Your app).
Businesses publish under their own Google Play accounts: KIKI builds the finished file, they upload it.

## Run it (on a machine with Java 17, the Android SDK and Node)

```bash
cd builder && npm install            # once
cd ../backend && uv run python -m app.app_builder          # keeps going, checking every 10 seconds
cd ../backend && uv run python -m app.app_builder --once   # builds what's waiting, then stops
```

The first build downloads Gradle and the Android libraries into `builder/.gradle` (a few minutes); later builds
are much faster. It finds Java 17 with `/usr/libexec/java_home` (or `KIKI_JDK`) and the SDK in
`~/Library/Android/sdk` (or `ANDROID_HOME`). Finished files go to `backend/builds/` (private, git-ignored).

## Signing keys: back them up

Each business's Android signing key is made on its first build and kept in the database, encrypted with
`APP_SECRETS_KEY` from `backend/.env`. **Google only accepts updates signed with the same key**, so:

- keep a safe copy of `APP_SECRETS_KEY` somewhere other than this computer (a password manager);
- in production, set the same `APP_SECRETS_KEY` on the API and the builder.

## By hand (if ever needed)

`node build-android.mjs job.json` builds one app from a job file (see the comment at the top of the script).
KIKI admin → App listings → "Show Android build settings" gives the app's settings.
