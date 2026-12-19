import BaseProvider from './BaseProvider.js';

// Claude (Anthropic Messages API). Same interface as GroqProvider:
// generateResponse(systemPrompt, history, currentInput, visionBase64) -> { json, thinkingLog, raw }
class AnthropicProvider extends BaseProvider {
    constructor(apiKey, model = 'claude-opus-5-5') {
        super(apiKey);
        this.model = model;
        const base = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/+$/, '');
        this.apiUrl = `${base}/v1/messages`;
    }

    setModel(modelName) {
        this.model = modelName;
    }

    // Claude needs user/assistant turns that alternate and start with the user.
    buildMessages(history, currentInput, visionBase64) {
        const turns = [];
        for (const msg of history || []) {
            if (!msg || typeof msg.content !== 'string') continue;
            const role = msg.role === 'assistant' ? 'assistant' : msg.role === 'user' ? 'user' : null;
            if (!role) continue;
            if (role === 'user' && msg.content === currentInput) continue; // already the current input
            if (turns.length && turns[turns.length - 1].role === role) continue;
            turns.push({ role, content: msg.content });
        }
        let recent = turns.slice(-4);
        while (recent.length && recent[0].role !== 'user') recent = recent.slice(1);
        if (recent.length && recent[recent.length - 1].role === 'user') recent = recent.slice(0, -1);

        const userContent = visionBase64
            ? [
                  { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: visionBase64 } },
                  { type: 'text', text: currentInput },
              ]
            : currentInput;
        return [...recent, { role: 'user', content: userContent }];
    }

    async generateResponse(systemPrompt, history = [], currentInput, visionBase64 = null) {
        const response = await fetch(this.apiUrl, {
            method: 'POST',
            headers: {
                'x-api-key': this.apiKey,
                'anthropic-version': '2023-06-01',
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                model: this.model,
                system: systemPrompt,
                messages: this.buildMessages(history, currentInput, visionBase64),
                max_tokens: 1500,
            }),
        });

        if (!response.ok) {
            const err = await response.text();
            throw new Error(`Claude (${this.model}): ${err}`);
        }

        const data = await response.json();
        let content = (data.content || [])
            .filter((block) => block.type === 'text')
            .map((block) => block.text)
            .join('\n')
            .trim();

        let thinkingLog = '';
        const thinkMatch = content.match(/<think>([\s\S]*?)<\/think>/);
        if (thinkMatch) {
            thinkingLog = thinkMatch[1].trim();
            content = content.replace(/<think>[\s\S]*?<\/think>/, '').trim();
        }

        let parsedJson;
        try {
            parsedJson = this.formatResponse(content);
        } catch {
            parsedJson = { intent: 'smart_fallback', target: '', response: 'I lost my train of thought there. Say that again?' };
        }
        return { json: parsedJson, thinkingLog, raw: content };
    }
}

export default AnthropicProvider;
