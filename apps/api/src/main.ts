import { createApp } from './app.ts';
import { config } from './config.ts';

const app = await createApp();
await app.listen(config.port, '127.0.0.1');
console.log(`API: http://127.0.0.1:${config.port}/api/v1`);
