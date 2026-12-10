"""kiki-bot: KIKI's maintenance bot.

  uv run kiki-bot setup   # once (and after changing agent.py): makes/updates the Claude agent and sandbox
  uv run kiki-bot check   # checks the keys work
  uv run kiki-bot once    # takes one task from KIKI admin, if there is one
  uv run kiki-bot watch   # keeps taking tasks (leave it running)
"""

import sys
import time

import anthropic
import httpx

from kiki_bot import agent
from kiki_bot.config import load, read_state
from kiki_bot.investigate import Investigation
from kiki_bot.kiki import Kiki


def _work_once(client: anthropic.Anthropic, kiki: Kiki, config, state: dict) -> bool:  # noqa: ANN001
    """Returns True if it did a task."""
    claim = kiki.claim()
    task, error = claim["task"], claim["error"]
    if task is None:
        return False
    if error is None:
        kiki.finish(task["id"], {"status": "failed", "failure": "This task has no error attached"})
        return True
    print(f"Task {task['id'][:8]}: {error['kind']}: {error['message'][:100]} ({error['where']})")
    try:
        Investigation(client, kiki, config, state).run(task, error, claim["settings"]["budget_cents"])
    except Exception as exc:  # noqa: BLE001 - report any failure to KIKI instead of leaving the task hanging
        print(f"  failed: {exc}")
        try:
            kiki.finish(task["id"], {"status": "failed", "failure": f"{exc.__class__.__name__}: {exc}"[:3900]})
        except RuntimeError:
            pass
    return True


def main() -> None:
    command = sys.argv[1] if len(sys.argv) > 1 else "help"
    if command not in ("setup", "check", "once", "watch"):
        print(__doc__)
        return
    config = load()
    client = anthropic.Anthropic()
    if command == "setup":
        agent.setup(client)
        return
    state = read_state()
    if not state.get("agent_id"):
        raise SystemExit("Run `uv run kiki-bot setup` first.")
    kiki = Kiki(config)
    if command == "check":
        print(f"KIKI: signed in as {kiki.whoami()['who']}")
        gh = httpx.get(f"https://api.github.com/repos/{config.github_repo}", timeout=20,
                       headers={"Authorization": f"Bearer {config.github_token}", "Accept": "application/vnd.github+json"})
        print(f"GitHub: {config.github_repo} " + ("reachable" if gh.status_code == 200 else f"NOT reachable ({gh.status_code})"))
        a = client.beta.agents.retrieve(state["agent_id"])
        print(f"Claude: agent {a.id} version {a.version}, environment {state['environment_id']}")
        return
    if command == "once":
        if not _work_once(client, kiki, config, state):
            print("Nothing to do.")
        return
    print(f"Watching for tasks every {config.poll_seconds}s (Ctrl+C to stop)")
    while True:
        try:
            if _work_once(client, kiki, config, state):
                continue  # look for the next one straight away
        except (RuntimeError, httpx.HTTPError) as exc:
            print(f"Couldn't reach KIKI: {exc}")
        time.sleep(config.poll_seconds)


if __name__ == "__main__":
    main()
