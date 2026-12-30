// Speaks the wire formats of Claude and Ollama, so the real adapters run against answers that are known in advance.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Turn { text?: string; tools?: { name: string; input: object }[]; stop?: string; status?: number; /** Answers only after this promise. */ after?: Promise<unknown> }

export async function startModelServer() {
  const turns: Turn[] = [];
  const requests: { url: string; body: any }[] = [];
  const local = [{ name: 'qwen-test:latest' }, { name: 'big-cloud', remote_host: 'https://ollama.com' }];

  async function answer(request: IncomingMessage, response: ServerResponse) {
    const parts: Buffer[] = [];
    for await (const part of request) parts.push(part as Buffer);
    const url = request.url!.split('?')[0]!;
    if (url === '/api/tags') return void response.end(JSON.stringify({ models: local }));
    if (url.startsWith('/v1/models/')) {
      const id = url.split('/').at(-1);
      response.writeHead(id === 'claude-opus-5-6' ? 200 : 404, { 'Content-Type': 'application/json' });
      return void response.end(JSON.stringify(id === 'claude-opus-5-6' ? { type: 'model', id } : { type: 'error', error: { type: 'not_found_error', message: 'model' } }));
    }
    requests.push({ url, body: JSON.parse(Buffer.concat(parts).toString()) });
    const turn = turns.shift() ?? { text: 'Hết kịch bản.' };
    await turn.after;
    if (turn.status) {
      response.writeHead(turn.status, { 'Content-Type': 'application/json', 'x-should-retry': 'false' });
      return void response.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'bí mật của nhà cung cấp' } }));
    }
    if (url === '/api/chat') {
      if (turn.text) response.write(`${JSON.stringify({ message: { role: 'assistant', content: turn.text }, done: false })}\n`);
      if (turn.tools) response.write(`${JSON.stringify({ message: { role: 'assistant', content: '', tool_calls: turn.tools.map(({ name, input }) => ({ function: { name, arguments: input } })) }, done: false })}\n`);
      return void response.end(`${JSON.stringify({ message: { role: 'assistant', content: '' }, done: true, done_reason: turn.stop ?? 'stop', prompt_eval_count: 100, eval_count: 20 })}\n`);
    }
    response.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const send = (type: string, data: object) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
    send('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 1 } } });
    const blocks = [...(turn.text ? [{ start: { type: 'text', text: '' }, delta: { type: 'text_delta', text: turn.text } }] : []),
      ...(turn.tools ?? []).map(({ name, input }, index) => ({ start: { type: 'tool_use', id: `toolu_${requests.length}_${index}`, name, input: {} }, delta: { type: 'input_json_delta', partial_json: JSON.stringify(input) } }))];
    blocks.forEach(({ start, delta }, index) => {
      send('content_block_start', { index, content_block: start });
      send('content_block_delta', { index, delta });
      send('content_block_stop', { index });
    });
    send('message_delta', { delta: { stop_reason: turn.stop ?? (turn.tools ? 'tool_use' : 'end_turn'), stop_sequence: null }, usage: { output_tokens: 20 } });
    send('message_stop', {});
    response.end();
  }
  const server = createServer((request, response) => void answer(request, response).catch(() => response.destroy()));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return { url, turns, requests, close: () => { server.closeAllConnections(); server.close(); } };
}
