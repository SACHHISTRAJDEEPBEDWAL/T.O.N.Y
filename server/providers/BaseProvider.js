class BaseProvider {
    constructor(apiKey) {
        this.apiKey = apiKey;
    }

    async generateResponse(prompt, history = []) {
        throw new Error("Method 'generateResponse()' must be implemented.");
    }

    formatResponse(raw) {
        // Ensure we always return valid JSON for the intent router
        try {
            let text = typeof raw === 'string' ? raw : JSON.stringify(raw);
            
            // Strip DeepSeek R1's <think>...</think> blocks
            text = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
            
            // Strip markdown code fences (```json ... ``` or ``` ... ```)
            text = text.replace(/```(?:json)?\s*([\s\S]*?)```/gi, '$1').trim();
            
            // Try to extract JSON object from the text
            const jsonMatch = text.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                // Validate it has at minimum an intent field
                if (parsed.intent) {
                    return parsed;
                }
            }
            
            // Direct parse attempt
            const clean = JSON.parse(text);
            if (clean.intent) return clean;
            
            // If parsed but no intent, wrap it
            return { intent: "general_response", response: clean.response || text };
        } catch (e) {
            console.warn("[BaseProvider] Could not parse as JSON, wrapping as general_response:", raw?.substring?.(0, 100));
            // Fallback: return the raw text as a general response
            const responseText = typeof raw === 'string' ? raw : String(raw);
            // Strip any <think> tags from fallback too
            const cleaned = responseText.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
            return { 
                intent: "general_response", 
                response: cleaned || "I processed your request."
            };
        }
    }
}

export default BaseProvider;
