import BaseProvider from './BaseProvider.js';

class GroqProvider extends BaseProvider {
    constructor(apiKey, model = "deepseek-r1-distill-llama-70b") {
        super(apiKey);
        this.model = model;
        this.apiUrl = "https://api.groq.com/openai/v1/chat/completions";
        this.label = "Groq";
        this.visionModel = "llama-3.2-11b-vision-preview";
        this.extraParams = { temperature: 0.3 };
    }

    setModel(modelName) {
        this.model = modelName;
    }

    async generateResponse(systemPrompt, history = [], currentInput, visionBase64 = null) {
        // Filter history to strip out the current input if it was already added,
        // and safely construct strictly alternating roles to prevent Groq 400 errors.
        let safeHistory = [];
        for (const msg of history) {
            if (msg.role === 'user' && msg.content === currentInput) continue; // Skip duplicate
            if (safeHistory.length > 0 && safeHistory[safeHistory.length - 1].role === msg.role) continue; // Skip consecutive same roles
            safeHistory.push(msg);
        }

        const messages = [
            { role: "system", content: systemPrompt },
            ...safeHistory.slice(-4)
        ];

        if (visionBase64) {
            messages.push({
                role: "user",
                content: [
                    { type: "text", text: currentInput },
                    { type: "image_url", image_url: { url: `data:image/jpeg;base64,${visionBase64}` } }
                ]
            });
        } else {
            messages.push({ role: "user", content: currentInput });
        }

        const activeModel = visionBase64 ? (this.visionModel || this.model) : this.model;

        const response = await fetch(this.apiUrl, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${this.apiKey}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: activeModel,
                messages: messages,
                ...this.extraParams,
                max_tokens: 1500,
                stream: false
            })
        });

        if (!response.ok) {
            const err = await response.text();
            throw new Error(`${this.label} (${activeModel}): ${err}`);
        }

        const data = await response.json();
        let content = data.choices?.[0]?.message?.content || "";
        
        let thinkingLog = "";
        const thinkMatch = content.match(/<think>([\s\S]*?)<\/think>/);
        if (thinkMatch) {
            thinkingLog = thinkMatch[1].trim();
            content = content.replace(/<think>[\s\S]*?<\/think>/, '').trim();
        }

        let parsedJson = null;
        try {
            parsedJson = this.formatResponse(content);
        } catch(e) {
            // fallback if it fails parsing directly
            parsedJson = { intent: "smart_fallback", target: "", response: "Parsing failure during high-level thought processes." };
        }
        
        return { json: parsedJson, thinkingLog, raw: content };
    }
}

export default GroqProvider;
