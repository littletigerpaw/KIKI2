"""The bot's session handling, against a simulated Claude session (no real API calls)."""

from contextlib import contextmanager
from types import SimpleNamespace as NS

import pytest

from kiki_bot import investigate
from kiki_bot.config import Config

CONFIG = Config(kiki_api_url="http://kiki", kiki_admin_key="k", github_repo="me/KIKI2", github_token="t", base_branch="main", poll_seconds=1)
STATE = {"agent_id": "agent_1", "agent_version": 3, "environment_id": "env_1"}
TASK = {"id": "11111111-aaaa", "instructions": "Look at orders"}
ERROR = {"source": "api", "kind": "KeyError", "message": "'sku'", "where": "GET /x", "count": 3, "traceback": "Traceback ..."}


def text(eid, t):
    return NS(id=eid, type="agent.message", content=[NS(type="text", text=t)])


def idle(eid, reason, ids=()):
    return NS(id=eid, type="session.status_idle", stop_reason=NS(type=reason, event_ids=list(ids)))


def report(eid, branch="bot/fix-11111111", permission="allow", outcome="fixed"):
    return NS(id=eid, type="agent.custom_tool_use", name="submit_report", evaluated_permission=permission, input={
        "outcome": outcome, "diagnosis": "Missing key", "fix_summary": "Use .get", "files_changed": ["backend/app/x.py"],
        "tests": "all pass", "confidence": "high", "branch": branch, "pr_title": "Fix KeyError", "pr_body": "Body"})


class FakeClient:
    def __init__(self, streams):
        self.streams, self.sent, self.created = list(streams), [], None
        sessions = NS(create=self._create, retrieve=lambda session_id: NS(usage=NS(list_cost=NS(amount="137"))),
                      events=NS(stream=self._stream, send=self._send, list=lambda session_id: []))
        self.beta = NS(sessions=sessions)

    def _create(self, **kw):
        self.created = kw
        return NS(id="sesn_1")

    @contextmanager
    def _stream(self, session_id):
        yield iter(self.streams.pop(0))

    def _send(self, session_id, events):
        self.sent.extend(events)


class FakeKiki:
    def __init__(self, cancel_after=None):
        self.progress_calls, self.finished, self.cancel_after = [], None, cancel_after

    def progress(self, task_id, progress=None, session_id=None):
        self.progress_calls.append(progress)
        cancelled = self.cancel_after is not None and len(self.progress_calls) > self.cancel_after
        return {"status": "cancelled" if cancelled else "working"}

    def finish(self, task_id, body):
        self.finished = body


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(investigate, "CHECK_IN_SECONDS", 0)
    monkeypatch.setattr(investigate, "open_pull_request", lambda config, branch, title, body: f"https://github.com/me/KIKI2/pull/7?{branch}")


def run(streams, kiki=None):
    client, kiki = FakeClient(streams), kiki or FakeKiki()
    investigate.Investigation(client, kiki, CONFIG, STATE).run(TASK, ERROR, 500)
    return client, kiki


def test_fix_opens_a_pull_request_and_reports():
    client, kiki = run([[text("e1", "Reading the orders code"), report("e2"), idle("e3", "requires_action", ["e2"]), idle("e4", "end_turn")]])
    c = client.created
    assert c["budget"]["max_list_cost"] == {"amount": "500", "currency": "USD"} and c["resources"][0]["checkout"] == {"type": "branch", "name": "main"}
    assert c["agent"] == {"type": "agent", "id": "agent_1", "version": 3}
    first = client.sent[0]["content"][0]["text"]
    assert "<error_report>" in first and "bot/fix-11111111" in first and "Look at orders" in first
    results = [e for e in client.sent if e["type"] == "user.custom_tool_result"]
    assert len(results) == 1 and "pull request opened" in results[0]["content"][0]["text"]  # answered once, not again on idle
    f = kiki.finished
    assert f["status"] == "done" and f["pr_url"].startswith("https://github.com") and f["cost_cents"] == 137 and f["branch"] == "bot/fix-11111111"


def test_diagnosis_without_a_branch():
    _, kiki = run([[report("e1", branch=None, outcome="diagnosed"), idle("e2", "end_turn")]])
    assert kiki.finished["status"] == "done" and kiki.finished["pr_url"] is None and kiki.finished["diagnosis"].startswith("[diagnosed]")


def test_refuses_main_branch_and_uncertain_tool_calls():
    ask = NS(id="t1", type="agent.tool_use", name="bash", evaluated_permission="ask")
    client, kiki = run([[ask, report("e1", branch="main"), idle("e2", "end_turn")]])
    assert {"type": "user.tool_confirmation", "tool_use_id": "t1", "result": "deny"} in client.sent
    bad = next(e for e in client.sent if e["type"] == "user.custom_tool_result")
    assert bad["is_error"] and kiki.finished["pr_url"] is None


def test_reminds_once_then_fails_without_a_report():
    client, kiki = run([[text("e1", "I think it's fixed"), idle("e2", "end_turn"), idle("e3", "end_turn")]])
    assert sum(1 for e in client.sent if e["type"] == "user.message") == 2  # the task + one reminder
    assert kiki.finished["status"] == "failed" and "without a report" in kiki.finished["failure"]


def test_budget_reached():
    _, kiki = run([[text("e1", "Working"), idle("e2", "budget_reached")]])
    assert kiki.finished["status"] == "failed" and "spending limit" in kiki.finished["failure"]


def test_cancel_in_kiki_interrupts_claude():
    client, kiki = run([[text("e1", "Working"), text("e2", "More"), idle("e3", "end_turn")]], FakeKiki(cancel_after=1))
    assert {"type": "user.interrupt"} in client.sent and kiki.finished is None


def test_undecided_custom_call_runs_when_idle_lists_it():
    client, kiki = run([[report("e1", permission=None), idle("e2", "requires_action", ["e1"]), idle("e3", "end_turn")]])
    assert kiki.finished["pr_url"] and sum(1 for e in client.sent if e["type"] == "user.custom_tool_result") == 1
