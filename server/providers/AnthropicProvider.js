import BaseProvider from './BaseProvider.js';

class AnthropicProvider extends BaseProvider {
    constructor(apiKey) {
        super(apiKey);
        this.model = "claude-3-5-sonnet-20240620";
        this.apiUrl = "https://api.anthropic.com/v1/messages";
    }

    async generateResponse(systemPrompt, history = [], currentInput) {
        // Anthropic requires a specific format: 
        // 1. System prompt is a separate top-level field.
        // 2. History and user input are combined in messages.
        
        const response = await fetch(this.apiUrl, {
            method: 'POST',
            headers: {
                'x-api-key': this.apiKey,
                'anthropic-version': '2023-06-01',
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model: this.model,
                system: systemPrompt,
                messages: [
                    ...history,
                    { role: "user", content: currentInput }
                ],
                max_tokens: 1024,
                temperature: 0.2
            })
        });

        if (!response.ok) {
            const err = await response.text();
            throw new Error(`Anthropic Provider Error: ${err}`);
        }

        const data = await response.json();
        const content = data.content[0].text;
        return this.formatResponse(content);
    }
}

export default AnthropicProvider;
