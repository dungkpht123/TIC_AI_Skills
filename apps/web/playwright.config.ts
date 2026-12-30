import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // With a real n8n (pnpm test:automation) only the test that needs one runs.
  testMatch: process.env.TEST_N8N_KEY ? 'automation.spec.ts' : 'app.spec.ts',
  reporter: 'list',
  use: { baseURL: 'http://localhost:5274', trace: 'retain-on-failure', actionTimeout: 10_000, ...devices['Desktop Chrome'], viewport: { width: 1600, height: 950 } },
  webServer: [
    { command: 'node test/e2e-server.ts', cwd: '../api', url: 'http://127.0.0.1:3210/api/v1/health', reuseExistingServer: false },
    { command: 'pnpm exec vite build && pnpm exec vite preview --port 5274 --strictPort', env: { API_URL: 'http://127.0.0.1:3210' }, url: 'http://localhost:5274', reuseExistingServer: false },
  ],
});
