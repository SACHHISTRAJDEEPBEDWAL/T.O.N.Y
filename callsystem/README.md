# T.O.N.Y call system

GitHub Actions rings my phone and a voice reads out what happened.

| Trigger | How fast |
|---|---|
| A GitHub Actions run fails in any of my repos | within about 10 min |
| A deploy fails (Vercel, Netlify, Pages) | within about 10 min |
| An issue or PR gets the `urgent` label | within about 10 min |
| An urgent email lands in Gmail | within about 10 min |
| Pressing **Run workflow** on *T.O.N.Y Call* | right away |
| T.O.N.Y (or any script) sends a `call` dispatch | right away |

If I don't pick up, it calls once more.

## Files

```
.github/workflows/tony-call.yml   instant calls (manual button, API, alerts/latest.txt push)
.github/workflows/tony-watch.yml  checks everything every 10 minutes
callsystem/call.py                talks to Twilio
callsystem/watch.py               checks repos and Gmail, builds the message
```

Both scripts use only Python's standard library, so there's nothing to install.

## 1. Twilio

1. Sign up at twilio.com with your Indian mobile number. Twilio verifies that number automatically.
2. On the free trial, calls can only play Twilio's own sample message. Your phone rings, but it won't say what happened. Leave `TWILIO_FROM_NUMBER` empty while you're on trial.
3. To hear the real alert, upgrade (pay as you go) and buy a US number, since Twilio can't call India from an Indian number. Then open **Voice > Settings > Geo permissions** and tick **India**. A number is about $1.15 a month and calls to Indian mobiles are about $0.05 a minute.

## 2. Secrets

Repo **Settings > Secrets and variables > Actions > New repository secret**

Required:

| Secret | Example |
|---|---|
| `TWILIO_ACCOUNT_SID` | `AC...` from the Twilio Console home page |
| `TWILIO_AUTH_TOKEN` | same page |
| `MY_PHONE_NUMBER` | `+919876543210` |
| `TWILIO_FROM_NUMBER` | `+1...`, your Twilio number (skip on trial) |

Gmail (optional):

| Secret | What it is |
|---|---|
| `GMAIL_ADDRESS` | your Gmail address |
| `GMAIL_APP_PASSWORD` | 16-letter app password from myaccount.google.com/apppasswords. 2-Step Verification has to be on first |
| `GMAIL_VIP` | senders that always count as urgent, comma separated, e.g. `christuniversity.in,hr@somecompany.com` |
| `GROQ_API_KEY` or `ANTHROPIC_API_KEY` | lets an AI pick what's urgent. Without one, it calls for VIP senders, or for mail Gmail marks Important that mentions things like *interview*, *deadline* or *urgent* |

Email subjects and senders go to Twilio (they're spoken on the call), and to Groq or Claude if you set a key. They never show up in the public logs.

Private repos (optional): `WATCH_TOKEN` is a fine-grained token (GitHub > Settings > Developer settings > Fine-grained tokens) for *All repositories*, with read-only **Actions, Deployments, Issues, Pull requests, Metadata**. Without it, only public repos get watched.

Variables (optional, on the Variables tab):

| Variable | Default |
|---|---|
| `CALL_VOICE` | `Google.en-IN-Standard-F`, Indian English, male. `Polly.Raveena` or `Google.en-IN-Standard-E` are female |
| `URGENT_LABEL` | `urgent` |
| `CALL_ATTEMPTS` | `2` |

## 3. Test it

Actions tab > **T.O.N.Y Call** > **Run workflow**, type a message, run it. The phone should ring in about 20 seconds.

Then Actions > **T.O.N.Y Watch** > **Run workflow**. The log should end with "Nothing urgent. No call."

Add a label called `urgent` (Issues > Labels > New label) in every repo you want to be able to flag.

## 4. Calling from T.O.N.Y or a phone shortcut

Make a fine-grained token with **Contents: Read and write** on this repo only, then:

```bash
curl -X POST https://api.github.com/repos/SACHHISTRAJDEEPBEDWAL/T.O.N.Y/dispatches \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  -d '{"event_type":"call","client_payload":{"message":"Sir, your laptop battery is at 5 percent."}}'
```

From the T.O.N.Y server (Node 18+), for example inside ProactiveEngine:

```js
await fetch('https://api.github.com/repos/SACHHISTRAJDEEPBEDWAL/T.O.N.Y/dispatches', {
  method: 'POST',
  headers: {
    Authorization: `Bearer ${process.env.GITHUB_CALL_TOKEN}`,
    Accept: 'application/vnd.github+json',
  },
  body: JSON.stringify({ event_type: 'call', client_payload: { message: 'Your message here' } }),
});
```

Pushing a change to `alerts/latest.txt` on `main` also starts a call that reads out the file.

## Good to know

- The repo is public. The scripts only log counts like `2 alert(s)`, never repo names, titles, emails or phone numbers. Whatever you type into *Run workflow* or send in a dispatch does show on the run page, so keep those messages non-private.
- GitHub pauses scheduled workflows in public repos after 60 days without a commit, and emails you first. Re-enable it from the Actions tab or push any commit.
- Each watcher run picks up where the last successful one stopped, so a late or failed run doesn't lose alerts and nothing gets called twice.
- Actions minutes are free for public repos, so running every 10 minutes costs nothing.
- To switch it off: Actions > T.O.N.Y Watch > ⋯ > Disable workflow.
