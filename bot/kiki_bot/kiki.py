"""Talking to the KIKI admin API with the bot's key."""

from typing import Any

import httpx

from kiki_bot.config import Config


class Kiki:
    def __init__(self, config: Config) -> None:
        self.http = httpx.Client(base_url=config.kiki_api_url, timeout=30,
                                 headers={"Authorization": f"Bearer {config.kiki_admin_key}"})

    def _call(self, method: str, path: str, body: dict | None = None) -> Any:  # noqa: ANN401
        res = self.http.request(method, f"/admin{path}", json=body)
        if res.status_code >= 400:
            raise RuntimeError(f"KIKI {method} {path}: {res.status_code} {res.text[:300]}")
        return res.json() if res.content else None

    def whoami(self) -> dict:
        return self._call("GET", "/whoami")

    def claim(self) -> dict:
        """{task, error, settings}; task is None when there's nothing to do."""
        return self._call("POST", "/bot/claim")

    def progress(self, task_id: str, progress: str | None = None, session_id: str | None = None) -> dict:
        """Returns the task: if its status is "cancelled", stop."""
        return self._call("POST", f"/bot/tasks/{task_id}/progress", {"progress": (progress or "")[:300] or None, "session_id": session_id})

    def finish(self, task_id: str, report: dict) -> dict:
        return self._call("POST", f"/bot/tasks/{task_id}/finish", report)
