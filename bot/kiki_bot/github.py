"""Opening the pull request for the branch the agent pushed (GitHub's REST API, with the bot's token)."""

import httpx

from kiki_bot.config import Config


def open_pull_request(config: Config, branch: str, title: str, body: str) -> str:
    """Returns the pull request's web address. Never merges anything."""
    headers = {"Authorization": f"Bearer {config.github_token}", "Accept": "application/vnd.github+json",
               "X-GitHub-Api-Version": "2022-11-28"}
    with httpx.Client(base_url="https://api.github.com", headers=headers, timeout=30) as gh:
        res = gh.post(f"/repos/{config.github_repo}/pulls",
                      json={"title": title[:250], "head": branch, "base": config.base_branch, "body": body, "draft": False})
        if res.status_code == 422 and "already exists" in res.text:  # a pull request for this branch is already open
            owner = config.github_repo.split("/")[0]
            found = gh.get(f"/repos/{config.github_repo}/pulls", params={"head": f"{owner}:{branch}", "state": "open"}).json()
            if found:
                return found[0]["html_url"]
        if res.status_code >= 400:
            raise RuntimeError(f"GitHub wouldn't open the pull request: {res.status_code} {res.text[:300]}")
        return res.json()["html_url"]
