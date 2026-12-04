"""Text messages (reminders). Twilio in production; locally they're saved to the outbox like emails.

US texting rules: only text customers who opted in (`sms_ok`), say who it's from, and let them
stop ("Reply STOP to opt out"; a Twilio Messaging Service then blocks further texts to them).
"""

import base64
import json
import logging
import re
import urllib.parse
import urllib.request
import uuid
from datetime import UTC, datetime
from pathlib import Path

from app.config import get_settings

log = logging.getLogger(__name__)


def normalize(phone: str | None) -> str | None:
    """A US number or one with a country code, as +15125550100; None if it can't be a mobile number."""
    if not phone:
        return None
    digits = re.sub(r"\D", "", phone)
    if phone.strip().startswith("+"):
        return f"+{digits}" if 8 <= len(digits) <= 15 else None
    if len(digits) == 10:
        return f"+1{digits}"
    if len(digits) == 11 and digits.startswith("1"):
        return f"+{digits}"
    return None


def send(to: str, body: str, business: str) -> None:
    """Sends a text. Never raises: a texting problem must not break anything else."""
    s = get_settings()
    try:
        if s.sms_mode == "twilio":
            data = urllib.parse.urlencode({"To": to, "Body": body, "MessagingServiceSid": s.twilio_messaging_service_sid}).encode()
            req = urllib.request.Request(f"https://api.twilio.com/2010-04-01/Accounts/{s.twilio_account_sid}/Messages.json", data=data, method="POST")
            req.add_header("Authorization", "Basic " + base64.b64encode(f"{s.twilio_account_sid}:{s.twilio_auth_token}".encode()).decode())
            urllib.request.urlopen(req, timeout=15).read()
        else:
            folder = Path(s.outbox_dir).resolve()
            folder.mkdir(parents=True, exist_ok=True)
            now = datetime.now(UTC)
            record = {"id": uuid.uuid4().hex, "sent_at": now.isoformat(), "to": [to], "subject": "", "html": "", "text": body, "kind": "sms", "business": business}
            (folder / f"{now.strftime('%Y%m%d%H%M%S%f')}-{record['id'][:8]}.json").write_text(json.dumps(record))
    except Exception:
        log.exception("Could not send a text to %s", to)
