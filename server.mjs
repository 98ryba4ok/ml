import { createServer } from 'node:http';

const { API_KEY, BASE_URL, MODEL } = process.env;
if (!API_KEY || !BASE_URL || !MODEL) {
  throw new Error('Задайте API_KEY, BASE_URL и MODEL');
}
const endpoint = new URL(BASE_URL.replace(/\/+$/, '') + '/chat/completions');

async function ask(query) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${API_KEY}`,
    },
    body: JSON.stringify({ model: MODEL, messages: [{ role: 'user', content: query }] }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new Error('Ошибка API');
  const data = await response.json();
  const answer = data.choices?.[0]?.message?.content;
  if (typeof answer !== 'string') throw new Error('Нет текста ответа');
  return answer;
}

createServer(async (req, res) => {
  function send(status, data) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
  }

  if (req.url !== '/ask') return send(404, { error: 'Маршрут не найден' });
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(405, { error: 'Используйте POST' });
  }

  let query;
  try {
    let body = '';
    req.setEncoding('utf8');
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 1_000_000) return send(413, { error: 'Слишком большой запрос' });
    }
    query = JSON.parse(body)?.query;
  } catch {
    return send(400, { error: 'Некорректный JSON' });
  }
  if (typeof query !== 'string' || !query.trim()) {
    return send(400, { error: 'Передайте непустую строку query' });
  }

  try {
    send(200, { answer: await ask(query) });
  } catch (error) {
    if (error.name === 'TimeoutError') return send(504, { error: 'Модель не ответила вовремя' });
    send(502, { error: 'Не удалось получить ответ модели' });
  }
}).listen(5555, '0.0.0.0');
