# T.O.N.Y Call System

GitHub Actions rings your phone and a voice reads out what happened.

| What happens | How fast |
|---|---|
| A GitHub Actions run fails in any of your repos | within ~10 min |
| A deploy fails (Vercel, Netlify, Pages) | within ~10 min |
| An issue or PR gets the `urgent` label | within ~10 min |
| An urgent email reaches your Gmail inbox | within ~10 min |
| You press **Run workflow** on *T.O.N.Y Call* | right away |
| T.O.N.Y (or any script) sends a `call` dispatch | right away |

If you don't pick up, it calls once more.

## Files

```
.github/workflows/tony-call.yml   instant calls (manual button, API, alerts/latest.txt push)
.github/workflows/tony-watch.yml  checks everything every 10 minutes
callsystem/call.py                talks to Twilio
callsystem/watch.py               checks repos + Gmail, builds the message
```

No packages to install. Both scripts use only Python's standard library.

## 1. Twilio

1. Sign up at twilio.com with your own Indian mobile number. That number is verified automatically.
2. **Free trial:** you get calls, but Twilio only lets trial calls play its own sample message. You'll know *something* happened, but it won't say what. Leave `TWILIO_FROM_NUMBER` empty on trial.
3. **To hear the actual alert:** upgrade the account (pay as you go), buy a phone number (international numbers start at $1.15/month; Twilio can't call India from an Indian number, so pick a US one), then go to **Voice → Settings → Geo permissions** and tick **India**. Calls to Indian mobiles cost about $0.05 a minute.

## 2. Secrets

T.O.N.Y repo → **Settings → Secrets and variables → Actions → New repository secret**

**Required**

| Secret | Example |
|---|---|
| `TWILIO_ACCOUNT_SID` | `AC...` (Twilio Console home page) |
| `TWILIO_AUTH_TOKEN` | from the same page |
| `MY_PHONE_NUMBER` | `+919876543210` |
| `TWILIO_FROM_NUMBER` | `+1...`, your Twilio number (skip on trial) |

**Gmail (optional)**

| Secret | What it is |
|---|---|
| `GMAIL_ADDRESS` | your Gmail address |
| `GMAIL_APP_PASSWORD` | 16-letter app password from myaccount.google.com/apppasswords (turn on 2-Step Verification first) |
| `GMAIL_VIP` | senders that always count as urgent, comma separated: `christuniversity.in,hr@somecompany.com` |
| `GROQ_API_KEY` or `ANTHROPIC_API_KEY` | lets an AI decide what's urgent. Without one, it calls for VIP senders, or mail Gmail marks Important that has words like *interview*, *deadline*, *urgent* |

Email subjects and senders go to Twilio (spoken on the call) and to Groq/Claude if you set a key. They are never written to the public logs.

**Private repos (optional)**

`WATCH_TOKEN`: a fine-grained token (GitHub → Settings → Developer settings → Fine-grained tokens), *All repositories*, read-only access to **Actions, Deployments, Issues, Pull requests, Metadata**. Without it, only public repos are watched.

**Variables (optional, Variables tab)**

| Variable | Default |
|---|---|
| `CALL_VOICE` | `Google.en-IN-Standard-F` (Indian English, male). Try `Polly.Raveena` or `Google.en-IN-Standard-E` for a female voice |
| `URGENT_LABEL` | `urgent` |
| `CALL_ATTEMPTS` | `2` |

## 3. Test it

Actions tab → **T.O.N.Y Call** → **Run workflow** → type a message → Run. Your phone should ring within ~20 seconds.

Then Actions → **T.O.N.Y Watch** → **Run workflow**. It should say "Nothing urgent. No call." in the log.

Create a label named `urgent` in each repo you want to be able to flag (Issues → Labels → New label).

## 4. Calling from T.O.N.Y or your phone

Make a fine-grained token with **Contents: Read and write** on T.O.N.Y only, then:

```bash
curl -X POST https://api.github.com/repos/SACHHISTRAJDEEPBEDWAL/T.O.N.Y/dispatches \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Accept: application/vnd.github+json" \
  -d '{"event_type":"call","client_payload":{"message":"Sir, your laptop battery is at 5 percent."}}'
```

From the T.O.N.Y server (Node 18+), e.g. inside ProactiveEngine:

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

Pushing a change to `alerts/latest.txt` on `main` also triggers a call with that file's text.

## Good to know

- **This repo is public.** The scripts only log counts (`2 alert(s)`), never repo names, titles, emails or your number. Messages you type into *Run workflow* or a dispatch *are* visible on the run page, so keep those non-private.
- GitHub pauses scheduled workflows in public repos after **60 days with no commits**. It emails you first. Re-enable from the Actions tab, or push any commit.
- The watcher picks up from the last successful run, so a late or failed run never loses an alert, and nothing gets called twice.
- Actions minutes are free for public repos, so running every 10 minutes costs nothing.
- To stop everything: Actions → T.O.N.Y Watch → ⋯ → Disable workflow.
