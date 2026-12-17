const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createGeminiHandler, DEFAULT_MODEL, DEFAULT_THINKING_LEVEL } = require('../geminiHandler');
const { createRateLimiter } = require('../rateLimiter');

function createMockRes() {
  const headers = {};
  const res = {
    statusCode: 200,
    headers,
    body: null,
    setHeader(k, v) {
      headers[k.toLowerCase()] = v;
    },
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
    send(payload) {
      res.body = payload;
      return res;
    }
  };
  return res;
}

function createMockAuth(validTokens = { 'valid-token-uid1': { uid: 'uid_alice' } }) {
  return {
    async verifyIdToken(token) {
      if (validTokens[token]) return validTokens[token];
      const err = new Error('Token invalid');
      err.code = 'auth/argument-error';
      throw err;
    }
  };
}

function createMockBucket(files = {}) {
  return {
    file(storagePath) {
      return {
        async exists() {
          return [Boolean(files[storagePath])];
        },
        async getMetadata() {
          const entry = files[storagePath];
          const size = entry.size ?? Buffer.byteLength(entry.content || '', 'utf8');
          return [{ size, contentType: entry.mimeType }];
        },
        async download() {
          const entry = files[storagePath];
          const buf = Buffer.isBuffer(entry.content)
            ? entry.content
            : Buffer.from(entry.content || '', 'utf8');
          return [buf];
        }
      };
    }
  };
}

test('server configuration locks default model to gemini-4-hydrogen with HIGH thinking', () => {
  assert.equal(DEFAULT_MODEL, 'gemini-4-hydrogen');
  assert.equal(DEFAULT_THINKING_LEVEL, 'HIGH');
});

test('rejects unauthenticated requests with 401', async () => {
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    getApiKey: () => 'test-key',
    createModelRunner: () => async () => 'OK'
  });

  const req = {
    method: 'POST',
    headers: { origin: 'http://localhost:3000' },
    body: { action: 'prompt', prompt: 'Hello' }
  };
  const res = createMockRes();
  await handler(req, res);
  assert.equal(res.statusCode, 401);
});

test('rejects invalid Firebase ID tokens with 401', async () => {
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    getApiKey: () => 'test-key',
    createModelRunner: () => async () => 'OK'
  });

  const req = {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      authorization: 'Bearer forged-token'
    },
    body: { action: 'prompt', prompt: 'Hello' }
  };
  const res = createMockRes();
  await handler(req, res);
  assert.equal(res.statusCode, 401);
});

test('rejects disallowed CORS origins with 403', async () => {
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    getApiKey: () => 'test-key',
    createModelRunner: () => async () => 'OK'
  });

  const req = {
    method: 'POST',
    headers: {
      origin: 'https://evil.example.com',
      authorization: 'Bearer valid-token-uid1'
    },
    body: { action: 'prompt', prompt: 'Hello' }
  };
  const res = createMockRes();
  await handler(req, res);
  assert.equal(res.statusCode, 403);
});

test('rejects browser attempts to select arbitrary or deprecated models with 400', async () => {
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    getApiKey: () => 'test-key',
    createModelRunner: () => async () => 'OK'
  });

  for (const badModel of ['gemini-3.5-flash-lite', 'gemini-1.5-flash', 'gemini-4-neon']) {
    const req = {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        authorization: 'Bearer valid-token-uid1'
      },
      body: { action: 'prompt', prompt: 'Hello', model: badModel }
    };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 400);
  }
});

test('rejects mismatched client userId assertion with 403', async () => {
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    getApiKey: () => 'test-key',
    createModelRunner: () => async () => 'OK'
  });

  const req = {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      authorization: 'Bearer valid-token-uid1'
    },
    body: { action: 'prompt', userId: 'uid_bob', prompt: 'Hello' }
  };
  const res = createMockRes();
  await handler(req, res);
  assert.equal(res.statusCode, 403);
});

test('rejects cross-user storagePath and encoded path traversal with 403', async () => {
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    bucket: createMockBucket({
      'users/uid_bob/records/secret.pdf': { content: 'secret', mimeType: 'application/pdf' }
    }),
    getApiKey: () => 'test-key',
    createModelRunner: () => async () => 'OK'
  });

  for (const badPath of [
    'users/uid_bob/records/secret.pdf',
    'users/uid_alice/records/../uid_bob/secret.pdf',
    'users/uid_alice/records/%2e%2e/uid_bob/secret.pdf',
    'users/uid_alice/records/sub/nested.pdf'
  ]) {
    const req = {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        authorization: 'Bearer valid-token-uid1'
      },
      body: {
        action: 'intake',
        prompt: 'Extract report',
        storagePath: badPath
      }
    };
    const res = createMockRes();
    await handler(req, res);
    assert.equal(res.statusCode, 403, `Expected 403 for path ${badPath}`);
  }
});

test('rejects invalid payload schema with 400 and oversized payloads with 413', async () => {
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    bucket: createMockBucket({
      'users/uid_alice/records/too_big.pdf': {
        content: 'x',
        size: 16 * 1024 * 1024,
        mimeType: 'application/pdf'
      }
    }),
    getApiKey: () => 'test-key',
    createModelRunner: () => async () => 'OK'
  });

  const badReq = {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      authorization: 'Bearer valid-token-uid1'
    },
    body: { action: 'unknown', prompt: 'Hi' }
  };
  const badRes = createMockRes();
  await handler(badReq, badRes);
  assert.equal(badRes.statusCode, 400);

  const bigReq = {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      authorization: 'Bearer valid-token-uid1',
      'content-length': String(15 * 1024 * 1024)
    },
    body: { action: 'prompt', prompt: 'Hi' }
  };
  const bigRes = createMockRes();
  await handler(bigReq, bigRes);
  assert.equal(bigRes.statusCode, 413);

  const bigStorageReq = {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      authorization: 'Bearer valid-token-uid1'
    },
    body: {
      action: 'intake',
      prompt: 'Extract report',
      storagePath: 'users/uid_alice/records/too_big.pdf'
    }
  };
  const bigStorageRes = createMockRes();
  await handler(bigStorageReq, bigStorageRes);
  assert.equal(bigStorageRes.statusCode, 413);
});

test('enforces per-user rate limit with 429', async () => {
  const rateLimiter = createRateLimiter({ perMinuteLimit: 2 });
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    rateLimiter,
    getApiKey: () => 'test-key',
    createModelRunner: () => async () => 'OK'
  });

  const makeReq = () => ({
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      authorization: 'Bearer valid-token-uid1'
    },
    body: { action: 'prompt', prompt: 'Hello' }
  });

  const r1 = createMockRes();
  await handler(makeReq(), r1);
  assert.equal(r1.statusCode, 200);

  const r2 = createMockRes();
  await handler(makeReq(), r2);
  assert.equal(r2.statusCode, 200);

  const r3 = createMockRes();
  await handler(makeReq(), r3);
  assert.equal(r3.statusCode, 429);
});

test('maps unavailable model/upstream errors safely without leaking secrets', async () => {
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    getApiKey: () => 'secret-should-never-leak',
    createModelRunner: () => async () => {
      const err = new Error('Model temporary error');
      err.status = 503;
      throw err;
    }
  });

  const req = {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      authorization: 'Bearer valid-token-uid1'
    },
    body: { action: 'prompt', prompt: 'Hello' }
  };
  const res = createMockRes();
  await handler(req, res);
  assert.equal(res.statusCode, 503);
  assert.equal(JSON.stringify(res.body).includes('secret-should-never-leak'), false);
});

test('allows authenticated owner storagePath intake and returns gemini-4-hydrogen', async () => {
  let capturedPromptParts = null;
  const handler = createGeminiHandler({
    auth: createMockAuth(),
    bucket: createMockBucket({
      'users/uid_alice/records/lab.txt': {
        content: 'Hemoglobin: 14.2 g/dL (Ref 12.0-16.0)',
        mimeType: 'text/plain'
      }
    }),
    getApiKey: () => 'test-key',
    createModelRunner: () => async ({ model, promptParts }) => {
      assert.equal(model, 'gemini-4-hydrogen');
      capturedPromptParts = promptParts;
      return JSON.stringify({ documentTitle: 'Lab Report' });
    }
  });

  const req = {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      authorization: 'Bearer valid-token-uid1'
    },
    body: {
      action: 'intake',
      prompt: 'Extract lab JSON',
      fileName: 'lab.txt',
      storagePath: 'users/uid_alice/records/lab.txt'
    }
  };
  const res = createMockRes();
  await handler(req, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.model, 'gemini-4-hydrogen');
  assert.match(capturedPromptParts[0], /Hemoglobin: 14\.2 g\/dL/);
});
