import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HISTORY_FILE = path.join(__dirname, '../data/history.json');
const MEMORY_FILE = path.join(__dirname, '../data/memory.json');

class HistoryManager {
    constructor() {
        this.history = [];
        this.memory = {};  // Persistent user facts/preferences
        this.maxMessages = 50;
        this.lastAction = null;  // Track last executed action for context
    }

    async init() {
        // Load history
        try {
            const data = await fs.readFile(HISTORY_FILE, 'utf8');
            this.history = JSON.parse(data);
            console.log(`[History] Loaded ${this.history.length} messages.`);
        } catch {
            console.log('[History] Initializing new history file.');
            this.history = [];
            await this._saveHistory();
        }

        // Load persistent memory
        try {
            const data = await fs.readFile(MEMORY_FILE, 'utf8');
            this.memory = JSON.parse(data);
            const count = Object.keys(this.memory).length;
            if (count > 0) console.log(`[Memory] Loaded ${count} facts about user.`);
        } catch {
            console.log('[Memory] Initializing new memory file.');
            this.memory = {};
            await this._saveMemory();
        }
    }

    // ── History ──

    async addMessage(role, content, metadata = null) {
        const entry = {
            role,
            content,
            timestamp: new Date().toISOString()
        };
        if (metadata) entry.metadata = metadata;  // e.g. { intent, target }

        this.history.push(entry);

        if (this.history.length > this.maxMessages) {
            this.history = this.history.slice(-this.maxMessages);
        }

        await this._saveHistory();
    }

    setLastAction(action) {
        this.lastAction = action;
    }

    getLastAction() {
        return this.lastAction;
    }

    getForPrompt() {
        // Return last 20 messages for context window
        return this.history.slice(-20).map(m => ({
            role: m.role,
            content: m.content
        }));
    }

    // Get recent context summary for the AI
    getContextSummary() {
        const recent = this.history.slice(-6);
        if (recent.length === 0) return 'No recent conversation.';

        return recent.map(m => {
            const role = m.role === 'user' ? 'User' : 'TONY';
            const meta = m.metadata ? ` [intent: ${m.metadata.intent}, target: ${m.metadata.target}]` : '';
            return `${role}: ${m.content}${meta}`;
        }).join('\n');
    }

    async _saveHistory() {
        try {
            const dir = path.dirname(HISTORY_FILE);
            await fs.mkdir(dir, { recursive: true });
            await fs.writeFile(HISTORY_FILE, JSON.stringify(this.history, null, 2));
        } catch (err) {
            console.error('[History] Save failed:', err.message);
        }
    }

    // ── Persistent Memory (User Facts) ──

    async memorize(key, value) {
        this.memory[key.toLowerCase().trim()] = {
            value,
            savedAt: new Date().toISOString()
        };
        await this._saveMemory();
        console.log(`[Memory] Stored: "${key}" = "${value}"`);
    }

    recall(key) {
        const fact = this.memory[key?.toLowerCase().trim()];
        return fact ? fact.value : null;
    }

    getAllMemory() {
        const result = {};
        for (const [key, data] of Object.entries(this.memory)) {
            result[key] = data.value;
        }
        return result;
    }

    getMemorySummary() {
        const entries = Object.entries(this.memory);
        if (entries.length === 0) return 'No stored facts about user.';

        return entries.map(([key, data]) => `- ${key}: ${data.value}`).join('\n');
    }

    async _saveMemory() {
        try {
            const dir = path.dirname(MEMORY_FILE);
            await fs.mkdir(dir, { recursive: true });
            await fs.writeFile(MEMORY_FILE, JSON.stringify(this.memory, null, 2));
        } catch (err) {
            console.error('[Memory] Save failed:', err.message);
        }
    }

    async clear() {
        this.history = [];
        await this._saveHistory();
    }
}

export default new HistoryManager();
