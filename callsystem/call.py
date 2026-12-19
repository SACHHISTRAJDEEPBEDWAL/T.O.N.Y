#!/usr/bin/env python3
"""
T.O.N.Y call system: rings your phone through Twilio and reads out a message.

Standard library only, so it runs on any GitHub Actions runner with no installs.

Environment (set these as GitHub Actions secrets / variables):
  TWILIO_ACCOUNT_SID   required
  TWILIO_AUTH_TOKEN    required
  MY_PHONE_NUMBER      required, E.164 format, e.g. +919876543210
  TWILIO_FROM_NUMBER   your Twilio number. Leave unset on a trial account:
                       trial calls can only play Twilio's sample message.
  CALL_VOICE           optional, default Google.en-IN-Standard-F (Indian English, male)
  CALL_LANGUAGE        optional, default en-IN
  CALL_ATTEMPTS        optional, default 2 (redials once if you don't pick up)

Usage:
  python3 call.py "Your build failed"     # call with this message
  python3 call.py --from-event            # inside GitHub Actions: read the trigger
  python3 call.py --dry-run "text"        # print the TwiML, don't call

The repo is public, so this script never prints the message or your number.
"""

import base64
import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from xml.sax.saxutils import escape

TWILIO_API = "https://api.twilio.com/2010-04-01"
TRIAL_TEMPLATE_URL = "https://webhooks.twilio.com/v1/Voice/Template/voice_text_to_speech"
DEFAULT_MESSAGE = "Hey, this is TONY. Something needs your attention. Check GitHub."
MAX_MESSAGE_CHARS = 700
FINAL_STATUSES = {"completed", "busy", "no-answer", "failed", "canceled"}
RETRY_STATUSES = {"busy", "no-answer", "failed", "canceled"}


class CallError(Exception):
    pass


def _redact(text: str) -> str:
    """Strip anything that looks like a phone number or the account SID from output."""
    text = re.sub(r"\+?\d[\d\s\-]{7,}\d", "***", text)
    sid = os.environ.get("TWILIO_ACCOUNT_SID", "")
    if sid:
        text = text.replace(sid, "AC***")
    return text


def log(msg: str) -> None:
    print(f"[tony-call] {_redact(msg)}", flush=True)


def build_twiml(message: str) -> str:
    voice = os.environ.get("CALL_VOICE") or "Google.en-IN-Standard-F"
    lang = os.environ.get("CALL_LANGUAGE") or "en-IN"
    msg = " ".join(message.split())[:MAX_MESSAGE_CHARS] or DEFAULT_MESSAGE
    say = f'<Say voice="{escape(voice)}" language="{escape(lang)}">'
    return (
        "<Response>"
        f'<Pause length="1"/>'
        f"{say}{escape(msg)}</Say>"
        f'<Pause length="2"/>'
        f"{say}Repeating. {escape(msg)}</Say>"
        f'<Pause length="1"/>'
        f"{say}That's all. Goodbye.</Say>"
        "</Response>"
    )


def _twilio(method: str, path: str, data: dict | None = None) -> dict:
    sid = os.environ["TWILIO_ACCOUNT_SID"]
    token = os.environ["TWILIO_AUTH_TOKEN"]
    url = f"{TWILIO_API}/Accounts/{sid}/{path}"
    body = urllib.parse.urlencode(data).encode() if data is not None else None
    req = urllib.request.Request(url, data=body, method=method)
    auth = base64.b64encode(f"{sid}:{token}".encode()).decode()
    req.add_header("Authorization", f"Basic {auth}")
    if body is not None:
        req.add_header("Content-Type", "application/x-www-form-urlencoded")
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.loads(resp.read().decode() or "{}")
    except urllib.error.HTTPError as e:
        try:
            info = json.loads(e.read().decode())
            detail = f"Twilio error {info.get('code')}: {info.get('message')} ({info.get('more_info', '')})"
        except Exception:
            detail = f"Twilio HTTP {e.code}"
        raise CallError(detail) from None
    except urllib.error.URLError as e:
        raise CallError(f"Could not reach Twilio: {e.reason}") from None


def _start_call(message: str) -> str:
    to = os.environ["MY_PHONE_NUMBER"].strip()
    from_number = os.environ.get("TWILIO_FROM_NUMBER", "").strip()
    if from_number:
        data = {"To": to, "From": from_number, "Twiml": build_twiml(message)}
    else:
        # Trial accounts may only use Twilio's template instructions.
        log("No TWILIO_FROM_NUMBER set, using trial mode (Twilio's sample message).")
        data = {"To": to, "Url": TRIAL_TEMPLATE_URL}
    result = _twilio("POST", "Calls.json", data)
    return result["sid"]


def _wait_for_result(call_sid: str, max_wait: int = 100) -> str:
    status = "queued"
    deadline = time.time() + max_wait
    while time.time() < deadline:
        time.sleep(5)
        status = _twilio("GET", f"Calls/{call_sid}.json").get("status", status)
        if status in FINAL_STATUSES or status == "in-progress":
            return status
    return status


def place_call(message: str) -> str:
    """Ring the phone. Redials if unanswered. Returns the final status."""
    missing = [k for k in ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "MY_PHONE_NUMBER") if not os.environ.get(k)]
    if missing:
        raise CallError("Missing secrets: " + ", ".join(missing) + ". See callsystem/README.md.")

    attempts = max(1, int(os.environ.get("CALL_ATTEMPTS") or "2"))
    status = "unknown"
    for attempt in range(1, attempts + 1):
        call_sid = _start_call(message)
        log(f"Attempt {attempt}: call started.")
        status = _wait_for_result(call_sid)
        log(f"Attempt {attempt}: status = {status}.")
        if status not in RETRY_STATUSES:
            return status
        if attempt < attempts:
            time.sleep(20)
    return status


def message_from_event() -> str:
    """Work out what to say from the GitHub event that started the workflow."""
    event_name = os.environ.get("GITHUB_EVENT_NAME", "")
    event = {}
    path = os.environ.get("GITHUB_EVENT_PATH")
    if path and os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            event = json.load(f)

    if event_name == "workflow_dispatch":
        return (event.get("inputs") or {}).get("message") or DEFAULT_MESSAGE
    if event_name == "repository_dispatch":
        return (event.get("client_payload") or {}).get("message") or DEFAULT_MESSAGE
    if event_name == "push":
        alert = os.path.join(os.environ.get("GITHUB_WORKSPACE", "."), "alerts", "latest.txt")
        if os.path.exists(alert):
            with open(alert, encoding="utf-8") as f:
                return f.read().strip() or DEFAULT_MESSAGE
    return DEFAULT_MESSAGE


def main(argv: list[str]) -> int:
    dry = "--dry-run" in argv or os.environ.get("DRY_RUN") == "1"
    args = [a for a in argv if a not in ("--dry-run",)]
    if args and args[0] == "--from-event":
        message = message_from_event()
    else:
        message = " ".join(args) or DEFAULT_MESSAGE

    if dry:
        print(build_twiml(message))
        return 0
    try:
        status = place_call(message)
    except CallError as e:
        log(str(e))
        print(f"::error::{_redact(str(e))}")
        return 1
    if status in RETRY_STATUSES:
        print("::warning::Called but you didn't pick up.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
