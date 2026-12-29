import { existsSync } from 'node:fs';

// Variables that are already set win over the file.
if (existsSync('.env')) process.loadEnvFile('.env');
