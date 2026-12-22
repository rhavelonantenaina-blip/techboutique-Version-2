import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import test from 'node:test';
import { AuthController } from '../backend/src/modules/auth/auth.controller.ts';
import type { AuthService } from '../backend/src/modules/auth/auth.service.ts';

test('staff logout clears cookies even when durable revocation fails', async () => {
  const service = {
    logout: async () => {
      throw new Error('persistence unavailable');
    },
  } as unknown as AuthService;
  const controller = new AuthController(service);
  const clearedCookies: string[] = [];
  let statusCode = 200;
  let responseBody: unknown;
  const response = {
    clearCookie(name: string) {
      clearedCookies.push(name);
      return this;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: unknown) {
      responseBody = body;
      return this;
    },
  } as unknown as Response;

  await controller.logout({ headers: {} } as unknown as Request, response);

  assert.deepEqual(clearedCookies, ['tb_session', 'tb_csrf']);
  assert.equal(statusCode, 503);
  assert.match((responseBody as { error: string }).error, /révocation serveur a échoué/);
});

test('staff logout clears cookies after successful revocation', async () => {
  const service = { logout: async () => undefined } as unknown as AuthService;
  const controller = new AuthController(service);
  const clearedCookies: string[] = [];
  let statusCode = 200;
  const response = {
    clearCookie(name: string) {
      clearedCookies.push(name);
      return this;
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json() {
      return this;
    },
  } as unknown as Response;

  await controller.logout({ headers: {} } as unknown as Request, response);

  assert.deepEqual(clearedCookies, ['tb_session', 'tb_csrf']);
  assert.equal(statusCode, 200);
});

test('staff session status returns an empty session for anonymous visitors', async () => {
  const service = {
    resolveAuthenticatedStaff: async () => {
      throw new Error('should not resolve a missing token');
    },
  } as unknown as AuthService;
  const controller = new AuthController(service);
  let responseBody: unknown;
  const response = {
    json(body: unknown) {
      responseBody = body;
      return this;
    },
  } as unknown as Response;

  await controller.getMe({ headers: {} } as unknown as Request, response);

  assert.deepEqual(responseBody, { user: null });
});
