import './env.ts';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}. See apps/api/.env.example.`);
  return value;
}

/** File contents go to Ollama, so it has to be on this machine. */
function loopback(url: string): string {
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(url).hostname)) throw new Error('OLLAMA_URL must point to this machine.');
  return url.replace(/\/$/, '');
}

export const config = {
  isProduction: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT ?? 3200),
  /** Optional, read-only. Raises GitHub's limit from 60 to 5000 requests an hour. */
  githubToken: process.env.GITHUB_TOKEN || null,
  ollamaUrl: loopback(process.env.OLLAMA_URL || 'http://127.0.0.1:11434'),
  /** Tokens a local model can keep in mind. More needs more memory. */
  ollamaContext: Number(process.env.OLLAMA_CONTEXT || 16_384),
  databaseUrl: required('DATABASE_URL'),
};

/** Files of the specification that the system reads: catalog/, schemas/ and templates/. */
export const repositoryRoot = new URL('../../../', import.meta.url);
