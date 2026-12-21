import assert from 'node:assert/strict';
import test from 'node:test';
import { TechBoutiqueStore } from '../backend/src/infrastructure/persistence/techboutique.store.ts';
import { generateTotpSecret, totpNow, verifyTotp } from '../backend/src/legacy/security/totp.ts';

function superadmin(store: TechBoutiqueStore) {
  const u = store.staffUsers.find((s) => s.role === 'SUPERADMIN' && s.active)!;
  const { passwordHash: _omit, ...pub } = u;
  return pub;
}

// ST-M00-010: TOTP roundtrip and window tolerance
test('ST-M00-010: TOTP verify roundtrip', () => {
  const secret = generateTotpSecret();
  const code = totpNow(secret);
  assert.equal(verifyTotp(secret, code), true);
  assert.equal(verifyTotp(secret, '000000'), false);
});

// ST-M00-011: OneTimeToken single use
test('ST-M00-011: one-time token consumed once', () => {
  const store = new TechBoutiqueStore(':memory:');
  const { token } = store.createOneTimeToken('user-1', 'PASSWORD_RESET', 3600);
  const first = store.consumeOneTimeToken(token);
  assert.equal(first.ok, true);
  const second = store.consumeOneTimeToken(token);
  assert.equal(second.ok, false);
});

// ST-M00-012: expired token rejected
test('ST-M00-012: expired token rejected', () => {
  const store = new TechBoutiqueStore(':memory:');
  const { token } = store.createOneTimeToken('user-1', 'PASSWORD_RESET', -10);
  const result = store.consumeOneTimeToken(token);
  assert.equal(result.ok, false);
});

// ST-M00-013: MFA enroll then verify
test('ST-M00-013: MFA enroll and verify', () => {
  const store = new TechBoutiqueStore(':memory:');
  const user = store.staffUsers.find((s) => s.active)!;
  const { secret } = store.createMfaFactor(user.id);
  assert.equal(store.getMfaFactor(user.id)?.status, 'PENDING');
  const ok = store.verifyMfaFactor(user.id, totpNow(secret));
  assert.equal(ok.ok, true);
  assert.equal(store.getMfaFactor(user.id)?.status, 'VERIFIED');
  const bad = store.verifyMfaFactor(user.id, '000000');
  assert.equal(bad.ok, false);
});

test('ST-M00-013b: MFA secrets are encrypted rather than Base64-encoded', () => {
  const store = new TechBoutiqueStore(':memory:');
  const user = store.staffUsers.find((candidate) => candidate.role === 'SUPERADMIN')!;
  const { secret } = store.createMfaFactor(user.id);
  const factor = store.getMfaFactor(user.id)!;
  assert.notEqual(factor.secretCiphertext, Buffer.from(secret).toString('base64'));
  assert.match(factor.secretCiphertext, /^v1:/);
});

// ST-M00-014: invitation acceptance activates membership
test('ST-M00-014: invitation accept activates membership', () => {
  const store = new TechBoutiqueStore(':memory:');
  const sa = superadmin(store);
  const exploitant = store.createExploitant(sa, { name: 'Org Test', code: 'ORG-' + Math.random().toString(36).slice(2, 7).toUpperCase() });
  if (!exploitant.ok) return;
  const target = store.staffUsers.find((s) => s.active)!;
  const mem = store.createMembership(sa, {
    userId: target.id,
    organizationId: exploitant.exploitant.id,
    role: 'ADMIN',
    status: 'INVITED',
  });
  assert.equal(mem.ok, true);
  if (!mem.ok) return;

  const { token } = store.createOneTimeToken(target.id, 'INVITATION', 3600, {
    email: target.email,
    membershipId: mem.membership.id,
  });
  const consumed = store.consumeOneTimeToken(token);
  assert.equal(consumed.ok, true);
  if (!consumed.ok) return;
  const result = store.acceptInvitation(consumed.record, '');
  assert.equal(result.ok, true);
  const updated = store.getMembership(mem.membership.id);
  assert.equal(updated?.status, 'ACTIVE');
});

// ST-M00-015: invitation for unknown account rejected
test('ST-M00-015: invitation accept unknown account rejected', () => {
  const store = new TechBoutiqueStore(':memory:');
  const { record } = store.createOneTimeToken(undefined, 'INVITATION', 3600, { email: 'ghost@example.com' });
  const result = store.acceptInvitation(record, '');
  assert.equal(result.ok, false);
});
