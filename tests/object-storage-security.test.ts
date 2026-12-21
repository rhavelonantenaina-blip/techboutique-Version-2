import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { S3Storage } from '../backend/src/infrastructure/storage/object-storage.ts';

test('S3 storage signs both writes and reads with an AWS SigV4 payload hash', async () => {
  const requests: Array<{ url: string; init?: RequestInit }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    requests.push({ url: String(url), init });
    return new Response(new Uint8Array(), { status: 200 });
  }) as typeof fetch;
  try {
    const storage = new S3Storage('private-bucket', 'eu-west-1', 'AKIDEXAMPLE', 'secret', 'https://s3.example.test');
    await storage.put('media/a file.pdf', Buffer.from('hello'), 'application/pdf');
    await storage.get('media/a file.pdf');

    assert.equal(requests.length, 2);
    const putHeaders = new Headers(requests[0].init?.headers);
    assert.equal(putHeaders.get('x-amz-content-sha256'), crypto.createHash('sha256').update('hello').digest('hex'));
    assert.match(putHeaders.get('authorization') ?? '', /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\//);
    assert.equal(new URL(requests[0].url).pathname, '/media/a%20file.pdf');

    const getHeaders = new Headers(requests[1].init?.headers);
    assert.match(getHeaders.get('authorization') ?? '', /^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\//);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
