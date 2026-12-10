# KIKI maintenance bot

Looks into errors from the KIKI admin and, when it safely can, fixes them as a **pull request for you to
review**. It never changes the live site, never merges, and never pushes to `main`.

## How it works

1. You click **Ask the bot to fix this** on an error in KIKI admin → Errors. If you turn on
   automatic mode in the **Bot** tab, it also picks up new server errors by itself.
2. `kiki-bot watch` (running on your computer or a server) picks up the task from KIKI.
3. It starts a Claude session (Claude Opus 5.5, through Anthropic's Managed Agents). That session runs in
   a sandbox Anthropic hosts, with a fresh copy of this repo. Claude finds the cause, writes the fix and a
   test, runs the tests, and pushes a `bot/fix-…` branch.
4. The bot opens the pull request on GitHub and reports back. The Bot tab shows the diagnosis, the fix,
   the test results, what it cost, and a link to review the pull request.
5. You review and merge it. Once it's live, mark the error resolved.

Each investigation has a spending limit (default $5, set in the Bot tab). Claude usage is billed to your
Anthropic account. Managed Agents is in beta, and it also bills the sandbox's running time ($0.08/hour).
Anthropic keeps each session's history (open it from the task's "See what Claude did" link) until it's
deleted.

## Setup (once)

1. **Bot key:** in KIKI admin → Bot keys & activity, make a key called e.g. "Fixer bot" with
   **Read and write** access. Copy it.
2. **GitHub token:** on GitHub, go to Settings → Developer settings → Fine-grained tokens and create a
   token for **only the KIKI2 repository** with **Contents: Read and write** and **Pull requests: Read and write**.
3. **Anthropic API key:** from https://platform.claude.com → Settings → API keys.
4. Copy `.env.example` to `.env` in this folder and paste the three values in. The `.env` file is
   git-ignored. Don't paste these keys into chat or commit them.
5. Then run:

```bash
cd bot
uv sync
uv run kiki-bot setup   # creates the Claude agent and its sandbox (run again after changing kiki_bot/agent.py)
uv run kiki-bot check   # confirms KIKI, GitHub and Claude all work
```

## Running it

```bash
uv run kiki-bot watch   # keeps checking for work every minute (leave it running)
uv run kiki-bot once    # or: take just one task and stop
```

In production, run `kiki-bot watch` as a small always-on service next to the API (with `KIKI_API_URL`
pointing at the real API). Pause it any time with the **On** switch in the Bot tab.

## What it's allowed to do

The rules are in the system prompt in `kiki_bot/agent.py`. In short, it:

- works only on its own `bot/fix-…` branch (the bot refuses any other branch)
- never touches secrets
- doesn't edit existing migrations
- keeps changes to what the error needs

It explains instead of pushing a fix when the fix would touch payments, sign-in or permissions,
row-level security, or stored data. The sandbox can only reach package registries (apt, PyPI, npm) and
the repo, through Anthropic's git proxy. The GitHub token never enters the sandbox. Tool calls the server
isn't sure about are refused, because nobody is watching live.

## Tests

```bash
uv run pytest   # the session handling, against a simulated Claude session (no real API calls)
```
