import './env.ts';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See apps/api/.env.example.`);
  return value;
}

/** File contents go to Ollama and business data to n8n, so both have to be on this machine. */
function loopback(url: string): string {
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)) throw new Error('OLLAMA_URL, N8N_BASE_URL and N8N_PREVIEW_BASE_URL must point to this machine.');
  return url.replace(/\/$/, '');
}

const port = Number(process.env.PORT ?? 3200);

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  port,
  /** One person runs the whole library (ADR-022): a Library Admin may do everything, also decide about their own work. */
  soloAdmin: process.env.SOLO_ADMIN === 'true',
  /** Optional, read-only. Raises GitHub's limit from 60 to 5000 requests an hour. */
  githubToken: process.env.GITHUB_TOKEN || null,
  ollamaUrl: loopback(process.env.OLLAMA_URL || 'http://127.0.0.1:11434'),
  /** Tokens a local model can keep in mind. More needs more memory. */
  ollamaContext: Number(process.env.OLLAMA_CONTEXT || 16_384),
  automation: {
    enabled: process.env.AUTOMATION_ENABLED === 'true',
    timezone: process.env.AUTOMATION_TIMEZONE || 'Asia/Ho_Chi_Minh',
    /** Seconds between two looks at n8n for news. */
    syncSeconds: Number(process.env.AUTOMATION_SYNC_SECONDS || 30),
    /** This API as n8n sees it from its container. */
    apiUrl: (process.env.AUTOMATION_API_URL || `http://host.docker.internal:${port}/api/v1`).replace(/\/$/, ''),
    main: { url: loopback(process.env.N8N_BASE_URL || 'http://127.0.0.1:5678'), apiKey: process.env.N8N_API_KEY || '' },
    preview: { url: loopback(process.env.N8N_PREVIEW_BASE_URL || 'http://127.0.0.1:5679'), apiKey: process.env.N8N_PREVIEW_API_KEY || '' },
  },
  databaseUrl: required('DATABASE_URL'),
};

if (config.soloAdmin && config.isProduction) throw new Error('SOLO_ADMIN is not allowed in production.');
if (config.automation.enabled && config.automation.main.url === config.automation.preview.url) throw new Error('N8N_BASE_URL and N8N_PREVIEW_BASE_URL must be two different instances.');

/** Files of the specification that the system reads: catalog/, schemas/ and templates/. */
export const repositoryRoot = new URL('../../../', import.meta.url);
