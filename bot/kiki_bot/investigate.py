"""One investigation: a Claude session with a fresh copy of the repo works on one KIKI error, and the
bot relays its progress and report back to the KIKI admin."""

import json
import time
from dataclasses import dataclass, field

import anthropic

from kiki_bot.agent import REPO_DIR
from kiki_bot.config import Config
from kiki_bot.github import open_pull_request
from kiki_bot.kiki import Kiki

CHECK_IN_SECONDS = 20  # how often progress is sent to KIKI (and a cancel is noticed)
MAX_RECONNECTS = 5


@dataclass
class Run:
    task_id: str
    session_id: str
    seen: set[str] = field(default_factory=set)  # event ids already handled
    answered: set[str] = field(default_factory=set)  # tool calls already answered
    waiting: dict[str, object] = field(default_factory=dict)  # custom tool calls with no decision yet
    report: dict | None = None
    pr_url: str | None = None
    cost_cents: int | None = None
    ended: str | None = None  # why the session stopped
    cancelled: bool = False
    nudged: bool = False  # reminded once to send its report
    nudged_at: str | None = None  # the idle event that prompted the reminder
    last_check_in: float = 0.0
    last_step: str = "Starting"


def _brief(task: dict, error: dict, branch: str) -> str:
    """The task for the agent. The error's own text goes inside a clearly marked data block."""
    facts = {k: error.get(k) for k in ("source", "kind", "message", "where", "count", "first_seen", "last_seen", "business_name", "user_agent")}
    parts = [
        "Look into this error from KIKI's error log and fix it if you safely can.",
        f"Work on branch `{branch}` (create it from the current checkout in {REPO_DIR}).",
        "",
        "<error_report>",
        json.dumps(facts, indent=2, default=str),
        "Traceback / stack:",
        (error.get("traceback") or "(none)")[-15000:],
        "</error_report>",
    ]
    if task.get("instructions"):
        parts += ["", "Notes from the KIKI admin who asked:", task["instructions"]]
    return "\n".join(parts)


def _cents(usage) -> int | None:  # noqa: ANN001
    cost = getattr(usage, "list_cost", None)
    try:
        return int(cost.amount) if cost is not None else None
    except (TypeError, ValueError):
        return None


class Investigation:
    def __init__(self, client: anthropic.Anthropic, kiki: Kiki, config: Config, state: dict) -> None:
        self.client, self.kiki, self.config, self.state = client, kiki, config, state

    def run(self, task: dict, error: dict, budget_cents: int) -> None:
        branch = f"bot/fix-{task['id'][:8]}"
        session = self.client.beta.sessions.create(
            agent={"type": "agent", "id": self.state["agent_id"], "version": self.state["agent_version"]},
            environment_id=self.state["environment_id"],
            title=f"KIKI {error['kind']}: {error['message'][:80]}",
            metadata={"kiki_task": task["id"]},
            budget={"type": "limit", "max_list_cost": {"amount": str(budget_cents), "currency": "USD"}},
            resources=[{
                "type": "github_repository",
                "url": f"https://github.com/{self.config.github_repo}",
                "authorization_token": self.config.github_token,
                "mount_path": REPO_DIR,
                "checkout": {"type": "branch", "name": self.config.base_branch},
            }],
        )
        run = Run(task_id=task["id"], session_id=session.id)
        self.kiki.progress(run.task_id, "Claude is starting up with a copy of the code", session.id)
        print(f"  session {session.id}")
        self._follow(run, first_message=_brief(task, error, branch))
        self._finish(run)

    # ---------- following the session ----------

    def _follow(self, run: Run, first_message: str) -> None:
        sent = False
        for attempt in range(MAX_RECONNECTS + 1):
            try:
                with self.client.beta.sessions.events.stream(session_id=run.session_id) as stream:
                    if not sent:  # stream first, then send, so no early event is missed
                        self.client.beta.sessions.events.send(session_id=run.session_id, events=[
                            {"type": "user.message", "content": [{"type": "text", "text": first_message}]}])
                        sent = True
                    else:  # reconnected: catch up on what happened while the stream was down
                        for event in self.client.beta.sessions.events.list(session_id=run.session_id):
                            if self._handle(run, event):
                                return
                    for event in stream:
                        if self._handle(run, event):
                            return
                return  # the stream closed by itself: the session is over
            except (anthropic.APIConnectionError, anthropic.APITimeoutError) as exc:
                print(f"  stream dropped ({exc.__class__.__name__}); reconnecting ({attempt + 1}/{MAX_RECONNECTS})")
                time.sleep(min(2 ** attempt, 30))
        run.ended = "Lost the connection to the Claude session"

    def _handle(self, run: Run, event) -> bool:  # noqa: ANN001, C901 - returns True when the session is done
        etype = event.type
        terminal = etype == "session.status_terminated" or (
            etype == "session.status_idle" and event.stop_reason.type != "requires_action")
        if event.id in run.seen:
            return (terminal and not run.nudged_at == event.id) or run.cancelled
        run.seen.add(event.id)

        if etype == "agent.message":
            text = " ".join(b.text for b in event.content if getattr(b, "type", "") == "text").strip()
            if text:
                print(f"  claude: {text[:200]}")
                run.last_step = text.splitlines()[0][:280]
        elif etype == "agent.tool_use":
            run.last_step = f"Using {event.name}"
            if event.evaluated_permission == "ask":
                # Nobody is watching live, so calls the server wasn't sure about are refused (the agent sees why).
                self._send(run, {"type": "user.tool_confirmation", "tool_use_id": event.id, "result": "deny"})
                run.answered.add(event.id)
                print(f"  refused an uncertain {event.name} call")
        elif etype == "agent.custom_tool_use":
            decision = event.evaluated_permission
            if decision == "allow":
                self._custom_tool(run, event)
            elif decision == "ask":
                self._send(run, {"type": "user.tool_confirmation", "tool_use_id": event.id, "result": "allow"})
                self._custom_tool(run, event)
            elif decision is None:
                run.waiting[event.id] = event  # run it once an idle event lists it
        elif etype == "session.usage":
            run.cost_cents = _cents(event.usage) or run.cost_cents
        elif etype == "session.error":
            print(f"  session error: {getattr(event, 'error', event)}")
        elif etype == "session.status_idle":
            reason = event.stop_reason.type
            if reason == "requires_action":
                for eid in event.stop_reason.event_ids:
                    if eid in run.waiting and eid not in run.answered:
                        self._custom_tool(run, run.waiting.pop(eid))
            elif reason == "end_turn" and run.report is None and not run.nudged and not run.cancelled:
                # Finished talking without reporting: ask once for the report instead of losing the work.
                run.nudged, run.nudged_at, terminal = True, event.id, False
                self._send(run, {"type": "user.message", "content": [{"type": "text", "text":
                    "Please finish by calling submit_report with what you found (use branch null if you didn't push a fix)."}]})
            else:
                run.ended = {"end_turn": None, "budget_reached": "Reached its spending limit before finishing",
                             "retries_exhausted": "Claude stopped after repeated errors",
                             "refusal": "Claude declined to continue"}.get(reason, f"Stopped ({reason})")
        elif etype == "session.status_terminated":
            run.ended = run.ended or ("Session ended" if run.report is None else None)

        self._check_in(run)
        return terminal or run.cancelled

    def _send(self, run: Run, event: dict) -> None:
        self.client.beta.sessions.events.send(session_id=run.session_id, events=[event])

    def _check_in(self, run: Run, force: bool = False) -> None:
        if not force and time.monotonic() - run.last_check_in < CHECK_IN_SECONDS:
            return
        run.last_check_in = time.monotonic()
        try:
            task = self.kiki.progress(run.task_id, run.last_step)
        except RuntimeError as exc:
            print(f"  couldn't reach KIKI: {exc}")
            return
        if task["status"] == "cancelled" and not run.cancelled:
            run.cancelled = True
            print("  cancelled in KIKI admin; stopping Claude")
            self._send(run, {"type": "user.interrupt"})

    # ---------- the report ----------

    def _custom_tool(self, run: Run, event) -> None:  # noqa: ANN001
        if event.id in run.answered:
            return
        run.answered.add(event.id)
        if event.name != "submit_report":
            self._result(run, event.id, f"There's no tool called {event.name}.", error=True)
            return
        report = dict(event.input)
        run.report = report
        run.last_step = "Writing up the findings"
        branch = report.get("branch")
        if not branch:
            self._result(run, event.id, "Report received. Thanks. No pull request was opened (no branch).")
            return
        if branch in ("main", self.config.base_branch) or not str(branch).startswith("bot/"):
            run.report["branch"] = None
            self._result(run, event.id, f"The branch must be the bot/ branch you were given, not {branch}. Push your fix there and call submit_report again.", error=True)
            return
        body = (report.get("pr_body") or report.get("fix_summary") or "") + (
            f"\n\n---\nOpened by the KIKI maintenance bot for KIKI admin task `{run.task_id}`. "
            f"Confidence: {report.get('confidence', '?')}. Please review before merging.")
        try:
            run.pr_url = open_pull_request(self.config, branch, report.get("pr_title") or "Fix from the KIKI bot", body)
        except RuntimeError as exc:
            self._result(run, event.id, f"Couldn't open the pull request: {exc}. Check that `{branch}` was pushed, then call submit_report again.", error=True)
            return
        print(f"  pull request: {run.pr_url}")
        self._result(run, event.id, f"Report received and pull request opened: {run.pr_url}. You're done.")

    def _result(self, run: Run, tool_use_id: str, text: str, error: bool = False) -> None:
        self._send(run, {"type": "user.custom_tool_result", "custom_tool_use_id": tool_use_id,
                         "content": [{"type": "text", "text": text}], "is_error": error})

    def _finish(self, run: Run) -> None:
        try:
            final = self.client.beta.sessions.retrieve(session_id=run.session_id)
            run.cost_cents = _cents(final.usage) or run.cost_cents
        except anthropic.APIError:
            pass
        if run.cancelled:
            print("  stopped (cancelled)")
            return  # KIKI already marked it cancelled
        r = run.report or {}
        outcome = r.get("outcome")
        report = {
            "status": "done" if run.report else "failed",
            "diagnosis": r.get("diagnosis"), "fix_summary": r.get("fix_summary"), "files_changed": r.get("files_changed") or [],
            "tests": r.get("tests"), "confidence": r.get("confidence"),
            "branch": r.get("branch") if run.pr_url else None, "pr_url": run.pr_url, "cost_cents": run.cost_cents,
            "failure": None if run.report else (run.ended or "Claude finished without a report"),
        }
        if outcome and outcome != "fixed" and report["diagnosis"]:
            report["diagnosis"] = f"[{outcome.replace('_', ' ')}] {report['diagnosis']}"
        self.kiki.finish(run.task_id, report)
        cost = f"${run.cost_cents / 100:.2f}" if run.cost_cents is not None else "unknown cost"
        print(f"  finished: {report['status']}{' with a pull request' if run.pr_url else ''} ({cost})")
