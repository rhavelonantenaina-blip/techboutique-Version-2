import assert from 'node:assert/strict';
import test from 'node:test';
import { AuthService } from '../backend/src/modules/auth/auth.service.ts';
import { PostgresPersistence } from '../backend/src/infrastructure/persistence/postgres.persistence.ts';
import { TechBoutiqueStore } from '../backend/src/infrastructure/persistence/techboutique.store.ts';
import type { StoreRepository } from '../backend/src/infrastructure/persistence/store.repository.ts';

function makeRepository(flushRemoteSync: () => Promise<void>): StoreRepository {
  const store = new TechBoutiqueStore(':memory:');
  return {
    findActiveStaffByEmail: (email: string) =>
      store.staffUsers.find((user) => user.email === email && user.active) ?? null,
    createStaffSession: (
      user: Parameters<TechBoutiqueStore['createStaffSession']>[0],
      device: string,
      ip: string,
    ) => store.createStaffSession(user, device, ip),
    revokeStaffSession: (sessionId?: string) => store.revokeStaffSession(sessionId),
    flushRemoteSync,
    getPublicStaffUser: (id: string) => store.getPublicUserById(id),
    resolveStaffSession: (userId: string, sessionId?: string) => store.resolveStaffSession(userId, sessionId),
    // These durability tests deliberately isolate session persistence from MFA.
    getMfaFactor: () => undefined,
    verifyMfaFactor: () => ({ ok: false, error: 'No MFA factor' }),
  } as unknown as StoreRepository;
}

test('staff login does not issue a token when durable session persistence fails', async () => {
  const service = new AuthService(makeRepository(async () => { throw new Error('database unavailable'); }));
  const result = await service.login(
    { email: 'superadmin@techboutique.mg', password: 'SuperAdmin2026!' },
    { ipAddress: '127.0.0.1', deviceLabel: 'test' },
  );

  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 503);
});

test('staff login waits for durable session persistence before succeeding', async () => {
  let flushed = false;
  const service = new AuthService(makeRepository(async () => { flushed = true; }));
  const result = await service.login(
    { email: 'superadmin@techboutique.mg', password: 'SuperAdmin2026!' },
    { ipAddress: '127.0.0.1', deviceLabel: 'test' },
  );

  assert.equal(flushed, true);
  assert.equal(result.ok, true);
});

test('privileged staff with verified MFA cannot obtain a session without a TOTP code', async () => {
  const store = new TechBoutiqueStore(':memory:');
  const user = store.staffUsers.find((candidate) => candidate.role === 'SUPERADMIN' && candidate.active)!;
  const { secret } = store.createMfaFactor(user.id);
  assert.equal(store.verifyMfaFactor(user.id, (await import('../backend/src/legacy/security/totp.ts')).totpNow(secret)).ok, true);

  const repository = makeRepository(async () => {});
  repository.getMfaFactor = (id: string) => store.getMfaFactor(id);
  repository.verifyMfaFactor = (id: string, code: string) => store.verifyMfaFactor(id, code);
  const service = new AuthService(repository);

  const result = await service.login(
    { email: user.email, password: 'SuperAdmin2026!' },
    { ipAddress: '127.0.0.1', deviceLabel: 'test' },
  );

  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.status, 401);
});

test('staff session verification reads durable state when the process cache is stale', async () => {
  const store = new TechBoutiqueStore(':memory:');
  const user = store.staffUsers.find((candidate) => candidate.role === 'SUPERADMIN' && candidate.active)!;
  let revoked = false;
  const persistence = {
    initialize: async () => {},
    loadState: async () => null,
    saveState: async () => {},
    hasActiveStaffSession: async (userId: string, sessionId: string) =>
      userId === user.id && sessionId === 'persisted-session' && !revoked,
  } as unknown as PostgresPersistence;

  await store.attachPostgres(persistence);
  assert.equal(store.resolveStaffSession(user.id, 'persisted-session'), false);
  assert.equal(await store.resolveStaffSessionDurably(user.id, 'persisted-session'), true);

  revoked = true;
  assert.equal(await store.resolveStaffSessionDurably(user.id, 'persisted-session'), false);
});
