import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';

test('POST /ask', async t => {
  const mock = createServer(async (req, res) => {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) body += chunk;
    assert.equal(req.method, 'POST');
    assert.equal(req.url, '/v1/chat/completions');
    assert.equal(req.headers.authorization, 'Bearer not-needed');
    const { model, messages } = JSON.parse(body);
    assert.equal(model, 'qwen');
    if (messages[0].content === 'ошибка') return res.writeHead(500).end();
    assert.deepEqual(messages, [{ role: 'user', content: 'почему трава зелёная' }]);
    res.end(JSON.stringify({ choices: [{ message: { content: 'Из-за хлорофилла.' } }] }));
  });
  const docker = process.argv.includes('--docker');
  await new Promise(resolve => mock.listen(0, docker ? '0.0.0.0' : '127.0.0.1', resolve));
  t.after(() => mock.close());
  const host = docker ? 'host.docker.internal' : '127.0.0.1';
  const BASE_URL = `http://${host}:${mock.address().port}/v1/`;
  const service = docker
    ? spawn('docker', ['run', '--rm', '--init', '--name', 'llm-ask-test', '-p', '5555:5555', '--env-file', '.env.example', '-e', `BASE_URL=${BASE_URL}`, 'llm-ask'], { stdio: 'inherit' })
    : spawn(process.execPath, ['server.mjs'], { stdio: 'inherit', env: {
        BASE_URL, MODEL: 'qwen', API_KEY: 'not-needed',
      } });
  t.after(() => service.kill());
  const url = 'http://127.0.0.1:5555/ask';
  for (let i = 0; i < 100; i++) {
    await delay(100);
    assert.equal(service.exitCode, null);
    if (await fetch(url).catch(() => null)) break;
  }
  const post = body => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  const result = await post('{"query":"почему трава зелёная"}');
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { answer: 'Из-за хлорофилла.' });
  assert.equal((await post('{')).status, 400);
  assert.equal((await post('{"query":" "}')).status, 400);
  assert.equal((await post('{"query":"ошибка"}')).status, 502);
});
