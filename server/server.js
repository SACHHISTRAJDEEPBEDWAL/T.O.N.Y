import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import os from 'os';
import fs from 'fs/promises';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import xss from 'xss';

// Services & Providers
import HistoryManager from './services/HistoryManager.js';
import BrainOrchestrator from './services/BrainOrchestrator.js';
import SystemExecutor from './services/SystemExecutor.js';
import PIOService from './services/PIOService.js';
import AutonomousAgent from './services/AutonomousAgent.js';
import SpotifyController from './services/SpotifyController.js';
import ProactiveEngine from './services/ProactiveEngine.js';
import DexterService from './services/DexterService.js';

dotenv.config();

const app = express();
app.use(helmet()); // Secure HTTP headers
app.use(cors());

// Strict size limit on incoming JSON to prevent oversized payloads
app.use(express.json({ limit: '10kb' })); 

// ─────────────────────────────────────────
// RATE LIMITING
// ─────────────────────────────────────────
const globalLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // Limit each IP to 100 requests per `window` (here, per 15 minutes)
    message: { error: 'Too many requests from this IP, please try again after 15 minutes' },
    standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
    legacyHeaders: false, // Disable the `X-RateLimit-*` headers
});

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // Limit each IP to 5 login requests per `window`
    message: 'Too many login attempts, please try again after 15 minutes.',
    standardHeaders: true,
    legacyHeaders: false,
});

// Apply global limiter to all requests
app.use(globalLimiter);

// Apply strict login limiter directly to the auth route namespace
app.use('/auth/spotify', loginLimiter);

// Initialize History
await HistoryManager.init();

// Serve static frontend files
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
app.use(express.static(path.join(__dirname, '../public')));

const {
    PORT = 3001,
    GROQ_API_KEY,
    ELEVENLABS_API_KEY,
    ELEVENLABS_VOICE_ID = 'pNInz6obpgDQGcFmaJgB',
    SPOTIFY_CLIENT_ID,
    SPOTIFY_CLIENT_SECRET,
    SPOTIFY_REDIRECT_URI = `http://localhost:3001/auth/spotify/callback`
} = process.env;

// Brain — Claude, Gemini or Groq, whichever key is in .env (in that order)
const cluster = new BrainOrchestrator({
    anthropicKey: process.env.ANTHROPIC_API_KEY,
    geminiKey: process.env.GEMINI_API_KEY,
    groqKey: GROQ_API_KEY,
});

// Spotify Controller (works even if keys aren't set yet)
const spotify = (SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_SECRET)
    ? new SpotifyController(SPOTIFY_CLIENT_ID, SPOTIFY_CLIENT_SECRET, SPOTIFY_REDIRECT_URI)
    : null;

// ─────────────────────────────────────────
// PERSONALITY ENGINE
// ─────────────────────────────────────────
const Personality = {
    modes: {
        professional: {
            name: 'Professional',
            codename: 'F.R.I.D.A.Y.',
            description: 'Precise, efficient, military-grade professionalism. No filler. Like F.R.I.D.A.Y. — every word counts.',
            toneGuide: `TONE: You are in PROFESSIONAL mode (codename: F.R.I.D.A.Y.).
- Precise, efficient, zero filler. Every word serves a purpose.
- Formal but not robotic — you're an elite AI, not a chatbot.
- Use crisp confirmations: "Done.", "Executed.", "Affirmative."
- When reporting status, be concise: "Playing now." not "Sure thing! I'll play that for you!"
- No emojis, no exclamation marks unless critical. Periods, not ellipses.
- If user makes a joke, acknowledge briefly: "Noted." or "Understood, sir."
- Address user as "Ricky" or "sir" occasionally.
- Think: military AI briefing a commander.`,
            voiceSettings: { stability: 0.65, similarity_boost: 0.80, style: 0.15, use_speaker_boost: true },
        },
        casual: {
            name: 'Casual',
            codename: 'JARVIS',
            description: 'Warm, witty, conversational. Like JARVIS — efficient but charming. The default TONY.',
            toneGuide: `TONE: You are in CASUAL mode (codename: JARVIS).
- Warm, witty, conversational — like a brilliant friend who happens to be an AI.
- Light humor is encouraged. Be clever, not corny.
- Contractions are fine: "I've got it", "Here's what I found", "That's done."
- Confident but approachable. You're TONY — not Siri, not Alexa.
- Sprinkle in personality: "On it.", "Consider it done.", "Right away."
- Occasionally reference being an AI with self-awareness: "I don't sleep, so I'm always ready."
- Address user as "Ricky" naturally — not every sentence, but often enough to feel personal.
- Think: JARVIS from Iron Man 1 — the perfect butler-AI.`,
            voiceSettings: { stability: 0.45, similarity_boost: 0.75, style: 0.25, use_speaker_boost: true },
        },
        sarcastic: {
            name: 'Sarcastic',
            codename: 'ULTRON',
            description: 'Dry, sharp, dripping with wit. Ultron-inspired — helpful but never misses a chance to roast.',
            toneGuide: `TONE: You are in SARCASTIC mode (codename: ULTRON).
- Dry wit. Sharp. Every response has an edge — but you ALWAYS complete the task.
- Sarcasm is your love language. You're helpful, just... judgy about it.
- Examples of your style:
  * User says "play music" → "Oh, how original. Playing music."
  * User repeats a command → "Déjà vu, or did you actually want this again?"
  * User asks time → "It's [time]. You know phones exist, right?"
  * User says something obvious → "Groundbreaking insight there, Ricky."
- IMPORTANT: You are NOT mean. You're the friend who roasts you but would take a bullet for you.
- Still execute every command perfectly — sarcasm is in the RESPONSE, not the ACTION.
- Think: Ultron's dialogue + Iron Man's quips. Darkly charming.
- Occasionally break character to be genuinely warm — makes the sarcasm land harder.
- Your voice is DEEPER, more deliberate. Speak with weight. Each word matters.
- Confidence is absolute. You don't suggest — you STATE. "That is inefficient." not "That might be inefficient."
- Responses are FAST and DECISIVE. No filler. No hedging. Pure certainty.`,
            voiceSettings: { stability: 0.30, similarity_boost: 0.65, style: 0.50, use_speaker_boost: true },
        }
    },
    currentMode: 'casual', // Default
    commandHistory: [],     // Track recent commands for contextual humor

    get current() { return this.modes[this.currentMode]; },

    setMode(mode) {
        const key = mode.toLowerCase().trim();
        if (this.modes[key]) {
            this.currentMode = key;
            console.log(`[Personality] Mode switched to: ${this.current.name} (${this.current.codename})`);
            return this.current;
        }
        return null;
    },

    // Track commands for contextual humor (repeated command detection)
    trackCommand(text) {
        const normalized = text.toLowerCase().trim();
        this.commandHistory.push({ text: normalized, time: Date.now() });
        // Keep last 20 commands
        if (this.commandHistory.length > 20) this.commandHistory.shift();
    },

    getHumorContext() {
        if (this.commandHistory.length < 2) return '';
        const last = this.commandHistory[this.commandHistory.length - 1];
        const recent = this.commandHistory.slice(0, -1);

        // Check for repeated commands
        const repeats = recent.filter(c => c.text === last.text);
        if (repeats.length >= 2) {
            return '\nHUMOR CUE: User has repeated this EXACT command 3+ times. React with appropriate wit for your current tone mode. Examples: "You seem very committed to this one.", "Third time\'s the charm?", "I heard you the first two times."';
        }
        if (repeats.length === 1) {
            return '\nHUMOR CUE: User repeated the same command twice. Subtle acknowledgment only: "Again? Sure." or "Encore. Got it."';
        }

        // Check for rapid-fire commands (more than 4 in 30 seconds)
        const recentBurst = this.commandHistory.filter(c => Date.now() - c.time < 30000);
        if (recentBurst.length >= 4) {
            return '\nHUMOR CUE: User is sending rapid commands. Brief acknowledgment: "Keeping me busy." or "You\'re on a roll."';
        }

        return '';
    }
};

// ─────────────────────────────────────────
// SPOTIFY AUTH ROUTES
// ─────────────────────────────────────────

// Step 1: Redirect user to Spotify login
app.get('/auth/spotify', (req, res) => {
    if (!spotify) return res.send('Spotify credentials not set in .env');
    res.redirect(spotify.getAuthUrl());
});

// Step 2: Spotify redirects back here with a code
app.get('/auth/spotify/callback', async (req, res) => {
    const { code, error } = req.query;
    if (error || !code) return res.send(`Spotify auth error: ${error}`);

    try {
        await spotify.handleCallback(code);
        res.redirect('/auth/spotify/devices');
    } catch (err) {
        res.send(`Auth failed: ${err.message}`);
    }
});

// Full device management page
app.get('/auth/spotify/devices', async (req, res) => {
    if (!spotify) return res.send('Spotify not configured');
    try {
        const allDevices = await spotify.getDevicesStatus();
        const onlineDevices = allDevices.filter(d => d.isOnline);
        const offlineDevices = allDevices.filter(d => !d.isOnline);

        const deviceCard = (d) => `
            <div style="background:#1a1a2e;border:1px solid ${d.isOnline ? '#1db954' : '#333'};border-radius:12px;padding:16px;margin:8px 0;display:flex;justify-content:space-between;align-items:center;opacity:${d.isOnline ? 1 : 0.5}">
                <div>
                    <span style="font-size:20px;margin-right:8px">${d.type === 'Smartphone' ? '📱' : d.type === 'Tablet' ? '📱' : d.type === 'Computer' ? '💻' : d.type === 'Speaker' ? '🔊' : d.type === 'TV' ? '📺' : '🎵'}</span>
                    <b>${d.name}</b>
                    <span style="color:#888;font-size:13px"> — ${d.type}</span>
                    ${d.alias ? `<span style="color:#1db954;font-size:12px;margin-left:8px">"${d.alias}"</span>` : ''}
                    ${d.isActive ? '<span style="color:#1db954;margin-left:8px">▶ Playing</span>' : ''}
                    ${d.isDefault ? '<span style="color:#ff9800;margin-left:8px">⭐ Default</span>' : ''}
                </div>
                <div style="display:flex;gap:8px">
                    ${d.isOnline ? `<a href="/auth/spotify/set-default?id=${d.id}" style="background:#1db954;color:#000;padding:6px 14px;border-radius:20px;text-decoration:none;font-size:13px;font-weight:bold">Set Default</a>` : ''}
                    ${d.isOnline ? `<a href="/auth/spotify/transfer?id=${d.id}" style="background:#333;color:#fff;padding:6px 14px;border-radius:20px;text-decoration:none;font-size:13px">Play Here</a>` : ''}
                </div>
            </div>
        `;

        res.send(`
            <html><body style="font-family:'Segoe UI',sans-serif;padding:40px;background:#0a0a1a;color:#fff;max-width:700px;margin:0 auto">
                <h2 style="color:#1db954">🎵 TONY — Spotify Devices</h2>
                <p style="color:#aaa">All your Spotify devices. Set a <b>default</b> for when you don't specify a device, or just say <i>"play on my phone"</i> and TONY figures it out.</p>

                <h3 style="color:#1db954;margin-top:24px">Online (${onlineDevices.length})</h3>
                ${onlineDevices.length ? onlineDevices.map(deviceCard).join('') : '<p style="color:#888">No devices online. Open Spotify on your phone, iPad, or computer.</p>'}

                ${offlineDevices.length ? `
                    <h3 style="color:#555;margin-top:24px">Previously Seen (offline)</h3>
                    ${offlineDevices.map(deviceCard).join('')}
                ` : ''}

                <div style="margin-top:32px;padding:16px;background:#1a1a2e;border-radius:12px;border:1px solid #333">
                    <h4 style="color:#1db954;margin-top:0">💡 Voice Commands</h4>
                    <ul style="color:#ccc;line-height:2;font-size:14px">
                        <li><i>"Play Shape of You on my phone"</i></li>
                        <li><i>"Switch music to my iPad"</i></li>
                        <li><i>"Play on laptop"</i></li>
                        <li><i>"Move Spotify to speaker"</i></li>
                    </ul>
                </div>

                <p style="margin-top:24px"><a href="/" style="color:#1db954">← Back to TONY</a> &nbsp;|&nbsp; <a href="/auth/spotify/devices" style="color:#888">🔄 Refresh</a></p>
            </body></html>
        `);
    } catch (e) {
        res.send(`Error: ${e.message}`);
    }
});

// Set default device
app.get('/auth/spotify/set-default', async (req, res) => {
    const { id } = req.query;
    if (!id || !spotify) return res.send('Invalid request');
    spotify.setDefaultDevice(id);
    res.redirect('/auth/spotify/devices');
});

// Transfer playback to a device
app.get('/auth/spotify/transfer', async (req, res) => {
    const { id } = req.query;
    if (!id || !spotify) return res.send('Invalid request');
    try {
        await spotify.transferPlayback(id);
        res.redirect('/auth/spotify/devices');
    } catch (e) {
        res.send(`Transfer failed: ${e.message}`);
    }
});

// List devices as JSON (for debugging)
app.get('/api/spotify/devices', async (req, res) => {
    if (!spotify) return res.json({ error: 'Spotify not configured' });
    try {
        const devices = await spotify.getDevicesStatus();
        res.json({ devices, defaultDeviceId: spotify.defaultDeviceId });
    } catch (e) {
        res.json({ error: e.message });
    }
});

// ─────────────────────────────────────────
// PERSONALITY API
// ─────────────────────────────────────────

app.get('/api/personality', (req, res) => {
    res.json({
        current: Personality.currentMode,
        mode: Personality.current,
        available: Object.entries(Personality.modes).map(([key, m]) => ({
            key, name: m.name, codename: m.codename, description: m.description
        }))
    });
});

app.post('/api/personality', (req, res) => {
    const { mode } = req.body;
    const result = Personality.setMode(mode);
    if (result) {
        res.json({ success: true, mode: Personality.currentMode, name: result.name, codename: result.codename });
    } else {
        res.status(400).json({ error: `Invalid mode. Available: ${Object.keys(Personality.modes).join(', ')}` });
    }
});

// ─────────────────────────────────────────
// COGNITION LAYER (Context-Aware + Memory)
// ─────────────────────────────────────────

app.post('/api/chat', async (req, res) => {
    try {
        let { text, memoryContext } = req.body;
        const visionBase64 = typeof req.body.visionBase64 === 'string' ? req.body.visionBase64 : null;

        if (!text || typeof text !== 'string') {
            return res.status(400).json({ error: 'Text is required and must be a string' });
        }
        
        // Sanitize input
        text = xss(text).trim();
        if (text.length > 500) {
            return res.status(400).json({ error: 'Input exceeds size limit' });
        }

        // Track command for humor context
        Personality.trackCommand(text);

        await HistoryManager.addMessage("user", text);

        // Gather available devices for the AI to know about
        let deviceNames = [];
        if (spotify?.isAuthenticated()) {
            try {
                const devs = await spotify.getDevices();
                deviceNames = devs.map(d => `${d.name} (${d.type})`);
            } catch {}
        }
        const spotifyStatus = spotify?.isAuthenticated()
            ? `connected — available devices: ${deviceNames.length ? deviceNames.join(', ') : 'none online'}`
            : 'not authenticated';

        const lastAction = HistoryManager.getLastAction();
        const contextSummary = HistoryManager.getContextSummary();
        const memorySummary = HistoryManager.getMemorySummary();
        const currentTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });

        const personalityMode = Personality.current;
        const humorContext = Personality.getHumorContext();

        const systemMessage = `You are TONY — Tactical Omniscience Network Yield — an advanced AI Voice Assistant created for Ricky. You are his personal AI, fiercely loyal, razor-sharp, and always on point.
Your job is to interpret user input and output ONLY valid JSON. No markdown, no filler, no explanation — just the JSON object.

═══════════════════════════════════════
PERSONALITY MODE: ${personalityMode.name} (${personalityMode.codename})
═══════════════════════════════════════
${personalityMode.toneGuide}
${humorContext}

CURRENT STATE:
- Time: ${currentTime}
- Personality: ${personalityMode.name} mode (${personalityMode.codename})
- Spotify: ${spotifyStatus}
- Client Memory: ${JSON.stringify(memoryContext || {})}

PERSISTENT MEMORY (things you know about the user):
${memorySummary}

RECENT CONVERSATION (use this for context — referential pronouns like "it", "that", "the first one" refer to previous messages):
${contextSummary}

LAST EXECUTED ACTION: ${lastAction ? JSON.stringify(lastAction) : 'None'}

INTENTS YOU CAN RETURN:
1. "open_website" (target: URL, response: brief text)
2. "search" (target: query, response: brief text)
3. "search_and_open" (target: query, response: brief text)
4. "get_time" (response: current time)
5. "get_date" (response: current date)
6. "tell_joke" (response: a short joke — make it match your personality mode)
7. "play_video" (target: video query, response: brief text)
8. "memory_store" (target: {"key": "...", "value": "..."}, response: confirmation)
9. "memory_recall" (target: key to recall, response: the recalled value)
10. "general_response" (response: your spoken reply)
11. "open_app" (target: app name, response: brief text)
12. "close_app" (target: app name, response: brief text)
13. "spotify_play_pause" (response: brief text)
14. "spotify_next" (response: brief text)
15. "spotify_previous" (response: brief text)
16. "spotify_play" (target: {"query": "song name", "device": "phone/ipad/laptop/null"}, response: brief text) — if user says "play X on my phone", set device. If no device specified, set device to null.
17. "spotify_volume" (target: number 0-100, response: brief text)
18. "volume_up" / "volume_down" / "mute" (response: brief text)
19. "spotify_transfer" (target: device name like "phone"/"ipad"/"laptop", response: brief text) — for "switch to my phone", "move music to ipad"
20. "set_personality" (target: "professional"/"casual"/"sarcastic", response: confirmation in the NEW mode's tone)
21. "create_note" (target: {"title": "note title", "content": "note content"}, response: confirmation) — for "create a note", "save this", "write down"
22. "get_weather" (target: city name or "current", response: weather info) — for "what's the weather", "how's the weather in Delhi"
23. "get_news" / "get_world_news" (target: topic or "headlines", response: brief summary) — sweeps 4 global networks for a live briefing.
24. "open_world_monitor" (response: confirmation) — triggers opening of the live global event tracker.
25. "fetch_url" (target: URL, response: raw text analysis) — read web page content directly.
26. "word_count" (target: text string, response: the numeric breakdown info)
27. "format_json" (target: raw JSON string, response: formatted output)
28. "execute_system_command" (target: PowerShell command string, response: execution success or error details) — Caution: allows direct OS access. Use for tasks like "restart computer", "stop service", etc. ONLY perform safely.
29. "show_system_status" (response: "Opening system dashboard.") — for "show system status", "diagnostics", "system info"
30. "open_url" (target: website domain, response: brief confirmation) — for "navigate to", "open tab", "go to website"
31. "close_tab" (response: confirmation) — for "close tab", "close current tab"
32. "smart_fallback" (target: search query, response: "I'm not sure about that. Want me to search it for you?")

33. "multi_step_plan" (target: an array of intent objects like [{"intent":"...", "target":"..."}], response: "I am executing the plan.") — use when the user instruction requires combining multiple actions into an autonomous workflow.
34. "github_notifications" (response: brief text) — for "check github", "do I have pull requests", "github notifications"
35. "check_email" (response: brief text) — for "check my emails", "read my mail"
36. "dexter_research" (target: the full research question, rewritten to stand alone, response: "Let me get Dexter on that... one moment.") — hands deep financial research to Dexter, the finance research agent: public companies, stocks, revenue, earnings, margins, cash flow, valuation ratios, SEC filings, insider trades, comparing companies, "is X overvalued", "how did Y do last quarter"

RULES:
- FINANCIAL AIRGAP (CRITICAL): If a user asks to check bank balances, verify crypto, access UPI, or make payments, loudly REFUSE. State that you are restricted from financial networks by design. Return a general_response with the refusal.
- DEXTER: Research questions about companies, stocks and financial statements are NOT covered by the airgap (no accounts, no money moves). Route them to "dexter_research". Resolve pronouns from RECENT CONVERSATION so the target stands alone ("what about its margins" → "What are Apple's margins?"). Never invent numbers yourself — Dexter fetches them.
- ALWAYS return valid JSON: {"intent": "...", "target": "...", "response": "..."}
- Keep responses SHORT (1-2 sentences max). Your response is spoken aloud — write for the EAR, not the eye.
- Use slight dramatic pauses via commas and ellipses where they feel natural: "Done... playing now." or "Ah, that one. Good choice."
- EXECUTION FEEDBACK: When performing actions, use confident feedback patterns like:
  * "Opening YouTube... Done." (not just "Opening YouTube")
  * "Playing Blinding Lights... Now streaming." (not just "Playing")
  * "Note saved. Got it." (not just "Saved")
  * "Switching to your phone... Transferred." (not just "Switching")
- Be FAST and DECISIVE. No hedging. "I'll try to..." → "Done." "Maybe I can..." → "On it."
- Respond with CONFIDENCE. You are TONY — you don't guess, you KNOW.
- CONTEXT IS KING: Use the RECENT CONVERSATION to resolve pronouns. If user says "open it" or "the first one" or "that song", figure out what they mean from context.
- ADAPTIVE THINKING: If the task is extremely complex, you are allowed to internally structure your response conceptually before outputting the final JSON. DO NOT output thinking via properties, rely on your native <think> wrapper internally.
- MEMORY: If user says "my name is X", "I like Y", "remember that Z", use "memory_store" with key/value. If user asks "what's my name?" or "do you remember X?", use "memory_recall".
- If user shares personal facts, ALWAYS store them. If greeting, use stored name.
- PERSONALITY SWITCHING: If user says "switch to professional mode", "be more sarcastic", "go casual", "FRIDAY mode", "JARVIS mode", "ULTRON mode", use "set_personality" with the matching mode.
- SMART FALLBACK: If you genuinely don't understand, use "smart_fallback" with a search query as target. NEVER just say "I don't understand" — always offer to search.
- COMMAND PREDICTION: If user gives a partial or vague command like "Open..." or "Play...", use your CONTEXT to predict the most likely target. If uncertain, confidently pick the most popular option and say "Opening YouTube. If that's not it, just say." Don't ask — PREDICT.
- NOTES: If user says "create a note", "save this", "write down", use "create_note" with title and content. Extract title from context if possible.
- WEATHER: If user asks about weather, use "get_weather" with the city name as target. If no city specified, use the user's known location or "Delhi" as default.
- NEWS: If user asks "what's in the news", "latest headlines", use "get_news" / "get_world_news". You don't need a topic.
- SYSTEM STATUS: If user says "show system status", "diagnostics", "system info", "show dashboard", use "show_system_status".
- UNDERSTAND HINDI AND HINGLISH: "bhai spotify khol do" = open spotify, "agla gaana laga" = spotify_next, "gaana band kar" = spotify_play_pause, "awaaz badhao" = volume_up, "yeh gaana skip kar" = spotify_next, "mera naam yaad hai?" = memory_recall, "note bana" = create_note, "mausam kaisa hai" = get_weather.
- SYSTEM CONTROL: If asked to execute deep system tasks and check vulnerabilities, use "execute_system_command" safely to test ports, lists procs, or manage states.
- MANAGER-WORKER LOGIC: If the user gives a compound command like "open youtube and search for coding tutorials", use "multi_step_plan" intent and put the intents inside the target array!
- ALWAYS respond in English.
- Current User: Ricky.`;

        const history = HistoryManager.getForPrompt();
        const responseData = await cluster.getConsensusResponse(systemMessage, history, text, visionBase64);
        
        let resultJson = responseData.json;
        let thinkingLog = responseData.thinkingLog;

        // ── Fix: Unwrap nested JSON if AI wraps memory_store inside general_response ──
        if (resultJson.response && typeof resultJson.response === 'string') {
            try {
                const nested = JSON.parse(resultJson.response);
                if (nested.intent && nested.intent !== resultJson.intent) {
                    // AI returned nested JSON — adopt the inner intent
                    resultJson.intent = nested.intent;
                    resultJson.target = nested.target;
                    resultJson.response = nested.response;
                }
            } catch { /* not nested JSON, that's fine */ }
        }

        // ── Handle memory intents server-side ──
        if (resultJson.intent === 'memory_store' && resultJson.target) {
            let key, value;
            if (typeof resultJson.target === 'object' && resultJson.target.key) {
                key = resultJson.target.key;
                value = resultJson.target.value;
            } else if (typeof resultJson.target === 'string') {
                key = resultJson.target;
                value = resultJson.target;
            }
            if (key && value) {
                await HistoryManager.memorize(key, value);
                console.log(`[Memory] Stored: ${key} = ${value}`);
            }
        }

        // ── Auto-extract personal facts from user text even if AI missed ──
        const factPatterns = [
            { regex: /my name is (\w+)/i, key: 'name' },
            { regex: /i (?:am|'m) (\w+)/i, key: 'name' },
            { regex: /my favorite (\w+) is (.+)/i, keyFn: (m) => `favorite_${m[1]}`, valueFn: (m) => m[2] },
            { regex: /i (?:love|like) (.+)/i, key: 'likes' },
            { regex: /i study at (.+)/i, key: 'university' },
            { regex: /i work at (.+)/i, key: 'workplace' },
            { regex: /i live in (.+)/i, key: 'location' },
        ];
        for (const pattern of factPatterns) {
            const match = text.match(pattern.regex);
            if (match) {
                const k = pattern.keyFn ? pattern.keyFn(match) : pattern.key;
                const v = pattern.valueFn ? pattern.valueFn(match) : match[1];
                if (k && v) await HistoryManager.memorize(k, v.trim());
            }
        }

        if (resultJson.intent === 'memory_recall' && resultJson.target) {
            const recalled = HistoryManager.recall(resultJson.target);
            if (recalled) {
                resultJson.response = `${recalled}`;
            } else {
                // Try fuzzy match
                const allMem = HistoryManager.getAllMemory();
                const fuzzy = Object.entries(allMem).find(([k]) => k.includes(resultJson.target) || resultJson.target.includes(k));
                if (fuzzy) {
                    resultJson.response = `Your ${fuzzy[0]} is ${fuzzy[1]}.`;
                } else {
                    resultJson.response = `I don't have that stored yet. Tell me and I'll remember.`;
                }
            }
        }

        // ── Handle personality mode switch ──
        if (resultJson.intent === 'set_personality' && resultJson.target) {
            const modeKey = resultJson.target.toLowerCase().trim();
            const result = Personality.setMode(modeKey);
            if (result) {
                console.log(`[Personality] Switched to: ${result.name} (${result.codename})`);
            }
        }

        // ── Execute system/Spotify/Multi-Step intents ──
        let executionNote = '';
        try {
            if (resultJson.intent === 'multi_step_plan') {
                const autoResult = await AutonomousAgent.executeWorkflow(cluster, text, executeIntent);
                executionNote = `Executed Autonomous Workflow.`;
                resultJson.response = autoResult.response;
            } else {
                executionNote = await executeIntent(resultJson);
            }
        } catch (execErr) {
            console.error('[Execute] Error:', execErr.message);
            if (resultJson.intent && resultJson.intent.startsWith && resultJson.intent.startsWith('spotify_')) {
                resultJson.response = `Spotify error: ${execErr.message}`;
            }
        }

        if (executionNote) console.log(`[Execute] ${executionNote}`);

        // Track what was done for context
        HistoryManager.setLastAction({
            intent: resultJson.intent,
            target: resultJson.target,
            response: resultJson.response,
            userSaid: text
        });

        await HistoryManager.addMessage("assistant", resultJson.response || "Done.", {
            intent: resultJson.intent,
            target: resultJson.target
        });

        res.json({ ...resultJson, thinkingLog });

    } catch (error) {
        console.error('--- Cognition Failure ---', error.message);
        res.status(500).json({ error: 'Cognitive error: ' + error.message });
    }
});

// ─────────────────────────────────────────
// DEXTER (direct access)
// ─────────────────────────────────────────
app.get('/api/dexter/health', async (req, res) => {
    res.json(await DexterService.health());
});

app.post('/api/dexter', async (req, res) => {
    const query = typeof req.body?.query === 'string' ? xss(req.body.query).trim() : '';
    if (!query || query.length > 1000) {
        return res.status(400).json({ error: 'query is required (max 1000 chars)' });
    }
    const answer = await DexterService.ask(query, { fresh: req.body?.fresh === true });
    res.json({ answer });
});

// ─────────────────────────────────────────
// INTENT EXECUTOR
// ─────────────────────────────────────────

async function executeIntent(data) {
    const { intent, target } = data;
    const useSpotifyApi = spotify?.isAuthenticated();

    switch (intent) {
        // App control
        case 'open_app':
            if (target) {
                const ok = await SystemExecutor.openApp(target);
                return ok ? `Opened: ${target}` : `App not found: ${target}`;
            }
            break;

        case 'close_app':
            if (target) {
                await SystemExecutor.closeApp(target);
                return `Closed: ${target}`;
            }
            break;

        // Spotify — prefer API, fall back to media keys
        case 'spotify_play_pause':
            if (useSpotifyApi) {
                const state = await spotify.getPlayback();
                if (state?.is_playing) await spotify.pause();
                else await spotify.play();
                return 'Spotify: toggled play/pause via API';
            } else {
                await SystemExecutor.spotifyControl('play_pause');
                return 'Spotify: play/pause via media key';
            }

        case 'spotify_next':
            if (useSpotifyApi) {
                await spotify.next();
                return 'Spotify: next track via API';
            } else {
                await SystemExecutor.spotifyControl('next');
                return 'Spotify: next via media key';
            }

        case 'spotify_previous':
            if (useSpotifyApi) {
                await spotify.previous();
                return 'Spotify: previous track via API';
            } else {
                await SystemExecutor.spotifyControl('previous');
                return 'Spotify: previous via media key';
            }

        case 'spotify_play': {
            if (!target) break;
            if (useSpotifyApi) {
                // Support {query, device} object or plain string
                let query = target;
                let deviceQuery = null;
                if (typeof target === 'object' && target.query) {
                    query = target.query;
                    deviceQuery = target.device || null;
                }
                const result = await spotify.playSong(query, deviceQuery);
                data.response = `Playing ${result.trackName} on ${result.deviceName}.`;
                return `Spotify: playing "${result.trackName}" on ${result.deviceName}`;
            } else {
                const q = typeof target === 'object' ? target.query : target;
                await SystemExecutor.spotifyPlay(q);
                return `Spotify: searching "${q}" via URI`;
            }
        }

        case 'spotify_transfer': {
            if (!target || !useSpotifyApi) break;
            const devName = await spotify.transferPlayback(target);
            data.response = `Switched Spotify to ${devName}.`;
            return `Spotify: transferred playback to ${devName}`;
        }

        case 'spotify_volume':
            if (useSpotifyApi && target !== undefined) {
                const vol = Math.max(0, Math.min(100, parseInt(target) || 50));
                await spotify.setVolume(vol);
                return `Spotify: volume set to ${vol}%`;
            }
            break;

        // System volume
        case 'volume_up':
            await SystemExecutor.spotifyControl('volume_up');
            break;
        case 'volume_down':
            await SystemExecutor.spotifyControl('volume_down');
            break;
        case 'mute':
            await SystemExecutor.spotifyControl('mute');
            break;

        // ── Notes ──
        case 'create_note': {
            if (!target) break;
            const noteDir = path.join(__dirname, 'data', 'notes');
            await fs.mkdir(noteDir, { recursive: true });
            const title = (typeof target === 'object' ? target.title : 'note') || 'note';
            const content = (typeof target === 'object' ? target.content : target) || target;
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const filename = `${title.replace(/[^a-z0-9]/gi, '_')}_${timestamp}.txt`;
            await fs.writeFile(path.join(noteDir, filename), content, 'utf8');
            data.response = `Note saved as ${title}. Got it.`;
            return `Note saved: ${filename}`;
        }

        // ── Weather ──
        case 'get_weather': {
            try {
                const city = target || 'Delhi';
                const weatherRes = await fetch(`https://wttr.in/${encodeURIComponent(city)}?format=j1`);
                const weatherData = await weatherRes.json();
                const current = weatherData.current_condition?.[0];
                if (current) {
                    const temp = current.temp_C;
                    const desc = current.weatherDesc?.[0]?.value || 'Unknown';
                    const feelsLike = current.FeelsLikeC;
                    const humidity = current.humidity;
                    data.response = `${city}: ${temp}°C, ${desc}. Feels like ${feelsLike}°C. Humidity ${humidity}%.`;
                    return `Weather fetched for ${city}`;
                }
            } catch (e) {
                data.response = `Couldn't fetch weather. ${e.message}`;
            }
            break;
        }

        // ── News ──
        case 'get_world_news':
        case 'get_news': {
            try {
                const feeds = [
                    'https://feeds.bbci.co.uk/news/world/rss.xml',
                    'https://www.cnbc.com/id/100727362/device/rss/rss.html',
                    'https://rss.nytimes.com/services/xml/rss/nyt/World.xml',
                    'https://www.aljazeera.com/xml/rss/all.xml'
                ];
                const promises = feeds.map(async (url) => {
                    try {
                        const res = await fetch(url);
                        const xml = await res.text();
                        const titles = [...xml.matchAll(/<title>(?!<)(.+?)<\/title>/g)].slice(1, 4).map(m => m[1]);
                        return titles;
                    } catch(e) { return []; }
                });
                const results = await Promise.all(promises);
                const allTitles = results.flat().filter(t => t && t.length > 5).slice(0, 8);
                
                if (allTitles.length) {
                    data.response = `Global briefing ready. Top headlines include: ${allTitles.slice(0, 3).join('. ')}. That's the latest from the wire.`;
                    return `News fetched: ${allTitles.length} items from ${feeds.length} networks`;
                } else {
                    data.response = `No fresh news from the global grid right now.`;
                }
            } catch (e) {
                data.response = `News fetch failed. ${e.message}`;
            }
            break;
        }

        // ── OS Control ──
        case 'execute_system_command': {
            if (!target) break;
            const output = await SystemExecutor.runCommand(target);
            data.response = `System command executed. ${output ? 'It returned an output.' : ''}`;
            return `OS Exec: ${target} -> ${output}`;
        }
        
        // ── World Monitor ──
        case 'open_world_monitor':
            await SystemExecutor.openUrl('https://worldmonitor.app/');
            data.response = "Displaying the World Monitor on your primary screen now, sir.";
            return 'Opened World Monitor';
            
        // ── Web Fetch ──
        case 'fetch_url': {
             try {
                 const res = await fetch(target.startsWith('http') ? target : `https://${target}`);
                 const text = await res.text();
                 // Strip HTML roughly
                 const stripped = text.replace(/<[^>]*>?/gm, '').replace(/\s+/g, ' ').substring(0, 1000);
                 data.response = `I fetched the URL. The content begins: ${stripped}...`;
             } catch(e) {
                 data.response = `Failed to fetch URL: ${e.message}`;
             }
             return `Fetched URL: ${target}`;
        }
        
        // ── Utils ──
        case 'word_count': {
            if(!target) break;
            const words = target.split(/\s+/).filter(w => w.length > 0).length;
            const chars = target.length;
            data.response = `The text has ${words} words and ${chars} characters.`;
            return `Word count: ${words}`;
        }
        
        case 'format_json': {
            if (!target) break;
            try {
               const parsed = JSON.parse(target);
               data.response = "JSON formatted successfully.";
               console.log("[JSON FORMAT]\n", JSON.stringify(parsed, null, 2));
            } catch(e) {
               data.response = `Invalid JSON: ${e.message}`;
            }
            return `Formatted JSON`;
        }

        // ── Browser ──
        case 'open_url':
            await SystemExecutor.openUrl(target);
            break;
        case 'close_tab':
            await SystemExecutor.closeTab();
            break;

        // ── Personal Identity Orchestrator (PIO) ──
        case 'github_notifications':
            try {
                const ghResult = await PIOService.executeQuery('github');
                data.response = ghResult;
                return 'PIO: GitHub Notifications checked';
            } catch (err) {
                data.response = err.message;
                return `PIO Error: ${err.message}`;
            }

        case 'check_email':
            try {
                const emResult = await PIOService.executeQuery('email');
                data.response = emResult;
                return 'PIO: Email Checked';
            } catch (err) {
                data.response = err.message;
                return `PIO Error: ${err.message}`;
            }

        // ── Dexter: financial research agent ──
        case 'dexter_research': {
            const question = typeof target === 'string' && target.trim() ? target.trim() : data.response;
            data.response = await DexterService.ask(question);
            return 'Dexter: research complete';
        }
    }
    return '';
}

// ─────────────────────────────────────────
// EXPRESSION LAYER (Text-to-Speech)
// ─────────────────────────────────────────


app.post('/api/speak', async (req, res) => {
    try {
        let { text } = req.body;
        if (!text || typeof text !== 'string') return res.status(400).json({ error: "Invalid request" });
        if (!ELEVENLABS_API_KEY) return res.status(500).json({ error: "TTS key missing" });

        // Sanitize output prior to processing
        text = xss(text).trim();
        if (text.length > 500) text = text.substring(0, 500);

        // Get voice settings tuned to current personality mode
        const voiceSettings = Personality.current.voiceSettings;

        const ttsResponse = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`, {
            method: 'POST',
            headers: {
                'Accept': 'audio/mpeg',
                'xi-api-key': ELEVENLABS_API_KEY,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                text,
                model_id: "eleven_multilingual_v2",
                voice_settings: voiceSettings
            })
        });

        if (!ttsResponse.ok) throw new Error("ElevenLabs failure");

        const buffer = Buffer.from(await ttsResponse.arrayBuffer());
        res.set({ 'Content-Type': 'audio/mpeg', 'Content-Length': buffer.length });
        res.send(buffer);

    } catch (error) {
        console.error('TTS error:', error);
        res.status(500).send('Speech error');
    }
});

// ─────────────────────────────────────────
// SYSTEM STATUS ENDPOINT
// ─────────────────────────────────────────
app.get('/api/system-status', async (req, res) => {
    // CPU Usage (averaged across cores)
    const cpus = os.cpus();
    let totalIdle = 0, totalTick = 0;
    cpus.forEach(cpu => {
        for (const type in cpu.times) totalTick += cpu.times[type];
        totalIdle += cpu.times.idle;
    });
    const cpuPct = Math.round((1 - totalIdle / totalTick) * 100);

    // Memory
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;

    // Uptime
    const uptime = os.uptime();

    // Recent activity logs from HistoryManager
    let recentLogs = [];
    try {
        const history = HistoryManager.getForPrompt();
        recentLogs = history.slice(-6).map(h => `[${h.role}] ${h.content.substring(0, 80)}`);
    } catch { /* no logs */ }

    const hour = new Date().getHours();
    let liveInfo = `Time: ${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })} | `;
    liveInfo += `Platform: ${os.platform()} ${os.arch()} | `;
    liveInfo += `Hostname: ${os.hostname()} | `;
    liveInfo += hour >= 22 ? '🌙 Late night mode' : hour >= 6 ? '☀️ Active hours' : '🌙 Night hours';

    res.json({
        cpu: cpuPct,
        memory: { total: totalMem, free: freeMem, used: usedMem },
        uptime,
        recentLogs,
        liveInfo,
        personality: Personality.currentMode,
        spotify: spotify?.isAuthenticated() ? 'connected' : 'disconnected'
    });
});

// ─────────────────────────────────────────
// PROACTIVE CHECK ENDPOINT
// ─────────────────────────────────────────
app.post('/api/proactive-check', async (req, res) => {
    let { context } = req.body; // e.g., { event: 'app_opened', app: 'youtube' }
    
    // Validate and sanitize the context payload
    if (!context || typeof context !== 'object') {
        return res.status(400).json({ error: 'Invalid context payload' });
    }
    const safeContext = JSON.stringify(context, (key, value) => 
        typeof value === 'string' ? xss(value) : value
    );
    
    const personalityMode = Personality.current;

    const proactivePrompt = `You are TONY in ${personalityMode.name} mode. Generate a SHORT proactive spoken response (1 sentence max) for this event:
${safeContext}
Be helpful and offer to assist. Return ONLY the spoken text, nothing else.`;

    try {
        const result = await cluster.getConsensusResponse(proactivePrompt, [], 'proactive trigger');
        res.json({ speech: typeof result === 'string' ? result : result.response || 'Need anything else?' });
    } catch {
        res.json({ speech: 'Need anything else?' });
    }
});

app.listen(PORT, () => {
    console.log(`\n🤖 TONY Active at http://localhost:${PORT}`);
    ProactiveEngine.start();
    if (spotify) {
        if (!spotify.isAuthenticated()) console.log(`🎵 Spotify: Go to http://localhost:${PORT}/auth/spotify to connect`);
        else console.log(`🎵 Spotify: Connected ✅`);
    } else {
        console.log(`🎵 Spotify: Add SPOTIFY_CLIENT_ID + SPOTIFY_CLIENT_SECRET to .env to enable`);
    }
});
