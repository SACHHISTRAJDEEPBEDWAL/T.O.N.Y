import { animate, stagger, spring } from "https://cdn.jsdelivr.net/npm/motion@11.11.13/+esm";

// ═══════════════════════════════════════════════════════
// DOM REFERENCES
// ═══════════════════════════════════════════════════════
const DOM = {
    arcReactor: document.body,
    statusText: document.getElementById('core-state-text'),
    transcriptPanel: document.getElementById('transcript-panel'),
    transcriptText: document.getElementById('transcript-text'),
    responsePanel: document.getElementById('response-panel'),
    responseText: document.getElementById('response-text'),
    thinkingPanel: document.getElementById('thinking-panel'),
    awarenessPanel: document.getElementById('awareness-panel'),
    awarenessText: document.getElementById('awareness-text'),
    awarenessBarFill: document.getElementById('awareness-bar-fill'),
    micBtn: document.getElementById('mic-btn'),
    micBtnLabel: document.getElementById('mic-btn-label'),
    langBtn: document.getElementById('lang-btn'),
    langFlag: document.getElementById('lang-flag'),
    langName: document.getElementById('lang-name'),
    wakeIndicator: document.getElementById('wake-indicator'),
    waveform: document.getElementById('waveform'),
    audioPlayer: document.getElementById('tts-audio-player'),
    emberCanvas: document.getElementById('ember-canvas'),
    personalityBtn: document.getElementById('personality-btn'),
    personalityIcon: document.getElementById('personality-icon'),
    personalityName: document.getElementById('personality-name'),
    convModeBtn: document.getElementById('conv-mode-btn'),
    convModeLabel: document.getElementById('conv-mode-label'),
    tagline: document.getElementById('tagline'),
    bootPanel: document.getElementById('boot-panel'),
    bootLog: document.getElementById('boot-log'),
    bootProgressFill: document.getElementById('boot-progress-fill'),
    reactorCore: document.getElementById('reactor-core'),
    holoDashboard: document.getElementById('holo-dashboard'),
    holoClose: document.getElementById('holo-close'),
};

// ═══════════════════════════════════════════════════════
// MEMORY
// ═══════════════════════════════════════════════════════
const Memory = {
    store: (key, value) => localStorage.setItem(`tony_memory_${key}`, value),
    recall: (key) => localStorage.getItem(`tony_memory_${key}`),
    getAll: () => {
        let mems = {};
        for (let i = 0; i < localStorage.length; i++) {
            let k = localStorage.key(i);
            if (k.startsWith('tony_memory_')) mems[k.replace('tony_memory_', '')] = localStorage.getItem(k);
        }
        return mems;
    }
};

// ═══════════════════════════════════════════════════════
// PERSONALITY MODES
// ═══════════════════════════════════════════════════════
const PersonalityUI = {
    modes: [
        { key: 'casual',       name: 'JARVIS',      icon: '🤖', color: '#00e5ff' },
        { key: 'professional', name: 'F.R.I.D.A.Y.', icon: '🎯', color: '#4fc3f7' },
        { key: 'sarcastic',    name: 'ULTRON',      icon: '😈', color: '#ff5252' },
    ],
    currentIndex: 0,
    get current() { return this.modes[this.currentIndex]; },

    async cycle() {
        this.currentIndex = (this.currentIndex + 1) % this.modes.length;
        const mode = this.current;
        DOM.personalityIcon.textContent = mode.icon;
        DOM.personalityName.textContent = mode.name;
        animate(DOM.personalityBtn, { scale: [1.15, 1] }, { type: "spring", stiffness: 400 });
        try {
            await fetch('/api/personality', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode: mode.key })
            });
        } catch (e) { console.warn('[Personality] Sync failed:', e); }
        DOM.statusText.textContent = `MODE: ${mode.name}`;
        setTimeout(() => {
            if (!AppState.isActivated && !AppState.isThinking && !AppState.isListening) DOM.statusText.textContent = 'STANDBY';
        }, 2000);
        return mode;
    },

    syncToMode(modeKey) {
        const idx = this.modes.findIndex(m => m.key === modeKey);
        if (idx >= 0) {
            this.currentIndex = idx;
            const mode = this.current;
            DOM.personalityIcon.textContent = mode.icon;
            DOM.personalityName.textContent = mode.name;
            animate(DOM.personalityBtn, { scale: [1.3, 1] }, { type: "spring", stiffness: 300 });
        }
    }
};

// ═══════════════════════════════════════════════════════
// CINEMATIC EMBERS (Background Particles)
// ═══════════════════════════════════════════════════════
const Embers = {
    particles: [],
    canvas: null,
    ctx: null,
    active: false,
    color: '#00e5ff',

    init: () => {
        Embers.canvas = DOM.emberCanvas;
        Embers.ctx = Embers.canvas.getContext('2d');
        Embers.resize();
        window.addEventListener('resize', Embers.resize);
        Embers.active = true;
        Embers.animate();
    },

    resize: () => {
        Embers.canvas.width = window.innerWidth;
        Embers.canvas.height = window.innerHeight;
    },

    spawn: () => {
        if (Embers.particles.length > 60) return;
        Embers.particles.push({
            x: Math.random() * Embers.canvas.width,
            y: Embers.canvas.height + 10,
            size: Math.random() * 2 + 0.5,
            speedY: Math.random() * -1.2 - 0.3,
            speedX: Math.random() * 1.5 - 0.75,
            opacity: Math.random() * 0.4 + 0.1,
            life: 1.0
        });
    },

    animate: () => {
        if (!Embers.active) return;
        Embers.ctx.clearRect(0, 0, Embers.canvas.width, Embers.canvas.height);
        if (Math.random() < 0.25) Embers.spawn();

        Embers.particles.forEach((p, i) => {
            p.y += p.speedY;
            p.x += p.speedX;
            p.life -= 0.004;
            Embers.ctx.beginPath();
            Embers.ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            Embers.ctx.fillStyle = Embers.color + Math.floor(p.life * 255).toString(16).padStart(2, '0');
            Embers.ctx.fill();
            if (p.life <= 0) Embers.particles.splice(i, 1);
        });
        requestAnimationFrame(Embers.animate);
    },

    setMood: (state) => {
        const colors = { speaking: '#ff3e3e', thinking: '#a855f7', listening: '#00ff88', standby: '#0077cc', executing: '#ffaa00' };
        Embers.color = colors[state] || '#00e5ff';
    }
};

// ═══════════════════════════════════════════════════════
// ANIMATIONS
// ═══════════════════════════════════════════════════════
const Animations = {
    init: () => {
        Embers.init();
        animate(
            ".interaction-card",
            { y: [80, 0], opacity: [0, 1], scale: [0.96, 1] },
            { duration: 1, type: "spring", bounce: 0.35, delay: 0.3 }
        );
        animate(
            ".arc-reactor-container",
            { y: [40, 0], opacity: [0, 1], scale: [0.8, 1] },
            { duration: 1.2, type: "spring", bounce: 0.4, delay: 0.1 }
        );

        const SPRING_CONFIG = { type: "spring", stiffness: 400, damping: 15 };
        document.querySelectorAll('.mic-button').forEach(btn => {
            btn.addEventListener('mouseenter', () => animate(btn, { scale: 1.06, y: -2 }, SPRING_CONFIG));
            btn.addEventListener('mouseleave', () => animate(btn, { scale: 1, y: 0 }, SPRING_CONFIG));
        });
    },

    setState: (state) => {
        DOM.arcReactor.classList.remove('state-idle', 'state-standby', 'state-listening', 'state-thinking', 'state-speaking', 'state-executing');
        DOM.arcReactor.classList.add(`state-${state}`);

        const statusMap = {
            'idle': 'IDLE', 'standby': 'STANDBY', 'listening': 'LISTENING...',
            'thinking': 'PROCESSING...', 'speaking': 'SPEAKING', 'executing': 'EXECUTING...',
        };
        DOM.statusText.textContent = statusMap[state] || state.toUpperCase();
        Embers.setMood(state);
        animate(".status-dot", { scale: [1.8, 1] }, { type: "spring", stiffness: 400 });

        DOM.awarenessPanel.classList.toggle('hidden', state === 'listening' || state === 'thinking' || state === 'speaking');
        DOM.thinkingPanel.classList.toggle('hidden', state !== 'thinking');
        DOM.transcriptPanel.classList.toggle('hidden', state !== 'listening');

        if (state === 'speaking') {
            DOM.waveform.classList.remove('hidden');
            animate(".waveform .bar", { scaleY: [0.2, 1, 0.4, 0.8, 0.3] }, { repeat: Infinity, duration: 1, delay: stagger(0.1), ease: "easeInOut" });
        } else {
            DOM.waveform.classList.add('hidden');
            animate(".waveform .bar", { scaleY: 1 });
        }

        if (state === 'thinking') {
            animate(DOM.thinkingPanel, { opacity: [0, 1], x: [-10, 0] }, { duration: 0.4, type: "spring" });
        }
    }
};

// ═══════════════════════════════════════════════════════
// MULTI-LANGUAGE SUPPORT
// ═══════════════════════════════════════════════════════
const Languages = {
    available: [
        { code: 'en-IN', name: 'Auto (Eng/Hin)', flag: '🌐' },
        { code: 'hi-IN', name: 'Hindi (Pure)', flag: '🇮🇳' },
        { code: 'en-US', name: 'English (US)', flag: '🇺🇸' },
        { code: 'bn-IN', name: 'Bengali',  flag: '🇮🇳' },
        { code: 'ta-IN', name: 'Tamil',    flag: '🇮🇳' },
        { code: 'te-IN', name: 'Telugu',   flag: '🇮🇳' },
        { code: 'mr-IN', name: 'Marathi',  flag: '🇮🇳' },
        { code: 'gu-IN', name: 'Gujarati', flag: '🇮🇳' },
        { code: 'kn-IN', name: 'Kannada',  flag: '🇮🇳' },
        { code: 'ml-IN', name: 'Malayalam',flag: '🇮🇳' },
        { code: 'pa-IN', name: 'Punjabi',  flag: '🇮🇳' },
        { code: 'ur-IN', name: 'Urdu',     flag: '🇮🇳' },
        { code: 'es-ES', name: 'Spanish',  flag: '🇪🇸' },
        { code: 'fr-FR', name: 'French',   flag: '🇫🇷' },
        { code: 'de-DE', name: 'German',   flag: '🇩🇪' },
        { code: 'ja-JP', name: 'Japanese', flag: '🇯🇵' },
        { code: 'ko-KR', name: 'Korean',   flag: '🇰🇷' },
        { code: 'zh-CN', name: 'Chinese',  flag: '🇨🇳' },
        { code: 'ar-SA', name: 'Arabic',   flag: '🇸🇦' },
        { code: 'pt-BR', name: 'Portuguese', flag: '🇧🇷' },
        { code: 'ru-RU', name: 'Russian',  flag: '🇷🇺' },
    ],
    currentIndex: 0,
    get current() { return this.available[this.currentIndex]; },
    cycle() {
        this.currentIndex = (this.currentIndex + 1) % this.available.length;
        return this.current;
    },
    getCode() { return this.current.code; }
};

// ═══════════════════════════════════════════════════════
// SYSTEM STATE
// ═══════════════════════════════════════════════════════
const AppState = {
    isListening: false,
    isThinking: false,
    isActivated: false,
    lastActivity: Date.now(),
    wakeWordEnabled: true,
    conversationMode: false,
    sessionStart: Date.now(),
    lastIntent: null,
    commandCount: 0,
    visionBase64: null
};


// ═══════════════════════════════════════════════════════
// PROACTIVE AWARENESS ENGINE
// ═══════════════════════════════════════════════════════
const Awareness = {
    messages: [
        "Standing by. Say \"Hey Tony\" to activate.",
        "All systems nominal. Awaiting your command.",
        "Monitoring environment. Ready when you are.",
        "Cognitive systems online. Voice link active.",
        "I'm here if you need anything, Ricky.",
        "Spotify, apps, web — just say the word.",
        "Neural pathways idle. Efficiency at 100%.",
        "Background processes running smoothly.",
    ],
    currentIndex: 0,
    proactiveTimer: null,
    sessionTimer: null,

    init: () => {
        Awareness.cycle();
        Awareness.startProactiveTimer();
        Awareness.startSessionTracker();
    },

    cycle: () => {
        if (AppState.isActivated || AppState.isThinking) return;
        const msg = Awareness.messages[Awareness.currentIndex % Awareness.messages.length];
        Awareness.currentIndex++;
        DOM.awarenessText.textContent = msg;
        animate(DOM.awarenessText, { opacity: [0, 1], y: [4, 0] }, { duration: 0.4 });
        if (DOM.awarenessBarFill) {
            const progress = ((Awareness.currentIndex % Awareness.messages.length) / Awareness.messages.length) * 100;
            DOM.awarenessBarFill.style.width = `${progress}%`;
        }
        setTimeout(Awareness.cycle, 8000);
    },

    startProactiveTimer: () => {
        Awareness.proactiveTimer = setInterval(() => {
            const inactiveMs = Date.now() - AppState.lastActivity;
            if (inactiveMs > 120_000 && !AppState.isActivated && !AppState.isThinking) {
                const prompts = [
                    "You've been quiet. Need anything?",
                    "Still here. Want me to play some music?",
                    "Idle for a while. Let me know if you need help.",
                ];
                DOM.awarenessText.textContent = prompts[Math.floor(Math.random() * prompts.length)];
                animate(DOM.awarenessText, { opacity: [0, 1], scale: [0.96, 1] }, { duration: 0.5 });
                DOM.statusText.textContent = "NUDGE";
                setTimeout(() => {
                    if (!AppState.isActivated && !AppState.isThinking) DOM.statusText.textContent = "STANDBY";
                }, 3000);
            }
        }, 60_000);
    },

    // Session-based proactive behavior
    startSessionTracker: () => {
        Awareness.sessionTimer = setInterval(() => {
            if (AppState.isActivated || AppState.isThinking) return;

            const sessionMinutes = Math.floor((Date.now() - AppState.sessionStart) / 60000);
            const hour = new Date().getHours();

            // Late night nudge (after 11 PM, > 30 min active)
            if (hour >= 23 && sessionMinutes > 30 && !AppState._lateNightNudged) {
                AppState._lateNightNudged = true;
                proactiveSpeak("It's getting late, Ricky. You've been active for " + sessionMinutes + " minutes. Want me to queue a chill playlist?");
            }

            // 2-hour session milestone
            if (sessionMinutes >= 120 && !AppState._sessionMilestone) {
                AppState._sessionMilestone = true;
                proactiveSpeak("You've been going strong for 2 hours. Impressive. Maybe take a quick break?");
            }
        }, 5 * 60_000); // Check every 5 minutes
    },

    resetActivity: () => { AppState.lastActivity = Date.now(); }
};

// ═══════════════════════════════════════════════════════
// PROACTIVE SPEECH (TONY speaks without being asked)
// ═══════════════════════════════════════════════════════
async function proactiveSpeak(text) {
    if (AppState.isThinking || AppState.isActivated || AppState.isListening) return;
    Awareness.resetActivity();

    DOM.awarenessPanel.classList.add('hidden');
    DOM.responsePanel.classList.remove('hidden');
    DOM.responseText.textContent = text;
    Animations.setState('speaking');

    try {
        const res = await fetch('/api/speak', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        });
        if (res.ok) {
            const blob = await res.blob();
            DOM.audioPlayer.src = URL.createObjectURL(blob);
            DOM.audioPlayer.onended = () => {
                Animations.setState('standby');
                DOM.awarenessPanel.classList.remove('hidden');
                setTimeout(() => DOM.responsePanel.classList.add('hidden'), 2500);
            };
            DOM.audioPlayer.play();
        }
    } catch {
        // Silent fallback — just show text
        setTimeout(() => {
            Animations.setState('standby');
            DOM.awarenessPanel.classList.remove('hidden');
            setTimeout(() => DOM.responsePanel.classList.add('hidden'), 3000);
        }, 3000);
    }
}

// ═══════════════════════════════════════════════════════
// HOLOGRAPHIC DASHBOARD
// ═══════════════════════════════════════════════════════
const Dashboard = {
    interval: null,

    show: async () => {
        DOM.holoDashboard.classList.remove('hidden');
        await Dashboard.refresh();
        Dashboard.interval = setInterval(Dashboard.refresh, 3000);
    },

    hide: () => {
        DOM.holoDashboard.classList.add('hidden');
        if (Dashboard.interval) { clearInterval(Dashboard.interval); Dashboard.interval = null; }
    },

    refresh: async () => {
        try {
            const res = await fetch('/api/system-status');
            const data = await res.json();

            document.getElementById('metric-cpu').textContent = data.cpu + '%';
            document.getElementById('cpu-bar-fill').style.width = data.cpu + '%';

            const memUsed = (data.memory.used / 1024 / 1024 / 1024).toFixed(1);
            const memTotal = (data.memory.total / 1024 / 1024 / 1024).toFixed(1);
            const memPct = ((data.memory.used / data.memory.total) * 100).toFixed(0);
            document.getElementById('metric-memory').textContent = `${memUsed} / ${memTotal} GB`;
            document.getElementById('mem-bar-fill').style.width = memPct + '%';

            const hours = Math.floor(data.uptime / 3600);
            const mins = Math.floor((data.uptime % 3600) / 60);
            document.getElementById('metric-uptime').textContent = `${hours}h ${mins}m`;

            const sessionMins = Math.floor((Date.now() - AppState.sessionStart) / 60000);
            document.getElementById('metric-session').textContent = `${sessionMins}m`;

            if (data.recentLogs && data.recentLogs.length) {
                document.getElementById('holo-log-content').innerHTML = data.recentLogs.map(l => `<div style="color:${l.startsWith('[Error]') ? 'var(--accent-red)' : 'var(--text-secondary)'}">${l}</div>`).join('');
            }

            if (data.liveInfo) {
                document.getElementById('holo-info-content').textContent = data.liveInfo;
            }
        } catch (e) {
            console.warn('[Dashboard] Refresh failed:', e);
        }
    }
};

if (DOM.holoClose) DOM.holoClose.addEventListener('click', () => Dashboard.hide());

// ═══════════════════════════════════════════════════════
// WAKE WORD DETECTION ("Hey Tony")
// ═══════════════════════════════════════════════════════
let wakeRecognition = null;
let wakeLangCycle = ['en-IN'];
let wakeLangIndex = 0;

function initWakeWordListener() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    wakeRecognition = new SpeechRecognition();
    wakeRecognition.continuous = true;
    wakeRecognition.interimResults = true;
    wakeRecognition.lang = wakeLangCycle[wakeLangIndex];

    wakeRecognition.onresult = (event) => {
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            const transcript = event.results[i][0].transcript.toLowerCase().trim();
            const wakeWords = [
                'hey tony', 'a tony', 'he tony', 'hey toni', 'tony', 'hey tany', 'a toni', 'heyy tony',
                'हे टोनी', 'टोनी', 'ए टोनी', 'हेय टोनी', 'hey टोनी', 'ऐ टोनी',
                'ae tony', 'aye tony', 'oye tony', 'oi tony'
            ];
            const isWakeWord = wakeWords.some(w => transcript.includes(w));

            if (isWakeWord && !AppState.isActivated && event.results[i].isFinal) {
                activateTony();
                return;
            }

            if (AppState.isActivated && event.results[i].isFinal) {
                const command = transcript
                    .replace(/hey tony/gi, '').replace(/tony/gi, '')
                    .replace(/हे टोनी/gi, '').replace(/टोनी/gi, '')
                    .trim();
                if (command.length > 1) {
                    wakeRecognition.stop();
                    processUserInput(command);
                    return;
                }
            }
        }
    };

    wakeRecognition.onend = () => {
        if (AppState.wakeWordEnabled && !AppState.isThinking) {
            wakeLangIndex = (wakeLangIndex + 1) % wakeLangCycle.length;
            setTimeout(() => {
                try {
                    if (AppState.wakeWordEnabled && !AppState.isThinking) {
                        wakeRecognition.lang = wakeLangCycle[wakeLangIndex];
                        wakeRecognition.start();
                    }
                } catch (e) { /* ignore */ }
            }, 300);
        }
    };

    wakeRecognition.onerror = (event) => {
        if (event.error !== 'no-speech' && event.error !== 'aborted') {
            console.warn('[Wake] Error:', event.error);
        }
    };

    try {
        wakeRecognition.start();
        DOM.wakeIndicator.classList.add('active');
    } catch (e) {
        console.error('[Wake] Could not start:', e);
    }
}

function activateTony() {
    AppState.isActivated = true;
    Awareness.resetActivity();
    Animations.setState('listening');
    DOM.micBtn.classList.add('recording');
    DOM.micBtnLabel.textContent = 'Listening...';
    DOM.transcriptPanel.classList.remove('hidden');
    DOM.transcriptText.textContent = '"..."';
    DOM.responsePanel.classList.add('hidden');
    DOM.awarenessPanel.classList.add('hidden');

    // Activation beep
    try {
        const ctx = new AudioContext();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.25);
    } catch (e) { /* no audio context */ }

    setTimeout(() => {
        if (AppState.isActivated && !AppState.isThinking) deactivateTony();
    }, 8000);
}

function deactivateTony() {
    AppState.isActivated = false;
    DOM.micBtn.classList.remove('recording');
    DOM.micBtnLabel.textContent = 'Say "Hey Tony"';
    Animations.setState('standby');
    DOM.transcriptPanel.classList.add('hidden');
    DOM.awarenessPanel.classList.remove('hidden');
}

// ═══════════════════════════════════════════════════════
// MANUAL MIC BUTTON
// ═══════════════════════════════════════════════════════
let manualRecognition = null;

function initManualRecognition() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    manualRecognition = new SpeechRecognition();
    manualRecognition.continuous = true;
    manualRecognition.interimResults = true;
    manualRecognition.lang = Languages.getCode();

    manualRecognition.onstart = () => {
        AppState.isListening = true;
        DOM.micBtn.classList.add('recording');
        DOM.micBtnLabel.textContent = 'Listening...';
        Animations.setState('listening');
        DOM.transcriptPanel.classList.remove('hidden');
        DOM.responsePanel.classList.add('hidden');
        DOM.awarenessPanel.classList.add('hidden');
    };

    manualRecognition.onend = () => {
        AppState.isListening = false;
        DOM.micBtn.classList.remove('recording');
        DOM.micBtnLabel.textContent = 'Say "Hey Tony"';
        if (!AppState.isThinking) {
            Animations.setState('standby');
            setTimeout(() => {
                if (!AppState.isListening && !AppState.isThinking) {
                    DOM.transcriptPanel.classList.add('hidden');
                    DOM.awarenessPanel.classList.remove('hidden');
                }
            }, 3000);
        }
    };

    manualRecognition.onerror = (event) => {
        if (event.error === 'no-speech') DOM.transcriptText.textContent = '"..."';
    };

    manualRecognition.onresult = (event) => {
        let finalTranscript = '';
        let interimTranscript = '';
        for (let i = event.resultIndex; i < event.results.length; ++i) {
            if (event.results[i].isFinal) finalTranscript += event.results[i][0].transcript;
            else interimTranscript += event.results[i][0].transcript;
        }
        DOM.transcriptText.textContent = `"${finalTranscript || interimTranscript}"`;
        if (finalTranscript.trim().length > 0) {
            manualRecognition.stop();
            processUserInput(finalTranscript.trim());
        }
    };
}

DOM.micBtn.addEventListener('click', () => {
    Awareness.resetActivity();
    if (wakeRecognition) {
        AppState.wakeWordEnabled = false;
        try { wakeRecognition.stop(); } catch (e) {}
    }
    if (!manualRecognition) initManualRecognition();
    if (AppState.isListening) { manualRecognition.stop(); }
    else {
        if (DOM.audioPlayer) DOM.audioPlayer.pause();
        try { manualRecognition.start(); } catch (e) {}
    }
    setTimeout(() => { AppState.wakeWordEnabled = true; }, 500);
});

// Language toggle
DOM.langBtn.addEventListener('click', () => {
    const lang = Languages.cycle();
    DOM.langFlag.textContent = lang.flag;
    DOM.langName.textContent = lang.name;
    if (manualRecognition) { try { manualRecognition.stop(); } catch (e) {} manualRecognition = null; }
    initManualRecognition();
    DOM.statusText.textContent = `LANG: ${lang.name}`;
    animate(DOM.langBtn, { scale: [1.15, 1] }, { type: "spring", stiffness: 400 });
    setTimeout(() => {
        if (!AppState.isActivated && !AppState.isThinking && !AppState.isListening) DOM.statusText.textContent = 'STANDBY';
    }, 1500);
});

// ═══════════════════════════════════════════════════════
// CONVERSATION MODE (auto-listen after TONY speaks)
// ═══════════════════════════════════════════════════════
DOM.convModeBtn.addEventListener('click', () => {
    AppState.conversationMode = !AppState.conversationMode;
    DOM.convModeLabel.textContent = AppState.conversationMode ? 'Conv: ON' : 'Conv: OFF';
    DOM.convModeBtn.classList.toggle('active', AppState.conversationMode);
    animate(DOM.convModeBtn, { scale: [1.15, 1] }, { type: "spring", stiffness: 400 });
    DOM.statusText.textContent = AppState.conversationMode ? 'CONVERSATION MODE' : 'STANDBY';
    setTimeout(() => {
        if (!AppState.isActivated && !AppState.isThinking) DOM.statusText.textContent = 'STANDBY';
    }, 2000);
});

// ═══════════════════════════════════════════════════════
// VISION SYSTEM (Mythos Level)
// ═══════════════════════════════════════════════════════
if (DOM.visionBtn) {
    DOM.visionBtn.addEventListener('click', async () => {
        try {
            DOM.visionBtn.classList.add('recording');
            const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } });
            DOM.visionVideo.srcObject = stream;
            
            await new Promise(resolve => DOM.visionVideo.onloadedmetadata = resolve);
            
            DOM.visionCanvas.width = DOM.visionVideo.videoWidth;
            DOM.visionCanvas.height = DOM.visionVideo.videoHeight;
            const ctx = DOM.visionCanvas.getContext('2d');
            ctx.drawImage(DOM.visionVideo, 0, 0, DOM.visionCanvas.width, DOM.visionCanvas.height);
            
            const dataUrl = DOM.visionCanvas.toDataURL('image/jpeg', 0.8);
            AppState.visionBase64 = dataUrl.replace('data:image/jpeg;base64,', '');
            
            stream.getTracks().forEach(track => track.stop());
            DOM.visionBtn.classList.remove('recording');
            DOM.statusText.textContent = "VISION FEED ACQUIRED";
            setTimeout(() => DOM.statusText.textContent = 'STANDBY', 2000);
            
            // Auto click mic to trigger prompt
            DOM.micBtn.click();
            
        } catch (err) {
            console.error("Camera access failed:", err);
            DOM.visionBtn.classList.remove('recording');
            DOM.statusText.textContent = "VISION DENIED";
            setTimeout(() => DOM.statusText.textContent = 'STANDBY', 2000);
        }
    });
}

// ═══════════════════════════════════════════════════════
// COGNITION — Process user input
// ═══════════════════════════════════════════════════════
async function processUserInput(text) {
    if (!text) return;
    Awareness.resetActivity();
    AppState.isThinking = true;
    AppState.isActivated = false;
    AppState.commandCount++;
    DOM.micBtn.classList.remove('recording');
    Animations.setState('thinking');

    try {
        const payload = { 
            text, 
            memoryContext: Memory.getAll(),
            visionBase64: AppState.visionBase64 
        };
        AppState.visionBase64 = null; // Clear vision immediately after sending

        const response = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!response.ok) throw new Error("Backend error");
        const data = await response.json();
        console.log("Intent Received:", data);

        if (data.thinkingLog && document.getElementById('thinking-log-text')) {
            console.log("Internal Monologue:", data.thinkingLog);
            document.getElementById('thinking-log-text').textContent = data.thinkingLog.substring(0, 150) + '...';
        }

        // System intents get "Executing..." flash
        const systemIntents = ['open_app', 'close_app', 'spotify_play_pause', 'spotify_next', 'spotify_previous', 'spotify_play', 'spotify_transfer', 'set_personality', 'volume_up', 'volume_down', 'mute', 'create_note', 'get_weather', 'get_news', 'show_system_status', 'multi_step_plan', 'fetch_url', 'execute_system_command'];
        if (systemIntents.includes(data.intent)) {
            Animations.setState('executing');
            await new Promise(r => setTimeout(r, 350));
        }

        AppState.lastIntent = data.intent;
        executeIntent(data);

    } catch (err) {
        console.error("Cognition error:", err);
        expressResponse("I'm sorry, I cannot connect to the cognitive network.");
    } finally {
        AppState.isThinking = false;
        AppState.wakeWordEnabled = true;
        setTimeout(() => {
            try {
                if (wakeRecognition && !AppState.isListening) wakeRecognition.start();
            } catch (e) {}
        }, 1000);
    }
}

// ═══════════════════════════════════════════════════════
// EXECUTION — Handle intents
// ═══════════════════════════════════════════════════════
function openUrl(url) {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
}

function executeIntent(data) {
    const { intent, target, response } = data;
    let speakText = response || "";

    switch (intent) {
        case 'open_website':
            if (target) {
                const url = target.startsWith('http') ? target : `https://${target}`;
                openUrl(url);
            }
            break;
        case 'search':
            if (target) openUrl(`https://www.google.com/search?q=${encodeURIComponent(target)}`);
            break;
        case 'search_and_open':
            if (target) openUrl(`https://www.google.com/search?q=${encodeURIComponent(target)}&btnI=1`);
            break;
        case 'play_video':
            if (target) openUrl(`https://www.youtube.com/results?search_query=${encodeURIComponent(target)}`);
            break;
        case 'get_time':
            speakText = speakText || `The time is ${new Date().toLocaleTimeString()}`;
            break;
        case 'get_date':
            speakText = speakText || `Today's date is ${new Date().toLocaleDateString()}`;
            break;
        case 'memory_store':
            if (target && target.key && target.value) Memory.store(target.key, target.value);
            break;
        case 'smart_fallback':
            if (target) openUrl(`https://www.google.com/search?q=${encodeURIComponent(target)}`);
            break;

        case 'set_personality':
            if (target) PersonalityUI.syncToMode(target.toLowerCase());
            break;

        case 'show_system_status':
            Dashboard.show();
            break;

        // Proactive post-action hooks
        case 'open_app':
            // After opening an app, offer a follow-up
            if (target) {
                const appLower = (typeof target === 'string' ? target : '').toLowerCase();
                if (['youtube', 'chrome', 'edge', 'brave', 'firefox'].includes(appLower)) {
                    setTimeout(() => {
                        proactiveSpeak(`You opened ${target}. Want me to search something for you?`);
                    }, 3000);
                }
            }
            break;

        case 'tell_joke':
        case 'memory_recall':
        case 'general_response':
        case 'close_app':
        case 'spotify_play_pause':
        case 'spotify_next':
        case 'spotify_previous':
        case 'spotify_play':
        case 'spotify_volume':
        case 'spotify_transfer':
        case 'volume_up':
        case 'volume_down':
        case 'mute':
        case 'create_note':
        case 'get_weather':
        case 'get_news':
        default:
            break;
    }

    if (speakText) {
        expressResponse(speakText);
    } else {
        Animations.setState('standby');
        DOM.awarenessPanel.classList.remove('hidden');
    }
}

// ═══════════════════════════════════════════════════════
// EXPRESSION — Text-to-Speech
// ═══════════════════════════════════════════════════════
async function expressResponse(text) {
    Animations.setState('speaking');
    DOM.transcriptPanel.classList.add('hidden');
    DOM.awarenessPanel.classList.add('hidden');
    DOM.responsePanel.classList.remove('hidden');
    DOM.responseText.textContent = text;

    const onSpeechDone = () => {
        Animations.setState('standby');
        DOM.awarenessPanel.classList.remove('hidden');
        setTimeout(() => DOM.responsePanel.classList.add('hidden'), 2500);

        // Conversation Mode: Auto re-listen after speaking
        if (AppState.conversationMode) {
            setTimeout(() => {
                if (!AppState.isThinking && !AppState.isListening) {
                    activateTony();
                }
            }, 800);
        }
    };

    try {
        const res = await fetch('/api/speak', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text })
        });
        if (res.ok) {
            const blob = await res.blob();
            DOM.audioPlayer.src = URL.createObjectURL(blob);
            DOM.audioPlayer.onended = onSpeechDone;
            DOM.audioPlayer.play();
        } else { throw new Error("ElevenLabs fallback"); }
    } catch (err) {
        DOM.responseText.textContent = text;
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.onend = onSpeechDone;
        window.speechSynthesis.speak(utterance);
    }
}

// ═══════════════════════════════════════════════════════
// CINEMATIC BOOT SEQUENCE (MANDATORY — +30% impact)
// ═══════════════════════════════════════════════════════
window.onload = () => {
    Animations.init();

    const bootSteps = [
        { text: "> Initializing TONY...",                      delay: 0,    progress: 5,  cls: '' },
        { text: "> Loading cognitive systems...",               delay: 600,  progress: 15, cls: '' },
        { text: "> BrainOrchestrator: ONLINE",                  delay: 1200, progress: 30, cls: 'success' },
        { text: "> Voice perception layer: ACTIVE",             delay: 1800, progress: 45, cls: 'success' },
        { text: "> ElevenLabs TTS: CONNECTED",                  delay: 2300, progress: 55, cls: 'success' },
        { text: "> Spotify Controller: LINKED",                 delay: 2700, progress: 65, cls: 'success' },
        { text: "> Memory subsystem: LOADED",                   delay: 3100, progress: 75, cls: 'success' },
        { text: "> Personality engine: JARVIS MODE",            delay: 3500, progress: 85, cls: 'warn' },
        { text: "> System executor: ARMED",                     delay: 3900, progress: 92, cls: 'success' },
        { text: "> Wake word listener: STANDING BY",            delay: 4200, progress: 97, cls: 'success' },
        { text: "> All systems nominal.",                       delay: 4600, progress: 100, cls: '' },
        { text: "TONY ONLINE.",                                 delay: 5000, progress: 100, cls: 'final' },
    ];

    bootSteps.forEach(({ text, delay, progress, cls }) => {
        setTimeout(() => {
            const line = document.createElement('div');
            line.className = `boot-line ${cls}`;
            line.textContent = text;
            DOM.bootLog.appendChild(line);
            DOM.bootLog.scrollTop = DOM.bootLog.scrollHeight;
            DOM.bootProgressFill.style.width = progress + '%';
        }, delay);
    });

    // After boot, transition to standby
    setTimeout(() => {
        // Fade out boot panel
        animate(DOM.bootPanel, { opacity: [1, 0] }, { duration: 0.5 });

        setTimeout(() => {
            DOM.bootPanel.classList.add('hidden');
            DOM.awarenessPanel.classList.remove('hidden');
            animate(DOM.awarenessPanel, { opacity: [0, 1], y: [10, 0] }, { duration: 0.5 });
            DOM.tagline.style.opacity = '1';

            Animations.setState('standby');
            initWakeWordListener();
            initManualRecognition();
            Awareness.init();

            // Button listeners
            if (DOM.personalityBtn) DOM.personalityBtn.addEventListener('click', () => PersonalityUI.cycle());

            // Speak the boot confirmation
            proactiveSpeak("Tony online. All systems nominal. Awaiting your command, Ricky.");

        }, 600);
    }, 5800);
};
