import GroqProvider from '../providers/GroqProvider.js';
import AnthropicProvider from '../providers/AnthropicProvider.js';
import GeminiProvider from '../providers/GeminiProvider.js';

class BrainOrchestrator {
    /**
     * @param {{ anthropicKey?: string, geminiKey?: string, groqKey?: string } | string} keys
     *   First key found wins: Claude, then Gemini (free tier), then Groq. A bare string is a Groq key (legacy).
     */
    constructor(keys) {
        const { anthropicKey, geminiKey, groqKey } = typeof keys === 'string' ? { groqKey: keys } : (keys || {});

        if (anthropicKey) {
            const main = process.env.CLAUDE_MODEL || 'claude-opus-5-5';
            const fast = process.env.CLAUDE_FAST_MODEL || 'claude-haiku-5-5';
            this.provider = 'claude';
            this.primaryAgent = new AnthropicProvider(anthropicKey, main); // Main intelligence
            this.fastAgent = new AnthropicProvider(anthropicKey, fast);    // Quick routing & simple tasks
            this.deepAgent = this.primaryAgent;
            console.log(`[Brain] Claude online: ${main} (deep) / ${fast} (fast)`);
        } else if (geminiKey) {
            const main = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
            const fast = process.env.GEMINI_FAST_MODEL || main;
            this.provider = 'gemini';
            this.primaryAgent = new GeminiProvider(geminiKey, main);
            this.fastAgent = new GeminiProvider(geminiKey, fast);
            this.deepAgent = this.primaryAgent;
            console.log(`[Brain] Gemini online: ${main} (deep) / ${fast} (fast)`);
        } else if (groqKey) {
            this.provider = 'groq';
            this.primaryAgent = new GroqProvider(groqKey, "llama-3.3-70b-versatile"); // Main Intelligence
            this.fastAgent = new GroqProvider(groqKey, "llama3-8b-8192"); // Quick routing & simple tasks
            this.deepAgent = new GroqProvider(groqKey, "llama-3.3-70b-versatile"); // Placeholder for larger deep-think model if needed
        } else {
            throw new Error("No AI key found. Add GEMINI_API_KEY (free), ANTHROPIC_API_KEY (Claude) or GROQ_API_KEY to server/.env");
        }
    }

    /**
     * Adaptive Thinking Framework
     * Dynamically chooses depth of reasoning based on input complexity.
     */
    async analyzeComplexity(text) {
        const complexKeywords = [
            'plan', 'analyze', 'summarize', 'find', 'search', 'debug', 'code',
            'why', 'how', 'explain', 'compare', 'workflow', 'orchestrate', 'multi'
        ];
        const lowerText = text.toLowerCase();
        
        let score = 0;
        if (lowerText.length > 80) score += 2;
        if (lowerText.includes('and')) score += 1;
        if (complexKeywords.some(kw => lowerText.includes(kw))) score += 3;

        return score >= 3 ? 'deep' : 'fast';
    }

    async getConsensusResponse(systemPrompt, history, text, visionBase64 = null) {
        const start = Date.now();
        
        // 1. Adaptive Routing
        const complexity = await this.analyzeComplexity(text);
        const agent = complexity === 'deep' ? this.primaryAgent : this.fastAgent;
        console.log(`[Brain] 🧠 Adaptive Routing -> Assigned to ${complexity === 'deep' ? 'Primary' : 'Fast'} Agent`);

        // 2. Generation
        const result = await agent.generateResponse(systemPrompt, history, text, visionBase64);
        
        console.log(`[Brain] ⚡ Response yielded in ${Date.now() - start}ms`);
        return result;
    }
}

export default BrainOrchestrator;
