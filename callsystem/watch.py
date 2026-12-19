#!/usr/bin/env python3
"""
T.O.N.Y watcher. Runs every few minutes in GitHub Actions and calls you when:
  * a GitHub Actions run fails in any of your repos
  * a deployment fails (Vercel and others report these to GitHub)
  * an issue or PR gets the "urgent" label
  * an urgent email lands in Gmail (optional, needs an app password)

It looks at everything that happened since the last successful watcher run,
so nothing is missed when GitHub's scheduler runs late, and nothing is
reported twice.

Standard library only. The repo is public, so nothing about the events
(repo names, issue titles, email senders) is printed to the logs. Only counts.

Environment:
  GITHUB_TOKEN        provided by Actions; reads your public repos
  WATCH_TOKEN         optional fine-grained PAT, also covers private repos
  WATCH_OWNER         optional, defaults to the owner of this repo
  URGENT_LABEL        optional, default "urgent"
  GMAIL_ADDRESS       optional, enables the Gmail check
  GMAIL_APP_PASSWORD  optional, Google app password (needs 2-Step Verification)
  GMAIL_VIP           optional, comma list of senders/domains that always count
                      as urgent, e.g. "christuniversity.in,hr@company.com"
  ANTHROPIC_API_KEY   optional, lets Claude decide which emails are urgent
  GROQ_API_KEY        optional, same thing with Groq if there's no Claude key
  + everything call.py needs (Twilio secrets)

Local test without calling anyone:  DRY_RUN=1 python3 watch.py
"""

import email
import email.header
import email.utils
import imaplib
import json
import os
import re
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import call  # noqa: E402

API = "https://api.github.com"
FAILED_CONCLUSIONS = {"failure", "timed_out", "startup_failure"}
FAILED_DEPLOY_STATES = {"failure", "error"}
SELF_WORKFLOWS = {"T.O.N.Y Call", "T.O.N.Y Watch"}
DEFAULT_WINDOW = timedelta(minutes=15)
MAX_WINDOW = timedelta(hours=6)
MAX_SPOKEN_ITEMS = 4
URGENT_WORDS = [
    "urgent", "asap", "immediately", "emergency", "interview", "offer letter",
    "shortlisted", "selected", "deadline", "last date", "final reminder",
    "action required", "today only", "reschedul", "cancelled", "canceled",
]

warnings: list[str] = []


def log(msg: str) -> None:
    print(f"[tony-watch] {msg}", flush=True)


def warn(msg: str) -> None:
    warnings.append(msg)
    print(f"::warning::{msg}", flush=True)


def parse_time(value: str | None) -> datetime | None:
    if not value:
        return None
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


# ---------------------------------------------------------------- GitHub API

def gh(path: str, token: str | None = None):
    token = token or os.environ.get("WATCH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    url = path if path.startswith("http") else f"{API}{path}"
    req = urllib.request.Request(url)
    req.add_header("Accept", "application/vnd.github+json")
    req.add_header("X-GitHub-Api-Version", "2022-11-28")
    req.add_header("User-Agent", "tony-watch")
    if token:
        req.add_header("Authorization", f"Bearer {token}")
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode())


def time_window() -> tuple[datetime, datetime]:
    """[start of last successful watcher run, start of this run)."""
    now = datetime.now(timezone.utc)
    repo = os.environ.get("GITHUB_REPOSITORY")
    run_id = os.environ.get("GITHUB_RUN_ID")
    if not (repo and run_id):
        return now - DEFAULT_WINDOW, now
    own_token = os.environ.get("GITHUB_TOKEN")
    try:
        this_run = gh(f"/repos/{repo}/actions/runs/{run_id}", own_token)
        until = parse_time(this_run.get("run_started_at")) or now
        wf_id = this_run["workflow_id"]
        prev = gh(f"/repos/{repo}/actions/workflows/{wf_id}/runs?status=success&per_page=5", own_token)
        starts = [
            parse_time(r.get("run_started_at"))
            for r in prev.get("workflow_runs", [])
            if str(r.get("id")) != str(run_id)
        ]
        starts = [s for s in starts if s and s < until]
        since = max(starts) if starts else until - DEFAULT_WINDOW
    except Exception as e:  # never let window math stop the alerts
        warn(f"Couldn't read previous runs ({type(e).__name__}); using a {DEFAULT_WINDOW} window.")
        until, since = now, now - DEFAULT_WINDOW
    return max(since, until - MAX_WINDOW), until


def list_repos(owner: str) -> list[dict]:
    if os.environ.get("WATCH_TOKEN"):
        repos = gh("/user/repos?affiliation=owner&per_page=100&sort=pushed")
    else:
        repos = gh(f"/users/{owner}/repos?type=owner&per_page=100&sort=pushed")
    return [r for r in repos if not r.get("archived") and not r.get("disabled")][:50]


def in_window(ts: datetime | None, since: datetime, until: datetime) -> bool:
    return bool(ts) and since <= ts < until


def check_repo(repo: dict, since: datetime, until: datetime, label: str) -> list[str]:
    name, full = repo["name"], repo["full_name"]
    found: list[str] = []

    # 1. Failed GitHub Actions runs
    try:
        runs = gh(f"/repos/{full}/actions/runs?per_page=30").get("workflow_runs", [])
        for r in runs:
            if r.get("conclusion") not in FAILED_CONCLUSIONS:
                continue
            if r.get("name") in SELF_WORKFLOWS:
                continue
            if in_window(parse_time(r.get("updated_at")), since, until):
                branch = r.get("head_branch") or "unknown branch"
                found.append(f"Build failed in {name}: {r.get('name', 'a workflow')} on {branch}.")
    except urllib.error.HTTPError as e:
        if e.code not in (403, 404):
            warn(f"Runs check failed for one repo (HTTP {e.code}).")

    # 2. Failed deployments (Vercel, Netlify, GitHub Pages report here)
    try:
        recent = [
            d for d in gh(f"/repos/{full}/deployments?per_page=10")
            if (parse_time(d.get("created_at")) or until) > until - timedelta(days=1)
        ][:5]
        for d in recent:
            statuses = gh(f"/repos/{full}/deployments/{d['id']}/statuses?per_page=1")
            if not statuses:
                continue
            s = statuses[0]
            if s.get("state") in FAILED_DEPLOY_STATES and in_window(parse_time(s.get("created_at")), since, until):
                env = d.get("environment") or "deployment"
                found.append(f"Deploy failed in {name}, {env}.")
    except urllib.error.HTTPError as e:
        if e.code not in (403, 404):
            warn(f"Deploy check failed for one repo (HTTP {e.code}).")

    # 3. Issues / PRs that just got the urgent label
    try:
        for ev in gh(f"/repos/{full}/issues/events?per_page=50"):
            if ev.get("event") != "labeled":
                continue
            if ((ev.get("label") or {}).get("name") or "").lower() != label.lower():
                continue
            if in_window(parse_time(ev.get("created_at")), since, until):
                issue = ev.get("issue") or {}
                kind = "Pull request" if issue.get("pull_request") else "Issue"
                title = (issue.get("title") or "untitled")[:120]
                found.append(f"Urgent {kind.lower()} in {name}: {title}.")
    except urllib.error.HTTPError as e:
        if e.code not in (403, 404):
            warn(f"Issue check failed for one repo (HTTP {e.code}).")

    return found


def check_github(since: datetime, until: datetime) -> list[str]:
    owner = os.environ.get("WATCH_OWNER") or (os.environ.get("GITHUB_REPOSITORY", "/").split("/")[0])
    if not owner:
        warn("No WATCH_OWNER set and not running in Actions; skipping GitHub checks.")
        return []
    label = os.environ.get("URGENT_LABEL") or "urgent"
    try:
        repos = list_repos(owner)
    except Exception as e:
        warn(f"Couldn't list repos ({type(e).__name__}).")
        return []
    items: list[str] = []
    for repo in repos:
        items += check_repo(repo, since, until, label)
    log(f"GitHub: checked {len(repos)} repos, {len(items)} alert(s).")
    return items


# --------------------------------------------------------------------- Gmail

def _decode(value: str | None) -> str:
    if not value:
        return ""
    parts = []
    for text, enc in email.header.decode_header(value):
        if isinstance(text, bytes):
            parts.append(text.decode(enc or "utf-8", errors="replace"))
        else:
            parts.append(text)
    return " ".join("".join(parts).split())


def _body_snippet(msg: email.message.Message, limit: int = 400) -> str:
    for part in msg.walk() if msg.is_multipart() else [msg]:
        if part.get_content_type() == "text/plain" and not part.get("Content-Disposition"):
            payload = part.get_payload(decode=True) or b""
            text = payload.decode(part.get_content_charset() or "utf-8", errors="replace")
            return " ".join(text.split())[:limit]
    return ""


def parse_internaldate(meta: str) -> datetime | None:
    """IMAP INTERNALDATE looks like: INTERNALDATE " 2-Dec-2026 02:30:00 +0530"."""
    m = re.search(r'INTERNALDATE "([^"]+)"', meta)
    if not m:
        return None
    try:
        return datetime.strptime(m.group(1).strip(), "%d-%b-%Y %H:%M:%S %z")
    except ValueError:
        return None


def fetch_new_emails(since: datetime, until: datetime) -> list[dict]:
    address = os.environ["GMAIL_ADDRESS"]
    password = os.environ["GMAIL_APP_PASSWORD"].replace(" ", "")
    box = imaplib.IMAP4_SSL("imap.gmail.com", 993, timeout=30)
    try:
        box.login(address, password)
        box.select("INBOX", readonly=True)  # readonly: never marks anything as read
        query = '"in:inbox is:unread newer_than:1d -category:promotions -category:social -category:forums"'
        status, data = box.search(None, "X-GM-RAW", query)
        if status != "OK":
            return []
        ids = data[0].split()[-40:]
        mails = []
        for mid in ids:
            # Metadata first (no body literal, so the reply is one plain line).
            status, parts = box.fetch(mid, "(INTERNALDATE X-GM-LABELS)")
            if status != "OK" or not parts:
                continue
            meta = b" ".join(p if isinstance(p, bytes) else p[0] for p in parts if p).decode(errors="replace")
            when = parse_internaldate(meta)
            if not in_window(when, since, until):
                continue
            status, parts = box.fetch(mid, "(BODY.PEEK[])")
            raw = next((p[1] for p in parts if isinstance(p, tuple)), None) if status == "OK" else None
            if not raw:
                continue
            msg = email.message_from_bytes(raw)
            name, addr = email.utils.parseaddr(_decode(msg.get("From")))
            mails.append({
                "from_name": name or addr.split("@")[0],
                "from": addr.lower(),
                "subject": _decode(msg.get("Subject"))[:150],
                "snippet": _body_snippet(msg),
                "important": "\\Important" in meta,
            })
        return mails
    finally:
        try:
            box.logout()
        except Exception:
            pass


def _ai_judge(mails: list[dict]) -> list[dict] | None:
    """Ask Claude (or Groq) which emails need a phone call. None = no AI available/failed."""
    listing = "\n".join(
        f"[{i}] From: {m['from_name']} <{m['from']}> | Subject: {m['subject']} | {m['snippet'][:300]}"
        for i, m in enumerate(mails)
    )
    prompt = (
        "You screen email for a college student in India (BBA/BCA at CHRIST University) who wants "
        "a PHONE CALL only for email that truly can't wait a few hours: interviews, internship or job "
        "offers, deadlines today or tomorrow, exam or class changes, faculty or HOD asking for something "
        "now, security alerts about his accounts, family emergencies. Newsletters, marketing, receipts, "
        "OTPs, social notifications and routine updates are NOT urgent.\n\n"
        f"{listing}\n\n"
        'Reply with JSON only: [{"i": <index>, "say": "<under 18 words, spoken summary>"}] for the '
        "urgent ones, or [] if none."
    )
    try:
        if os.environ.get("ANTHROPIC_API_KEY"):
            body = {
                "model": os.environ.get("CLAUDE_MODEL") or "claude-haiku-5-5",
                "max_tokens": 400,
                "messages": [{"role": "user", "content": prompt}],
            }
            req = urllib.request.Request(
                "https://api.anthropic.com/v1/messages", data=json.dumps(body).encode(), method="POST"
            )
            req.add_header("x-api-key", os.environ["ANTHROPIC_API_KEY"])
            req.add_header("anthropic-version", "2023-06-01")
            req.add_header("content-type", "application/json")
            with urllib.request.urlopen(req, timeout=40) as resp:
                text = json.loads(resp.read().decode())["content"][0]["text"]
        elif os.environ.get("GROQ_API_KEY"):
            body = {
                "model": os.environ.get("GROQ_MODEL") or "llama-3.3-70b-versatile",
                "temperature": 0,
                "messages": [{"role": "user", "content": prompt}],
            }
            req = urllib.request.Request(
                "https://api.groq.com/openai/v1/chat/completions", data=json.dumps(body).encode(), method="POST"
            )
            req.add_header("Authorization", f"Bearer {os.environ['GROQ_API_KEY']}")
            req.add_header("content-type", "application/json")
            req.add_header("User-Agent", "tony-watch")
            with urllib.request.urlopen(req, timeout=40) as resp:
                text = json.loads(resp.read().decode())["choices"][0]["message"]["content"]
        else:
            return None
        match = re.search(r"\[.*\]", text, re.S)
        verdicts = json.loads(match.group(0)) if match else []
        return [v for v in verdicts if isinstance(v, dict) and isinstance(v.get("i"), int) and 0 <= v["i"] < len(mails)]
    except Exception as e:
        warn(f"AI email check failed ({type(e).__name__}); using keyword rules instead.")
        return None


def _rule_judge(mails: list[dict]) -> list[dict]:
    vips = [v.strip().lower() for v in os.environ.get("GMAIL_VIP", "").split(",") if v.strip()]
    picked = []
    for i, m in enumerate(mails):
        text = f"{m['subject']} {m['snippet']}".lower()
        vip = any(m["from"] == v or m["from"].endswith("@" + v) or m["from"].endswith("." + v) for v in vips)
        keyword = any(w in text for w in URGENT_WORDS)
        if vip or (keyword and m["important"]):
            picked.append({"i": i, "say": f"{m['subject']}"})
    return picked


def check_gmail(since: datetime, until: datetime) -> list[str]:
    if not (os.environ.get("GMAIL_ADDRESS") and os.environ.get("GMAIL_APP_PASSWORD")):
        return []
    try:
        mails = fetch_new_emails(since, until)
    except imaplib.IMAP4.error:
        warn("Gmail login failed. Check GMAIL_ADDRESS and GMAIL_APP_PASSWORD.")
        return []
    except Exception as e:
        warn(f"Gmail check failed ({type(e).__name__}).")
        return []
    if not mails:
        log("Gmail: no new unread mail in the window.")
        return []

    vips = [v.strip().lower() for v in os.environ.get("GMAIL_VIP", "").split(",") if v.strip()]
    verdicts = _ai_judge(mails)
    if verdicts is None:
        verdicts = _rule_judge(mails)
    else:  # VIP senders always count, even if the AI said no
        chosen = {v["i"] for v in verdicts}
        for v in _rule_judge(mails):
            m = mails[v["i"]]
            if v["i"] not in chosen and any(m["from"] == x or m["from"].endswith("@" + x) for x in vips):
                verdicts.append(v)

    items = []
    for v in verdicts:
        m = mails[v["i"]]
        summary = (v.get("say") or m["subject"] or "no subject").strip().rstrip(".")
        items.append(f"Urgent email from {m['from_name']}: {summary}.")
    log(f"Gmail: {len(mails)} new, {len(items)} urgent.")
    return items


# ---------------------------------------------------------------------- main

def compose(items: list[str]) -> str:
    n = len(items)
    head = "Hey, this is TONY. " + ("One thing needs you. " if n == 1 else f"{n} things need you. ")
    spoken = items[:MAX_SPOKEN_ITEMS]
    if n > 1:
        spoken = [f"{i}. {t}" for i, t in enumerate(spoken, 1)]
    tail = f" Plus {n - MAX_SPOKEN_ITEMS} more." if n > MAX_SPOKEN_ITEMS else ""
    return head + " ".join(spoken) + tail


def main() -> int:
    since, until = time_window()
    log(f"Window: {since:%H:%M} to {until:%H:%M} UTC.")
    items = check_github(since, until) + check_gmail(since, until)

    if not items:
        log("Nothing urgent. No call.")
        return 0

    message = compose(items)
    if os.environ.get("DRY_RUN") == "1":
        print("DRY RUN, would say:\n" + message)
        return 0
    if not os.environ.get("TWILIO_ACCOUNT_SID"):
        # Not set up yet: don't fail (and email) every 10 minutes.
        warn(f"{len(items)} alert(s) but no Twilio secrets yet, so no call. See callsystem/README.md.")
        return 0
    try:
        status = call.place_call(message)
    except call.CallError as e:
        print(f"::error::{call._redact(str(e))}")
        return 1  # failed run => next run re-checks this window and tries again
    log(f"Called about {len(items)} alert(s); final status {status}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
