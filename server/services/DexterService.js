// ─────────────────────────────────────────
// DEXTER SERVICE — financial research agent
// Talks to the local Dexter bridge (integrations/dexter/tony-bridge.ts).
// ─────────────────────────────────────────

const DEFAULT_URL = 'http://127.0.0.1:3002';
const ASK_TIMEOUT_MS = 240_000;

function config() {
    return {
        url: (process.env.DEXTER_URL || DEFAULT_URL).replace(/\/+$/, ''),
        token: process.env.DEXTER_BRIDGE_TOKEN || '',
    };
}

const DexterService = {
    /** Is the bridge up? Returns { ok, provider, model } or { ok: false }. */
    async health() {
        const { url } = config();
        try {
            const res = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2000) });
            if (!res.ok) return { ok: false };
            return await res.json();
        } catch {
            return { ok: false };
        }
    },

    /**
     * Ask Dexter a research question. Always resolves to a speakable string.
     * @param {string} query
     * @param {{ fresh?: boolean }} [opts] fresh = ignore earlier Dexter questions
     */
    async ask(query, opts = {}) {
        const { url, token } = config();
        if (!token) {
            return 'Dexter isn\'t configured yet. Run the setup script again to link it.';
        }
        try {
            const res = await fetch(`${url}/ask`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-Bridge-Token': token },
                body: JSON.stringify({ query, fresh: Boolean(opts.fresh) }),
                signal: AbortSignal.timeout(ASK_TIMEOUT_MS),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (res.status === 403) return 'Dexter rejected my key. The bridge token in the two .env files doesn\'t match.';
                return `Dexter hit an error: ${data.error || res.status}.`;
            }
            return String(data.answer || 'Dexter came back empty.').trim();
        } catch (err) {
            if (err?.name === 'TimeoutError') return 'Dexter is still digging after four minutes. Try a narrower question.';
            return 'Dexter is offline. Start it with the T.O.N.Y shortcut, or run "bun run tony-bridge.ts" in the Dexter folder.';
        }
    },
};

export default DexterService;
