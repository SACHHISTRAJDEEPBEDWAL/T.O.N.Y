import GroqProvider from '../providers/GroqProvider.js';

class BrainOrchestrator {
    constructor(groqKey) {
        if (!groqKey) throw new Error("GROQ_API_KEY is missing in .env");
        
        // Multi-Agent System (Sub-Agents)
        this.primaryAgent = new GroqProvider(groqKey, "llama-3.3-70b-versatile"); // Main Intelligence
        this.fastAgent = new GroqProvider(groqKey, "llama3-8b-8192"); // Quick routing & simple tasks
        this.deepAgent = new GroqProvider(groqKey, "llama-3.3-70b-versatile"); // Placeholder for larger deep-think model if needed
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
