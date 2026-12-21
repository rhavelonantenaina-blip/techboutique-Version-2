import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import { TechBoutiqueStore, dbStore } from '../backend/src/infrastructure/persistence/techboutique.store.ts';
import { createApiApp } from '../backend/src/legacy/api/legacy-api.router.ts';
import { verifyPassword } from '../backend/src/legacy/security/security.ts';

function superadmin(store: TechBoutiqueStore) {
  const u = store.staffUsers.find((s) => s.role === 'SUPERADMIN' && s.active)!;
  const { passwordHash: _omit, ...pub } = u;
  return pub;
}

let nextAdminNumber = 0;
function createBoutique(
  store: TechBoutiqueStore,
  actor: ReturnType<typeof superadmin>,
  input: { name: string; code?: string },
) {
  nextAdminNumber += 1;
  return store.createBoutique(actor, {
    ...input,
    adminName: `Admin ${nextAdminNumber}`,
    adminEmail: `boutique-admin-${nextAdminNumber}@example.mg`,
    adminPassword: 'AdminPassword2026!',
  });
}

// ST-M01-013: création valide → BROUILLON
test('ST-M01-013: create boutique BROUILLON', () => {
  const store = new TechBoutiqueStore(':memory:');
  const sa = superadmin(store);
  const res = createBoutique(store, sa, { name: 'Boutique Test', code: 'BTQ-TEST-1' });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.store.lifecycle, 'BROUILLON');
});

// ST-M01-015: code dupliqué refusé
test('ST-M01-015: duplicate code rejected', () => {
  const store = new TechBoutiqueStore(':memory:');
  const sa = superadmin(store);
  createBoutique(store, sa, { name: 'A', code: 'DUP-1' });
  const res = createBoutique(store, sa, { name: 'B', code: 'DUP-1' });
  assert.equal(res.ok, false);
});

test('ST-M01: superadmin can create boutique and edit its public about details', async () => {
  const server = http.createServer(createApiApp());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

  try {
    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'superadmin@techboutique.mg', password: 'SuperAdmin2026!' }),
    });
    assert.equal(login.status, 200);
    const { token } = await login.json() as { token: string };
    const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const initialAdminEmail = `admin-api-${Date.now()}@example.mg`;

    const incompleteCreate = await fetch(`${baseUrl}/platform/boutiques`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ name: 'Boutique sans accès', code: `NO-ADMIN-${Date.now()}` }),
    });
    assert.equal(incompleteCreate.status, 400);

    const create = await fetch(`${baseUrl}/platform/boutiques`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        name: 'Boutique API',
        code: `API-${Date.now()}`,
        city: 'Antananarivo',
        adminName: 'Admin Boutique API',
        adminEmail: initialAdminEmail,
        adminPassword: 'AdminApiPassword2026!',
      }),
    });
    assert.equal(create.status, 201);
    const createPayload = await create.json() as { boutique: { id: string } };
    const { boutique } = createPayload;
    assert.equal(JSON.stringify(createPayload).includes('AdminApiPassword2026!'), false);

    const initialAdminLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: initialAdminEmail, password: 'AdminApiPassword2026!' }),
    });
    assert.equal(initialAdminLogin.status, 200);
    const { user: createdAdmin } = await initialAdminLogin.json() as {
      user: { id: string; role: string; storeIds: string[] };
    };
    assert.equal(createdAdmin.role, 'ADMIN');
    assert.deepEqual(createdAdmin.storeIds, [boutique.id]);

    const resetAdminEmail = `admin-reset-${Date.now()}@example.mg`;
    const resetPassword = await fetch(`${baseUrl}/platform/boutiques/${boutique.id}/admins/${createdAdmin.id}/credentials`, {
      method: 'PUT',
      headers: auth,
      body: JSON.stringify({ newEmail: resetAdminEmail, newPassword: 'AdminResetPassword2026!' }),
    });
    assert.equal(resetPassword.status, 200);
    const oldPasswordLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: initialAdminEmail, password: 'AdminApiPassword2026!' }),
    });
    assert.equal(oldPasswordLogin.status, 401);
    const resetPasswordLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: resetAdminEmail, password: 'AdminResetPassword2026!' }),
    });
    assert.equal(resetPasswordLogin.status, 200);
    const { token: resetAdminToken } = await resetPasswordLogin.json() as { token: string };

    const newShopEmployeeCreate = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${resetAdminToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Employé de la nouvelle boutique',
        email: `employee-${Date.now()}@example.mg`,
        password: 'EmployeePassword2026!',
        role: 'CASHIER',
      }),
    });
    assert.equal(newShopEmployeeCreate.status, 201);
    const { user: newShopEmployee } = await newShopEmployeeCreate.json() as { user: { role: string; storeIds: string[] } };
    assert.equal(newShopEmployee.role, 'CASHIER');
    assert.deepEqual(newShopEmployee.storeIds, [boutique.id]);

    const update = await fetch(`${baseUrl}/platform/boutiques/${boutique.id}`, {
      method: 'PATCH',
      headers: auth,
      body: JSON.stringify({
        description: 'Boutique de démonstration éditoriale.',
        specialty: 'Équipement informatique',
        phone: '+261 34 00 00 00',
        openingHours: 'Lun-Sam, 9h-18h',
      }),
    });
    assert.equal(update.status, 200);
    const updated = await update.json() as { boutique: { description: string; specialty: string; phone: string; openingHours: string } };
    assert.equal(updated.boutique.description, 'Boutique de démonstration éditoriale.');
    assert.equal(updated.boutique.specialty, 'Équipement informatique');
    assert.equal(updated.boutique.phone, '+261 34 00 00 00');
    assert.equal(updated.boutique.openingHours, 'Lun-Sam, 9h-18h');

    const superadminEmployeeAttempt = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        name: 'Employé refusé',
        email: `superadmin-employee-${Date.now()}@example.mg`,
        password: 'MotDePasse2026!',
        role: 'CASHIER',
      }),
    });
    assert.equal(superadminEmployeeAttempt.status, 403);

    const adminLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin.technova@techboutique.mg', password: 'AdminNova2026!' }),
    });
    assert.equal(adminLogin.status, 200);
    const { token: adminToken } = await adminLogin.json() as { token: string };
    const adminAuth = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };
    const seededEmployeeCreate = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: adminAuth,
      body: JSON.stringify({
        name: 'Employé autorisé',
        email: `admin-employee-${Date.now()}@example.mg`,
        password: 'MotDePasse2026!',
        role: 'CASHIER',
      }),
    });
    assert.equal(seededEmployeeCreate.status, 201);
    const { user: seededEmployee } = await seededEmployeeCreate.json() as { user: { id: string } };

    const employeePromotion = await fetch(`${baseUrl}/users/${seededEmployee.id}`, {
      method: 'PATCH',
      headers: adminAuth,
      body: JSON.stringify({ role: 'ADMIN' }),
    });
    assert.equal(employeePromotion.status, 403);

    const adminEditOtherStore = await fetch(`${baseUrl}/users/usr-admin-modastyle`, {
      method: 'PATCH',
      headers: adminAuth,
      body: JSON.stringify({ active: false }),
    });
    assert.equal(adminEditOtherStore.status, 403);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});

test('only superadmin can create or update boutique details', () => {
  const store = new TechBoutiqueStore(':memory:');
  const sa = superadmin(store);
  const adminUser = store.staffUsers.find((user) => user.role === 'ADMIN' && user.active)!;
  const { passwordHash: _omit, ...admin } = adminUser;
  assert.equal(createBoutique(store, admin, { name: 'Création interdite', code: 'ABOUT-FORBIDDEN' }).ok, false);
  const boutique = createBoutique(store, sa, { name: 'Fiche protégée', code: 'ABOUT-LOCKED' });
  assert.equal(boutique.ok, true);
  if (!boutique.ok) return;

  const result = store.updateBoutique(admin, boutique.store.id, { description: 'Modification non autorisée.' });
  assert.equal(result.ok, false);
});

// ST-M01-055: motif obligatoire pour transition
test('ST-M01-055: transition requires motif', () => {
  const store = new TechBoutiqueStore(':memory:');
  const sa = superadmin(store);
  const b = createBoutique(store, sa, { name: 'M', code: 'MOTIF-1' });
  if (!b.ok) return;
  const res = store.transitionBoutique(sa, b.store.id, 'activate', '');
  assert.equal(res.ok, false);
});

// ST-M01-036/038: activation puis suspension
test('ST-M01-036/038: activate then suspend', () => {
  const store = new TechBoutiqueStore(':memory:');
  const sa = superadmin(store);
  const b = createBoutique(store, sa, { name: 'C', code: 'LIFE-1' });
  if (!b.ok) return;
  const act = store.transitionBoutique(sa, b.store.id, 'activate', 'Prête');
  assert.equal(act.ok, true);
  assert.equal(act.ok && act.store.lifecycle, 'ACTIVE');
  const susp = store.transitionBoutique(sa, b.store.id, 'suspend', 'Impayé');
  assert.equal(susp.ok, true);
  assert.equal(susp.ok && susp.store.lifecycle, 'SUSPENDUE');
});

// ST-M01-044: ACTIVE → ARCHIVEE directe refusée
test('ST-M01-044: direct ACTIVE→ARCHIVEE refused', () => {
  const store = new TechBoutiqueStore(':memory:');
  const sa = superadmin(store);
  const b = createBoutique(store, sa, { name: 'D', code: 'ARC-1' });
  if (!b.ok) return;
  store.transitionBoutique(sa, b.store.id, 'activate', 'ok');
  const res = store.transitionBoutique(sa, b.store.id, 'archive', 'clôture');
  assert.equal(res.ok, false);
});

// ST-M01-023: invitation Admin → membership INVITED + token
test('ST-M01-023: admin invitation creates membership', () => {
  const store = new TechBoutiqueStore(':memory:');
  const sa = superadmin(store);
  const b = createBoutique(store, sa, { name: 'E', code: 'INV-1' });
  if (!b.ok) return;
  const inv = store.inviteBoutiqueAdmin(sa, b.store.id, { name: 'Admin E', email: 'admin.e@example.com' });
  assert.equal(inv.ok, true);
  if (!inv.ok) return;
  assert.ok(inv.invitationToken.length > 0);
  const mem = store.memberships.find((m) => m.userId === inv.userId);
  assert.equal(mem?.status, 'INVITED');
});
<<<<<<< HEAD

test('7eme boutique: POST /stores et PUT /stores/:id/publish persistent en base et apparaissent dans /public/snapshot', async () => {
  const server = http.createServer(createApiApp());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

  let createdStoreId: string | null = null;
  let createdSubId: string | null = null;
  let platformBoutiqueId: string | null = null;
  try {
    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'superadmin@techboutique.mg', password: 'SuperAdmin2026!' }),
    });
    assert.equal(login.status, 200);
    const { token } = await login.json() as { token: string };
    const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    const slug = `boutique-7-api-${Date.now()}`;
    const createRes = await fetch(`${baseUrl}/stores`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        name: 'Boutique 7 Horizon',
        slug,
        city: 'Toamasina',
        specialty: 'Domotique & Audio',
        subscriptionPlan: 'professionnel',
      }),
    });
    assert.equal(createRes.status, 201);
    const { store: created } = await createRes.json() as {
      store: { id: string; slug: string; published: boolean; lifecycle: string; image: string; subscriptionPlan: string };
    };
    createdStoreId = created.id;
    createdSubId = dbStore.subscriptions.find((s) => s.storeId === created.id)?.id ?? null;
    assert.equal(created.slug, slug);
    assert.equal(created.subscriptionPlan, 'professionnel');
    assert.equal(created.published, false);
    assert.equal(created.lifecycle, 'BROUILLON');
    assert.ok(created.image.length > 0);

    // Présente dans la liste admin (/stores) mais pas encore dans le snapshot public
    const listRes = await fetch(`${baseUrl}/stores`, { headers: auth });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json() as { stores: Array<{ id: string }> };
    assert.ok(listBody.stores.some((s) => s.id === created.id));

    const snapBeforeRes = await fetch(`${baseUrl}/public/snapshot`);
    assert.equal(snapBeforeRes.status, 200);
    const snapBefore = await snapBeforeRes.json() as { stores: Array<{ id: string }> };
    assert.equal(snapBefore.stores.some((s) => s.id === created.id), false);

    // Publication via PUT /stores/:id/publish → passe ACTIVE + visible dans /public/snapshot
    const pubRes = await fetch(`${baseUrl}/stores/${created.id}/publish`, {
      method: 'PUT',
      headers: auth,
    });
    assert.equal(pubRes.status, 200);
    const { store: published } = await pubRes.json() as {
      store: { id: string; published: boolean; lifecycle: string; status: string };
    };
    assert.equal(published.published, true);
    assert.equal(published.status, 'active');
    assert.equal(published.lifecycle, 'ACTIVE');

    const snapAfterRes = await fetch(`${baseUrl}/public/snapshot`);
    assert.equal(snapAfterRes.status, 200);
    const snapAfter = await snapAfterRes.json() as { stores: Array<{ id: string; slug: string }> };
    assert.ok(snapAfter.stores.some((s) => s.id === created.id && s.slug === slug));

    // Activation via /platform/boutiques + /transition → aussi visible dans /public/snapshot
    const platformCreate = await fetch(`${baseUrl}/platform/boutiques`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        name: 'Boutique 7 Platform',
        code: `BTQ7-${Date.now().toString().slice(-6)}`,
        city: 'Mahajanga',
        adminName: 'Admin 7',
        adminEmail: `admin7-${Date.now()}@techboutique.mg`,
        adminPassword: 'AdminSeven2026!',
      }),
    });
    assert.equal(platformCreate.status, 201);
    const { boutique: pb } = await platformCreate.json() as { boutique: { id: string } };
    platformBoutiqueId = pb.id;
    const actRes = await fetch(`${baseUrl}/platform/boutiques/${pb.id}/transition`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ action: 'activate', motif: 'Validation 7ème boutique' }),
    });
    assert.equal(actRes.status, 200);
    const snapPlatformRes = await fetch(`${baseUrl}/public/snapshot`);
    const snapPlatform = await snapPlatformRes.json() as { stores: Array<{ id: string }> };
    assert.ok(snapPlatform.stores.some((s) => s.id === pb.id));
  } finally {
    const idsToClean = [createdStoreId, platformBoutiqueId].filter((x): x is string => Boolean(x));
    if (idsToClean.length > 0) {
      dbStore.stores = dbStore.stores.filter((s) => !idsToClean.includes(s.id));
      dbStore.subscriptions = dbStore.subscriptions.filter((s) => !idsToClean.includes(s.storeId));
      dbStore.staffUsers = dbStore.staffUsers.filter((u) => !u.storeIds.some((sid) => idsToClean.includes(sid)));
      dbStore.memberships = dbStore.memberships.filter((m) => !m.boutiqueId || !idsToClean.includes(m.boutiqueId));
    }
    if (createdSubId) {
      dbStore.subscriptions = dbStore.subscriptions.filter((s) => s.id !== createdSubId);
    }
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test('securite routes boutiques: superadmin strict, assainissement des entrees/URLs et validation stricte des plans', async () => {
  const server = http.createServer(createApiApp());
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;
  let createdStoreId: string | null = null;
  let createdSubId: string | null = null;

  try {
    const saLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'superadmin@techboutique.mg', password: 'SuperAdmin2026!' }),
    });
    assert.equal(saLogin.status, 200);
    const { token: saToken } = await saLogin.json() as { token: string };
    const saAuth = { Authorization: `Bearer ${saToken}`, 'Content-Type': 'application/json' };

    const adminLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin.technova@techboutique.mg', password: 'AdminNova2026!' }),
    });
    assert.equal(adminLogin.status, 200);
    const { token: adminToken } = await adminLogin.json() as { token: string };
    const adminAuth = { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' };

    const existingStoreId = dbStore.stores[0]!.id;

    // 1. Admin boutique refusé sur toutes les routes superadmin de gestion des boutiques
    assert.equal((await fetch(`${baseUrl}/stores`, { headers: adminAuth })).status, 403);
    assert.equal(
      (await fetch(`${baseUrl}/stores`, { method: 'POST', headers: adminAuth, body: JSON.stringify({ name: 'Non autorisée' }) })).status,
      403,
    );
    assert.equal(
      (await fetch(`${baseUrl}/stores/${existingStoreId}`, { method: 'PUT', headers: adminAuth, body: JSON.stringify({ verified: true }) })).status,
      403,
    );
    assert.equal(
      (await fetch(`${baseUrl}/stores/${existingStoreId}/publish`, { method: 'PUT', headers: adminAuth })).status,
      403,
    );
    assert.equal((await fetch(`${baseUrl}/platform/boutiques`, { headers: adminAuth })).status, 403);
    assert.equal(
      (await fetch(`${baseUrl}/platform/boutiques/${existingStoreId}/transition`, {
        method: 'POST',
        headers: adminAuth,
        body: JSON.stringify({ action: 'suspend', motif: 'Tentative non autorisée' }),
      })).status,
      403,
    );

    // 2. Plan d'abonnement invalide rejeté strictement (400) avant toute écriture
    const badPlanCreate = await fetch(`${baseUrl}/stores`, {
      method: 'POST',
      headers: saAuth,
      body: JSON.stringify({ name: 'Boutique Plan Invalide', subscriptionPlan: 'pro' }),
    });
    assert.equal(badPlanCreate.status, 400);

    const badPlanUpdate = await fetch(`${baseUrl}/stores/${existingStoreId}`, {
      method: 'PUT',
      headers: saAuth,
      body: JSON.stringify({ subscriptionPlan: 'gratuit-illimite' }),
    });
    assert.equal(badPlanUpdate.status, 400);

    // 3. URLs d'image dangereuses rejetées (400)
    for (const unsafeUrl of ['javascript:alert(1)', 'data:image/svg+xml,<svg/>', '//evil.example/a.png']) {
      const res = await fetch(`${baseUrl}/stores`, {
        method: 'POST',
        headers: saAuth,
        body: JSON.stringify({ name: 'Boutique Image Unsafe', image: unsafeUrl }),
      });
      assert.equal(res.status, 400, `URL interdite non bloquée : ${unsafeUrl}`);
    }

    // 4. Assainissement des caractères de contrôle et refus de publication d'une boutique suspendue
    const cleanCreate = await fetch(`${baseUrl}/stores`, {
      method: 'POST',
      headers: saAuth,
      body: JSON.stringify({
        name: '  Boutique\u0000\u0007 Propre  ',
        slug: `boutique-sec-${Date.now()}`,
        city: 'Mahajanga\u0000',
        specialty: 'Audio\u001F Pro',
        subscriptionPlan: 'essentiel',
      }),
    });
    assert.equal(cleanCreate.status, 201);
    const { store: cleaned } = await cleanCreate.json() as {
      store: { id: string; name: string; city: string; specialty: string };
    };
    createdStoreId = cleaned.id;
    createdSubId = dbStore.subscriptions.find((s) => s.storeId === cleaned.id)?.id ?? null;
    assert.equal(cleaned.name, 'Boutique Propre');
    assert.equal(cleaned.city, 'Mahajanga');
    assert.equal(cleaned.specialty, 'Audio Pro');

    const badStatus = await fetch(`${baseUrl}/stores/${cleaned.id}`, {
      method: 'PUT',
      headers: saAuth,
      body: JSON.stringify({ status: 'hacked' }),
    });
    assert.equal(badStatus.status, 400);

    const suspendRes = await fetch(`${baseUrl}/stores/${cleaned.id}`, {
      method: 'PUT',
      headers: saAuth,
      body: JSON.stringify({ status: 'suspended' }),
    });
    assert.equal(suspendRes.status, 200);

    const publishSuspended = await fetch(`${baseUrl}/stores/${cleaned.id}/publish`, {
      method: 'PUT',
      headers: saAuth,
    });
    assert.equal(publishSuspended.status, 400);
  } finally {
    if (createdStoreId) {
      dbStore.stores = dbStore.stores.filter((s) => s.id !== createdStoreId);
      dbStore.subscriptions = dbStore.subscriptions.filter((s) => s.storeId !== createdStoreId);
    }
    if (createdSubId) {
      dbStore.subscriptions = dbStore.subscriptions.filter((s) => s.id !== createdSubId);
    }
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  }
});

test('transitionBoutique refuse les roles non superadmin', () => {
  const store = new TechBoutiqueStore(':memory:');
  const sa = superadmin(store);
  const b = createBoutique(store, sa, { name: 'Protected Transition', code: 'PROT-TR-1' });
  assert.equal(b.ok, true);
  if (!b.ok) return;
  const adminUser = store.staffUsers.find((user) => user.role === 'ADMIN' && user.active)!;
  const { passwordHash: _omit, ...admin } = adminUser;
  const denied = store.transitionBoutique(admin, b.store.id, 'activate', 'Tentative admin');
  assert.equal(denied.ok, false);
});

test('7eme boutique: persistance SQLite reelle (Techzone IT Solution initiale puis ajout 8eme boutique) et presence dans getPublicSnapshot apres redemarrage', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-7th-store-'));
  const dbPath = path.join(tmpDir, 'test.sqlite');
  const prevSeedMode = process.env.SEED_MODE;
  process.env.SEED_MODE = 'real';
  try {
    const store1 = new TechBoutiqueStore(dbPath);
    assert.equal(store1.stores.length, 7);
    assert.equal(store1.getPublicSnapshot().stores.length, 7);
    const seventh = store1.stores.find((s) => s.slug === 'techzone-it-solution');
    assert.ok(seventh, 'Techzone IT Solution doit être initialisée en SEED_MODE=real');
    assert.equal(seventh?.name, 'Techzone IT Solution');
    assert.equal(seventh?.city, 'Fianarantsoa');
    assert.equal(seventh?.address, 'Anjoma Center, Fianarantsoa');
    assert.equal(seventh?.phone, '+261 34 00 000 00');
    assert.equal(seventh?.specialty, 'IT');
    assert.ok(seventh?.image.length > 0);
    const seventhAdmin = store1.staffUsers.find(
      (u) => u.email.toLowerCase() === 'admin.techzone-it-solution@techboutique.mg',
    );
    assert.ok(seventhAdmin, 'Admin Techzone IT Solution doit être créé en SEED_MODE=real');
    assert.equal(seventhAdmin?.role, 'ADMIN');
    assert.equal(seventhAdmin?.active, true);
    assert.deepEqual(seventhAdmin?.storeIds, [seventh!.id]);
    assert.equal(verifyPassword('Admin2026!', seventhAdmin!.passwordHash), true);

    const sa = superadmin(store1);
    const created = store1.createBoutique(sa, {
      name: 'ElectroSud Tuléar',
      code: 'ELECTRO-TUL-8',
      city: 'Toliara',
      adminName: 'Admin ElectroSud',
      adminEmail: 'admin.electrosud@techboutique.mg',
      adminPassword: 'AdminElectro2026!',
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;

    assert.equal(store1.stores.length, 8);
    assert.equal(store1.getPublicSnapshot().stores.length, 7);
    assert.ok(created.store.image.length > 0);

    const activated = store1.transitionBoutique(sa, created.store.id, 'activate', 'Ouverture officielle');
    assert.equal(activated.ok, true);
    assert.equal(store1.getPublicSnapshot().stores.length, 8);

    // Recharge depuis le fichier SQLite (simulation redémarrage serveur en SEED_MODE=real)
    const store2 = new TechBoutiqueStore(dbPath);
    assert.equal(store2.stores.length, 8);
    const snap2 = store2.getPublicSnapshot();
    assert.equal(snap2.stores.length, 8);
    assert.ok(snap2.stores.some((s) => s.id === created.store.id && s.name === 'ElectroSud Tuléar'));
    assert.ok(snap2.stores.some((s) => s.slug === 'techzone-it-solution' && s.name === 'Techzone IT Solution'));
  } finally {
    if (prevSeedMode === undefined) {
      delete process.env.SEED_MODE;
    } else {
      process.env.SEED_MODE = prevSeedMode;
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
=======
>>>>>>> dc1a495 (modif)
