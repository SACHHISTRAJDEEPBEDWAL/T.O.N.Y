/**
 * T.O.N.Y <-> Dexter bridge
 *
 * Runs Dexter (github.com/virattt/dexter) headless behind a tiny local HTTP
 * server so T.O.N.Y can hand it financial research questions.
 *
 * Lives in the Dexter folder (setup-tony.ps1 copies it there). Start with:
 *     bun run tony-bridge.ts
 *
 *   GET  http://127.0.0.1:3002/health  -> { ok, provider, model }
 *   POST http://127.0.0.1:3002/ask     -> { answer, provider, model, ms }
 *        headers: Content-Type: application/json, X-Bridge-Token: <token>
 *        body:    { "query": "...", "fresh": false }
 *
 * Safety:
 *   - listens on 127.0.0.1 only
 *   - needs the shared token from both .env files (DEXTER_BRIDGE_TOKEN)
 *   - JSON only, no CORS headers, so web pages in your browser can't call it
 *   - Dexter tools that normally ask for approval (shell, file writes) are
 *     refused automatically here, because nobody is around to approve them
 *
 * Config (Dexter's .env):
 *   DEXTER_BRIDGE_TOKEN   required
 *   DEXTER_BRIDGE_PORT    default 3002
 *   DEXTER_PROVIDER       optional: anthropic | openai | google | openrouter | deepseek | xai | moonshot | ollama
 *   DEXTER_MODEL          optional, e.g. claude-sonnet-5 or openrouter:openai/gpt-4o-mini
 *   If unset, it uses whatever you picked in Dexter's /model menu, otherwise the
 *   first provider you have a key for.
 */
import 'dotenv/config';
import { runAgentForMessage } from './src/gateway/agent-runner.js';
import { getSetting } from './src/utils/config.js';
import { getDefaultModelForProvider } from './src/utils/model.js';
import { PROVIDERS } from './src/providers.js';

const PORT = Number(process.env.DEXTER_BRIDGE_PORT || 3002);
const TOKEN = (process.env.DEXTER_BRIDGE_TOKEN || '').trim();
const TIMEOUT_MS = 230_000; // T.O.N.Y waits 240s
const SPOKEN_STYLE =
  '\n\n(Reply for a voice assistant: under 120 words, plain sentences, no tables, no markdown, ' +
  'round big numbers, say "billion" not "B".)';

const KEY_ORDER = ['anthropic', 'openai', 'google', 'openrouter', 'deepseek', 'xai', 'moonshot'];

function hasKey(provider: string): boolean {
  if (provider === 'ollama') return Boolean(process.env.OLLAMA_BASE_URL);
  const envVar = PROVIDERS.find((p) => p.id === provider)?.apiKeyEnvVar;
  const value = envVar ? process.env[envVar] : undefined;
  return Boolean(value && !value.startsWith('your-'));
}

function pickModel(): { provider: string; model: string } {
  const savedProvider = getSetting<string | undefined>('provider', undefined);
  const savedModel = getSetting<string | undefined>('modelId', undefined);

  const provider =
    process.env.DEXTER_PROVIDER?.trim() ||
    (savedProvider && hasKey(savedProvider) ? savedProvider : undefined) ||
    KEY_ORDER.find(hasKey);

  if (!provider) {
    throw new Error(
      'No LLM key found in Dexter\'s .env. Add one of ANTHROPIC_API_KEY, OPENAI_API_KEY, ' +
        'GOOGLE_API_KEY or OPENROUTER_API_KEY.',
    );
  }

  const model =
    process.env.DEXTER_MODEL?.trim() ||
    (savedModel && savedProvider === provider ? savedModel : undefined) ||
    getDefaultModelForProvider(provider) ||
    PROVIDERS.find((p) => p.id === provider)?.fastModel;

  if (!model) throw new Error(`Set DEXTER_MODEL in Dexter's .env for provider "${provider}".`);
  return { provider, model };
}

if (!TOKEN) {
  console.error('DEXTER_BRIDGE_TOKEN is missing from Dexter\'s .env. Run setup-tony.ps1 again.');
  process.exit(1);
}
const fdKey = process.env.FINANCIAL_DATASETS_API_KEY || '';
if (!fdKey || fdKey.startsWith('your-')) {
  console.warn('[bridge] FINANCIAL_DATASETS_API_KEY is not set; Dexter will have no market data.');
}

const { provider, model } = pickModel();

// One research run at a time; follow-ups share the "tony" session for context.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(job: () => Promise<T>): Promise<T> {
  const next = queue.then(job, job);
  queue = next.catch(() => undefined);
  return next;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

Bun.serve({
  hostname: '127.0.0.1',
  port: PORT,
  idleTimeout: 255, // seconds (Bun's max); research can take a few minutes
  async fetch(req) {
    const url = new URL(req.url);

    if (url.pathname === '/health' && req.method === 'GET') {
      return json({ ok: true, provider, model });
    }
    if (url.pathname !== '/ask' || req.method !== 'POST') {
      return json({ error: 'Not found' }, 404);
    }
    if (req.headers.get('x-bridge-token') !== TOKEN) {
      return json({ error: 'Forbidden' }, 403);
    }
    if (!(req.headers.get('content-type') || '').includes('application/json')) {
      return json({ error: 'Send JSON' }, 415);
    }

    let body: { query?: unknown; fresh?: unknown };
    try {
      body = await req.json();
    } catch {
      return json({ error: 'Bad JSON' }, 400);
    }
    const query = typeof body.query === 'string' ? body.query.trim().slice(0, 2000) : '';
    if (!query) return json({ error: 'query is required' }, 400);

    const started = Date.now();
    try {
      const answer = await serial(async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
        try {
          return await runAgentForMessage({
            sessionKey: 'tony',
            query: query + SPOKEN_STYLE,
            model,
            modelProvider: provider,
            channel: 'whatsapp', // Dexter's short, conversational style
            maxIterations: 10,
            isolatedSession: body.fresh === true,
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timer);
        }
      });
      const ms = Date.now() - started;
      console.log(`[bridge] answered in ${(ms / 1000).toFixed(1)}s`);
      return json({
        answer: answer || 'Dexter ran out of time before finishing. Try a narrower question.',
        provider,
        model,
        ms,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error('[bridge] error:', message);
      return json({ error: message }, 500);
    }
  },
});

console.log(`[bridge] Dexter is listening on http://127.0.0.1:${PORT} (${provider} / ${model})`);
