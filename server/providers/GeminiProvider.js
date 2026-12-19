import GroqProvider from './GroqProvider.js';

// Google Gemini through its OpenAI-compatible endpoint. Free tier: aistudio.google.com/apikey
class GeminiProvider extends GroqProvider {
    constructor(apiKey, model = 'gemini-3.8-flash') {
        super(apiKey, model);
        const base = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com/v1beta/openai').replace(/\/+$/, '');
        this.apiUrl = `${base}/chat/completions`;
        this.label = 'Gemini';
        this.visionModel = model; // Gemini reads images natively
        this.extraParams = { reasoning_effort: 'low' }; // keep voice replies quick
    }
}

export default GeminiProvider;
