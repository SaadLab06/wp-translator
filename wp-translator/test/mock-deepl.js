'use strict';

const http = require('http');

const PORT = process.env.MOCK_DEEPL_PORT || 4747;

global.mockReqCount = 0;

function parseFormBody(body) {
  const params = new URLSearchParams(body);
  const texts = params.getAll('text');
  return {
    texts,
    source_lang: params.get('source_lang'),
    target_lang: params.get('target_lang'),
  };
}

/**
 * Translate a single text: prepend "[PL] " but preserve placeholder tokens byte-equal.
 * Placeholders: __SC_<n>__, __BK_<n>__, __GL_<n>__
 */
function mockTranslate(text) {
  // If text contains the 429 trigger, signal caller
  return '[PL] ' + text;
}

const server = http.createServer((req, res) => {
  // Count endpoint
  if (req.method === 'GET' && req.url === '/__count') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ count: global.mockReqCount }));
    return;
  }

  if (req.method === 'POST' && req.url === '/translate') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      global.mockReqCount++;
      process.stdout.write(`[mock-deepl] req #${global.mockReqCount} body_len=${body.length}\n`);

      let parsed;
      try {
        parsed = parseFormBody(body);
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Bad request' }));
        return;
      }

      const { texts } = parsed;

      // Check for 429 trigger in any input text
      if (texts.some(t => t.includes('__TEST_429__'))) {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'Too many requests' }));
        return;
      }

      const translations = texts.map(text => ({
        detected_source_language: 'FR',
        text: mockTranslate(text),
      }));

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ translations }));
    });
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ message: 'Not found' }));
});

server.listen(PORT, () => {
  process.stdout.write(`[mock-deepl] listening on port ${PORT}\n`);
});

module.exports = { server };
