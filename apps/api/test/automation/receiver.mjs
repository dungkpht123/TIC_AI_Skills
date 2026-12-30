// Plays the order source and Telegram for the real n8n of the tests. Each test uses its own path and its own chat id.
import { createServer } from 'node:http';

const sources = {};
const messages = [];
const calls = [];
createServer(async (request, response) => {
  const parts = [];
  for await (const part of request) parts.push(part);
  const text = Buffer.concat(parts).toString();
  const url = new URL(request.url, 'http://receiver');
  const send = (status, body, headers = {}) => { response.writeHead(status, { 'Content-Type': 'application/json', ...headers }); response.end(JSON.stringify(body)); };
  if (url.pathname.startsWith('/control/')) {
    if (request.method === 'PUT') { sources[url.pathname.slice(9)] = JSON.parse(text); return send(200, {}); }
    return send(200, { messages, calls });
  }
  if (url.pathname.startsWith('/orders/')) {
    const source = sources[url.pathname.slice(8)];
    calls.push({ path: url.pathname, query: Object.fromEntries(url.searchParams), isSigned: request.headers['x-shop-key'] === 'khoa-nguon-don' });
    if (!source || request.headers['x-shop-key'] !== 'khoa-nguon-don') return send(401, {});
    return send(source.status, source.body, source.headers);
  }
  if (/^\/bot[^/]+\/sendMessage$/.test(url.pathname)) {
    messages.push(JSON.parse(text));
    return send(200, { ok: true, result: { message_id: messages.length } });
  }
  return send(404, {});
}).listen(8080);
