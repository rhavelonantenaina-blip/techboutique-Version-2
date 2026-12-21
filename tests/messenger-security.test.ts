import assert from 'node:assert/strict';
import test from 'node:test';
import { TechBoutiqueStore } from '../backend/src/infrastructure/persistence/techboutique.store.ts';

function pub(store: TechBoutiqueStore, role: string, storeId?: string) {
  const u = store.staffUsers.find(
    (s) => s.role === role && s.active && (!storeId || s.storeIds.includes(storeId)),
  )!;
  const { passwordHash: _omit, ...p } = u;
  return p;
}

// ST-MSG-001: Admin ↔ Superadmin allowed
test('ST-MSG-001: admin↔superadmin conversation allowed', () => {
  const store = new TechBoutiqueStore(':memory:');
  const admin = pub(store, 'ADMIN');
  const superadmin = pub(store, 'SUPERADMIN');
  const res = store.createMessengerConversation(
    { type: 'staff', id: admin.id },
    { kind: 'ADMIN_SUPERADMIN', participantType: 'staff', participantId: superadmin.id },
  );
  assert.equal(res.ok, true);
});

// ST-MSG-002: Admin ↔ Admin forbidden
test('ST-MSG-002: admin↔admin forbidden', () => {
  const store = new TechBoutiqueStore(':memory:');
  const admin1 = pub(store, 'ADMIN');
  const admin2 = store.staffUsers.find((s) => s.role === 'ADMIN' && s.active && s.id !== admin1.id)!;
  const res = store.createMessengerConversation(
    { type: 'staff', id: admin1.id },
    { kind: 'ADMIN_STAFF', participantType: 'staff', participantId: admin2.id },
  );
  assert.equal(res.ok, false);
});

// ST-MSG-003: Admin ↔ employee (same store) allowed
test('ST-MSG-003: admin↔employee same store allowed', () => {
  const store = new TechBoutiqueStore(':memory:');
  const admin = pub(store, 'ADMIN');
  const employee = pub(store, 'CASHIER', admin.storeIds[0]);
  const res = store.createMessengerConversation(
    { type: 'staff', id: admin.id },
    { kind: 'ADMIN_STAFF', participantType: 'staff', participantId: employee.id },
  );
  assert.equal(res.ok, true);
});

// ST-MSG-004: Admin ↔ client (complaint) allowed
test('ST-MSG-004: admin↔client conversation allowed', () => {
  const store = new TechBoutiqueStore(':memory:');
  const admin = pub(store, 'ADMIN');
  const client = store.clientAccounts[0];
  const res = store.createMessengerConversation(
    { type: 'staff', id: admin.id },
    { kind: 'ADMIN_CLIENT', participantType: 'client', participantId: client.id, subject: 'Réclamation' },
  );
  assert.equal(res.ok, true);
});

// ST-MSG-005: posting creates a notification + unread for the other participant
test('ST-MSG-005: message notifies other participant', () => {
  const store = new TechBoutiqueStore(':memory:');
  const admin = pub(store, 'ADMIN');
  const superadmin = pub(store, 'SUPERADMIN');
  const conv = store.createMessengerConversation(
    { type: 'staff', id: admin.id },
    { kind: 'ADMIN_SUPERADMIN', participantType: 'staff', participantId: superadmin.id },
  );
  assert.equal(conv.ok, true);
  if (!conv.ok) return;
  const sent = store.postMessengerMessage({ type: 'staff', id: admin.id }, conv.conversation.id, { body: 'Hello' });
  assert.equal(sent.ok, true);
  assert.equal(store.unreadMessengerCount({ type: 'staff', id: superadmin.id }), 1);
  assert.equal(store.unreadMessengerCount({ type: 'staff', id: admin.id }), 0);
});

// ST-MSG-006: non-participant cannot read
test('ST-MSG-006: non-participant denied', () => {
  const store = new TechBoutiqueStore(':memory:');
  const admin = pub(store, 'ADMIN');
  const superadmin = pub(store, 'SUPERADMIN');
  const other = pub(store, 'MANAGER');
  const conv = store.createMessengerConversation(
    { type: 'staff', id: admin.id },
    { kind: 'ADMIN_SUPERADMIN', participantType: 'staff', participantId: superadmin.id },
  );
  assert.equal(conv.ok, true);
  if (!conv.ok) return;
  const res = store.getMessengerMessages({ type: 'staff', id: other.id }, conv.conversation.id);
  assert.equal(res.ok, false);
});

test('ST-MSG-006b: a staff attachment is unavailable to a non-participant', () => {
  const store = new TechBoutiqueStore(':memory:');
  const admin = pub(store, 'ADMIN');
  const superadmin = pub(store, 'SUPERADMIN');
  const other = pub(store, 'MANAGER');
  const sent = store.sendStaffMessage(admin, {
    recipientId: superadmin.id,
    body: '',
    attachment: { id: 'att-private', name: 'private.pdf', type: 'application/pdf', size: 12, url: '/messaging/files/att-private' },
  });
  assert.equal(sent.ok, true);
  assert.equal(store.canStaffAccessAttachment(superadmin.id, 'att-private'), true);
  assert.equal(store.canStaffAccessAttachment(other.id, 'att-private'), false);
});

// ST-MSG-007: client can open a complaint conversation with an admin
test('ST-MSG-007: client complaint conversation', () => {
  const store = new TechBoutiqueStore(':memory:');
  const admin = pub(store, 'ADMIN');
  const client = store.clientAccounts[0];
  const res = store.createMessengerConversation(
    { type: 'client', id: client.id },
    { kind: 'ADMIN_CLIENT', participantType: 'staff', participantId: admin.id, subject: 'Panier' },
  );
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.conversation.kind, 'ADMIN_CLIENT');
  const listed = store.listMessengerConversationsForClient(client.id);
  assert.equal(listed.length, 1);
});
