<div align="center">

# 🧠 T.O.N.Y.

### **Tactical Omniscience Network Yield**

*A JARVIS-inspired AI voice assistant that thinks, speaks, and acts.*

[![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![Groq](https://img.shields.io/badge/Groq-LLaMA_3.3-F55036?style=for-the-badge&logo=meta&logoColor=white)](https://groq.com/)
[![ElevenLabs](https://img.shields.io/badge/ElevenLabs-Voice_AI-000000?style=for-the-badge)](https://elevenlabs.io/)
[![Spotify](https://img.shields.io/badge/Spotify-API-1DB954?style=for-the-badge&logo=spotify&logoColor=white)](https://developer.spotify.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](LICENSE)

<br/>

<img src="https://readme-typing-svg.herokuapp.com?font=Fira+Code&weight=600&size=22&pause=1000&color=00D4FF&center=true&vCenter=true&width=600&lines=Voice-Controlled+AI+Assistant;Multi-Agent+Brain+Orchestration;Autonomous+Task+Workflows;Spotify+%2B+System+%2B+Web+Control;Built+for+One+User.+Built+to+be+Legendary." alt="Typing SVG" />

</div>

---

## 🔥 What is TONY?

**TONY** is a full-stack, voice-controlled AI assistant built from scratch — not a wrapper around ChatGPT, not a Siri clone. It's a custom intelligence layer powered by **Groq's blazing-fast LLaMA 3.3 inference**, **ElevenLabs voice synthesis**, and a modular architecture designed for one purpose: **to be the most capable personal AI on a local machine.**

TONY listens, thinks, speaks, and *acts* — opening apps, controlling Spotify across devices, executing system commands, fetching live news, storing persistent memory, and autonomously chaining multi-step workflows.

> *Think JARVIS. But real. And running on your laptop.*

---

## ⚡ Features

### 🧠 Multi-Agent Brain
- **Adaptive Routing** — Complexity analysis routes queries to the right model (fast 8B for quick tasks, deep 70B for complex reasoning)
- **Autonomous Agent Engine** — ReAct (Reason → Act → Reflect) loop for multi-step workflows with up to 5 iterations
- **Contextual Memory** — Persistent fact storage & fuzzy recall ("What's my name?", "Where do I work?")
- **Conversation History** — Full context window with pronoun resolution ("Open *it*", "Play *that song*")

### 🗣️ Voice & Personality
- **ElevenLabs TTS** — Natural speech synthesis with tunable voice parameters
- **3 Personality Modes:**
  - `JARVIS` — Warm, witty, conversational (default)
  - `F.R.I.D.A.Y.` — Military-grade precision, zero filler
  - `ULTRON` — Dry, sharp, dripping with sarcasm
- **Adaptive Humor** — Detects repeated commands and rapid-fire inputs, reacts contextually

### 🎵 Spotify Deep Integration
- Full **Spotify Web API** control — play, pause, skip, volume, search
- **Multi-device management** — "Play on my phone", "Switch to laptop"
- **Smart device dashboard** with set-default and transfer controls
- Graceful fallback to media keys when API is unavailable

### 🖥️ System Control
- **App launcher** — Open/close any Windows application by name
- **PowerShell execution** — Direct OS-level commands (with safety guards)
- **System volume** — Up, down, mute via media key simulation
- **Browser control** — Open URLs, close tabs

### 🌐 Live Intelligence
- **Weather** — Real-time weather data for any city via wttr.in
- **Global News** — Aggregated headlines from BBC, CNBC, NYT, Al Jazeera
- **Web Scraping** — Fetch and analyze any URL's content
- **GitHub Integration** — Check notifications and pull requests via PIO

### 🛡️ Security
- **Helmet** — Secure HTTP headers out of the box
- **Rate Limiting** — Global + per-route rate limiters
- **XSS Sanitization** — All user input is sanitized
- **Financial Airgap** — Hard-coded refusal of any banking, crypto, or payment-related requests
- **Payload Limits** — Strict 10KB JSON body cap

### 🌍 Language Support
- Full **Hindi & Hinglish** understanding — "Bhai Spotify khol do", "Agla gaana laga", "Mausam kaisa hai?"

---

## 🏗️ Architecture

```
┌──────────────────────────────────────────────────────┐
│                  TONY – System Architecture           │
├──────────────────────────────────────────────────────┤
│                                                      │
│   🎤 Voice Input ──► Speech Recognition (Browser)    │
│         │                                            │
│         ▼                                            │
│   ┌──────────┐    ┌──────────────────────────────┐   │
│   │  Express  │───►│   Brain Orchestrator          │  │
│   │  Server   │    │  ┌─────────┐  ┌───────────┐  │  │
│   │ (3001)    │    │  │Fast 8B  │  │ Deep 70B  │  │  │
│   └──────────┘    │  │ Agent   │  │  Agent    │  │  │
│         │          │  └─────────┘  └───────────┘  │  │
│         │          └──────────────────────────────┘   │
│         │                     │                       │
│         ▼                     ▼                       │
│   ┌──────────┐    ┌──────────────────────────────┐   │
│   │Intent    │    │   Autonomous Agent            │   │
│   │Executor  │    │   (ReAct Loop × 5)            │   │
│   └──────────┘    └──────────────────────────────┘   │
│         │                                            │
│    ┌────┴────┬──────────┬──────────┬────────┐        │
│    ▼         ▼          ▼          ▼        ▼        │
│ Spotify  System    History     PIO      Proactive    │
│ Control  Executor  Manager   Service    Engine       │
│                                                      │
│   🔊 ElevenLabs TTS ──► Speaker                      │
└──────────────────────────────────────────────────────┘
```

---

## 🚀 Quick Start

### Prerequisites

- **Node.js** 18+
- **Groq API Key** — [Get one free](https://console.groq.com/)
- **ElevenLabs API Key** — [Sign up](https://elevenlabs.io/) (for voice output)
- **Spotify Developer App** — [Create one](https://developer.spotify.com/dashboard) (optional, for music control)

### Installation

```bash
# Clone the repository
git clone https://github.com/SACHHISTRAJDEEPBEDWAL/T.O.N.Y.git
cd T.O.N.Y

# Install dependencies
cd server
npm install

# Configure environment
cp .env.example .env
# Edit .env with your API keys
```

### Configuration

```env
PORT=3001
GROQ_API_KEY=your_groq_key
ELEVENLABS_API_KEY=your_elevenlabs_key
ELEVENLABS_VOICE_ID=pNInz6obpgDQGcFmaJgB
SPOTIFY_CLIENT_ID=your_spotify_client_id
SPOTIFY_CLIENT_SECRET=your_spotify_client_secret
SPOTIFY_REDIRECT_URI=http://127.0.0.1:3001/auth/spotify/callback
GITHUB_TOKEN=your_github_personal_access_token
```

Only `GROQ_API_KEY` is required. Without ElevenLabs, TONY speaks with your browser's built-in voice; without Spotify, music commands fall back to media keys. Spotify no longer accepts `localhost` redirect URIs, so register the `127.0.0.1` one above in your Spotify dashboard.

Your chat history, memory and Spotify tokens are saved in `server/data/`. That folder is git-ignored, so none of it ends up on GitHub.

### Run

```bash
npm start
# or
node server.js
```

Navigate to `http://localhost:3001` — TONY is live.

---

## 📞 Call System

TONY can ring your phone. A GitHub Actions workflow checks all your repos every 10 minutes and calls you when a build or deploy fails, when an issue gets the `urgent` label, or when an urgent email reaches Gmail. You can also trigger a call by hand from the Actions tab, or from TONY itself with one API request. It uses Twilio, and if you miss the call it rings once more.

Setup and costs are in [`callsystem/README.md`](callsystem/README.md).

---

## 🗣️ Voice Commands

| Category | Example Commands |
|----------|-----------------|
| **Music** | "Play Shape of You on my phone", "Next track", "Volume 60" |
| **Apps** | "Open Chrome", "Close Notepad" |
| **Web** | "Search for Node.js tutorials", "Open YouTube" |
| **Memory** | "My name is Ricky", "What's my name?", "Remember I like pizza" |
| **Weather** | "What's the weather in Delhi?", "Mausam kaisa hai?" |
| **News** | "What's in the news?", "Global briefing" |
| **System** | "Show system status", "Run ipconfig" |
| **Personality** | "Switch to sarcastic mode", "FRIDAY mode", "Be more casual" |
| **Notes** | "Create a note about the meeting", "Save this idea" |
| **Hindi** | "Bhai Spotify khol do", "Agla gaana laga", "Awaaz badhao" |

---

## 📁 Project Structure

```
T.O.N.Y/
├── .github/workflows/       # Call system: tony-call.yml, tony-watch.yml
├── callsystem/              # call.py (Twilio), watch.py (repo + Gmail checks)
├── public/                  # Frontend
│   ├── index.html           # Main UI
│   ├── app.js               # Client-side logic & voice input
│   └── styles.css           # UI styling
├── server/
│   ├── server.js             # Express server & intent routing
│   ├── providers/
│   │   ├── BaseProvider.js       # Shared provider interface
│   │   ├── GroqProvider.js       # Groq LLM integration
│   │   └── AnthropicProvider.js  # Claude provider
│   └── services/
│       ├── BrainOrchestrator.js   # Multi-agent brain routing
│       ├── AutonomousAgent.js     # ReAct autonomous workflows
│       ├── HistoryManager.js      # Conversation & memory persistence
│       ├── SpotifyController.js   # Full Spotify Web API controller
│       ├── SystemExecutor.js      # OS-level command execution
│       ├── PIOService.js          # Personal Identity Orchestrator
│       └── ProactiveEngine.js     # Proactive monitoring engine
│   └── .env.example
└── .gitignore
```

---

## 🧬 Tech Stack

| Layer | Technology |
|-------|-----------|
| **Runtime** | Node.js 18+ (ES Modules) |
| **Server** | Express.js |
| **LLM Inference** | Groq Cloud (LLaMA 3.3 70B + LLaMA 3 8B) |
| **Voice Synthesis** | ElevenLabs API |
| **Speech Recognition** | Web Speech API (browser-native) |
| **Music Control** | Spotify Web API + OAuth 2.0 |
| **Security** | Helmet, express-rate-limit, xss |
| **Frontend** | Vanilla HTML/CSS/JS |
| **Alerts** | GitHub Actions + Twilio Voice (Python, standard library only) |

---

## 🛣️ Roadmap

- [x] Multi-agent brain with adaptive routing
- [x] 3 personality modes (JARVIS / FRIDAY / ULTRON)
- [x] Spotify deep integration with multi-device support
- [x] Autonomous ReAct workflow engine
- [x] Persistent memory & conversation context
- [x] Hindi/Hinglish language support
- [x] Personal Identity Orchestrator (GitHub, Email)
- [x] Phone-call alerts for failed builds, deploys and urgent email
- [ ] Multimodal vision input
- [ ] Wake-word detection ("Hey TONY")
- [ ] Plugin system for third-party integrations
- [ ] Mobile companion app

---

## ⚠️ Disclaimer

TONY is a **personal project** built for local use. It can execute system commands and interact with OS-level processes. Use responsibly. The financial airgap is intentional and by design — TONY will **never** access banking, payment, or crypto services.

---

<div align="center">

**Built with obsession by Ricky.**

*"I am T.O.N.Y. — and I don't do small talk."*

</div>
