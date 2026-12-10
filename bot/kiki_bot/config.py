"""The bot's settings, read from bot/.env (git-ignored) or the environment. Secrets live only there."""

import json
import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

BOT_DIR = Path(__file__).resolve().parent.parent
STATE_FILE = BOT_DIR / ".bot-state.json"  # the Claude agent and environment ids made by `kiki-bot setup`

load_dotenv(BOT_DIR / ".env")


@dataclass(frozen=True)
class Config:
    kiki_api_url: str  # e.g. http://localhost:8000 or https://api.yourkikidomain
    kiki_admin_key: str  # a "Read and write" bot key from KIKI admin -> Bot keys
    github_repo: str  # owner/name, e.g. littletigerpaw/KIKI2
    github_token: str  # fine-grained token for that repo: Contents + Pull requests: read and write
    base_branch: str  # the branch fixes start from and pull requests go into
    poll_seconds: int  # how often `kiki-bot watch` asks for work


def load() -> Config:
    missing = [k for k in ("KIKI_ADMIN_KEY", "GITHUB_REPO", "GITHUB_TOKEN") if not os.environ.get(k)]
    if missing:
        raise SystemExit(f"Missing in bot/.env: {', '.join(missing)} (see bot/.env.example)")
    if not (os.environ.get("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_AUTH_TOKEN") or os.environ.get("ANTHROPIC_PROFILE")):
        print("Note: no ANTHROPIC_API_KEY set; using your `ant auth login` profile if there is one.")
    return Config(
        kiki_api_url=os.environ.get("KIKI_API_URL", "http://localhost:8000").rstrip("/"),
        kiki_admin_key=os.environ["KIKI_ADMIN_KEY"],
        github_repo=os.environ["GITHUB_REPO"],
        github_token=os.environ["GITHUB_TOKEN"],
        base_branch=os.environ.get("BASE_BRANCH", "main"),
        poll_seconds=int(os.environ.get("POLL_SECONDS", "60")),
    )


def read_state() -> dict:
    return json.loads(STATE_FILE.read_text()) if STATE_FILE.exists() else {}


def write_state(state: dict) -> None:
    STATE_FILE.write_text(json.dumps(state, indent=2) + "\n")
