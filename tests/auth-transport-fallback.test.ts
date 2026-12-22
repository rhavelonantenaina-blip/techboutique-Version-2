import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApiApp } from '../backend/src/legacy/api/legacy-api.router.ts';

test('an invalid persisted bearer token does not override a valid staff cookie session', async () => {
  const server = http.createServer(createApiApp());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    const login = async () => {
      const response = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'superadmin@techboutique.mg', password: 'SuperAdmin2026!' }),
      });
      assert.equal(response.status, 200);
      const body = (await response.json()) as { token: string };
      const cookie = response.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
      return { token: body.token, cookie };
    };

    const stale = await login();
    const current = await login();
    await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${stale.token}` },
    });

    const response = await fetch(`${baseUrl}/auth/me`, {
      headers: {
        Authorization: `Bearer ${stale.token}`,
        Cookie: current.cookie,
      },
    });
    assert.equal(response.status, 200);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('session status endpoints return an empty session for anonymous visitors', async () => {
  const server = http.createServer(createApiApp());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    const staffResponse = await fetch(`${baseUrl}/auth/me`);
    assert.equal(staffResponse.status, 200);
    assert.deepEqual(await staffResponse.json(), { user: null });

    const clientResponse = await fetch(`${baseUrl}/client/auth/me`);
    assert.equal(clientResponse.status, 200);
    assert.deepEqual(await clientResponse.json(), { account: null, customer: null });
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
