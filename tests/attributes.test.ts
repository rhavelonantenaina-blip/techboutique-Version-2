import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../backend/src/legacy/api/legacy-api.router.ts';
import { dbStore } from '../backend/src/infrastructure/persistence/techboutique.store.ts';
import { hasPermission } from '../shared/rules.ts';
import type { AttributeDefinition, Category } from '../shared/types.ts';

async function withTestServer(fn: (baseUrl: string) => Promise<void>) {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await fn(`http://127.0.0.1:${port}/api/v1`);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('attributes API: full lifecycle, sanitization, multi-category, activate/deactivate, options, duplicate & RBAC', async () => {
  await withTestServer(async (baseUrl) => {
    const loginRes = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin.technova@techboutique.mg', password: 'AdminNova2026!' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = (await loginRes.json()) as { token: string };
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };

    const cats = dbStore.categories.slice(0, 2);
    assert.equal(cats.length, 2, 'Need at least 2 categories for multi-category test');
    const [catA, catB] = cats;
    const key = `TEST_ATTR_${Date.now().toString(36).toUpperCase()}`;

    // 1. Invalid fieldType must fail 400
    const badTypeRes = await fetch(`${baseUrl}/attributes`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        categoryId: catA.id,
        attribute: { key, label: 'Bad', fieldType: 'script' },
      }),
    });
    assert.equal(badTypeRes.status, 400);

    // 2. Multi-category create with rich metadata
    const createRes = await fetch(`${baseUrl}/attributes`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        categoryIds: [catA.id, catB.id],
        attribute: {
          key: key.toLowerCase(),
          label: 'Puissance alimentation',
          fieldType: 'select',
          unit: 'W',
          groupId: 'Energie',
          order: 12,
          description: 'Puissance nominale en watts',
          placeholder: 'Ex: 65 W',
          defaultValue: '65 W',
          values: ['45 W', '65 W', '65 W', '  100 W  '],
          filterable: true,
          comparable: true,
          required: false,
          variantAxis: false,
          storeVisible: true,
          active: true,
        },
      }),
    });
    assert.equal(createRes.status, 201);
    const created = (await createRes.json()) as {
      category: Category;
      categories: Category[];
    };
    assert.equal(created.categories.length, 2);
    const createdAttr = created.category.attributes?.find((a) => a.key === key) as AttributeDefinition;
    assert.ok(createdAttr);
    assert.deepEqual(createdAttr.values, ['45 W', '65 W', '100 W']);
    assert.equal(createdAttr.groupId, 'Energie');
    assert.equal(createdAttr.description, 'Puissance nominale en watts');
    assert.equal(createdAttr.placeholder, 'Ex: 65 W');
    assert.equal(createdAttr.defaultValue, '65 W');
    assert.equal(createdAttr.active, true);
    assert.equal(createdAttr.storeVisible, true);

    // 3. Deactivate must actually set attr.active = false
    const deactRes = await fetch(`${baseUrl}/attributes/${catA.id}/${key}/deactivate`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(deactRes.status, 200);
    const deactData = (await deactRes.json()) as { category: Category };
    assert.equal(deactData.category.attributes?.find((a) => a.key === key)?.active, false);

    // 4. Activate must actually set attr.active = true
    const actRes = await fetch(`${baseUrl}/attributes/${catA.id}/${key}/activate`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(actRes.status, 200);
    const actData = (await actRes.json()) as { category: Category };
    assert.equal(actData.category.attributes?.find((a) => a.key === key)?.active, true);

    // 5. PATCH with stale version -> 409 conflict
    const staleRes = await fetch(`${baseUrl}/attributes/${catA.id}/${key}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ version: 0, label: 'Nope' }),
    });
    assert.equal(staleRes.status, 409);

    // 6. PATCH updating metadata & visibility
    const currentVersion = actData.category.version ?? 1;
    const patchRes = await fetch(`${baseUrl}/attributes/${catA.id}/${key}`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        version: currentVersion,
        label: 'Puissance bloc secteur',
        description: 'Mise à jour aide',
        placeholder: 'Choisir une puissance',
        defaultValue: '100 W',
        groupId: 'Alimentation',
        order: 3,
        storeVisible: false,
        active: false,
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchedCat = ((await patchRes.json()) as { category: Category }).category;
    const patchedAttr = patchedCat.attributes?.find((a) => a.key === key);
    assert.equal(patchedAttr?.label, 'Puissance bloc secteur');
    assert.equal(patchedAttr?.description, 'Mise à jour aide');
    assert.equal(patchedAttr?.placeholder, 'Choisir une puissance');
    assert.equal(patchedAttr?.defaultValue, '100 W');
    assert.equal(patchedAttr?.groupId, 'Alimentation');
    assert.equal(patchedAttr?.order, 3);
    assert.equal(patchedAttr?.storeVisible, false);
    assert.equal(patchedAttr?.active, false);

    // 7. Options add / duplicate / remove
    const optAddRes = await fetch(`${baseUrl}/attributes/${catA.id}/${key}/options`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ value: '  140 W  ' }),
    });
    assert.equal(optAddRes.status, 201);
    const optDupRes = await fetch(`${baseUrl}/attributes/${catA.id}/${key}/options`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ value: '140 W' }),
    });
    assert.equal(optDupRes.status, 409);
    const optDelRes = await fetch(
      `${baseUrl}/attributes/${catA.id}/${key}/options/${encodeURIComponent('140 W')}`,
      { method: 'DELETE', headers: authHeaders },
    );
    assert.equal(optDelRes.status, 200);

    // 8. Duplicate attribute with idempotency key
    const dupRes = await fetch(`${baseUrl}/attributes/${catA.id}/${key}/duplicate`, {
      method: 'POST',
      headers: {
        ...authHeaders,
        'Idempotency-Key': `dup-test-${key}`,
      },
    });
    assert.equal(dupRes.status, 201);
    const dupCat = ((await dupRes.json()) as { category: Category }).category;
    const copyAttr = dupCat.attributes?.find((a) => a.key.startsWith(`${key}_COPY_`));
    assert.ok(copyAttr);
    assert.equal(copyAttr.active, true);

    // Cleanup created test attributes
    for (const delTarget of [
      [catA.id, key],
      [catB.id, key],
      [catA.id, copyAttr.key],
    ] as const) {
      const delRes = await fetch(`${baseUrl}/attributes/${delTarget[0]}/${delTarget[1]}`, {
        method: 'DELETE',
        headers: authHeaders,
      });
      assert.equal(delRes.status, 200);
    }

    // 9. Verify MANAGER (Responsable) has operational attribute rights without destructive delete
    const manager = dbStore.staffUsers.find((u) => u.role === 'MANAGER');
    if (manager) {
      const { passwordHash: _omit, ...pubManager } = manager;
      assert.equal(hasPermission(pubManager, 'attribute.read'), true);
      assert.equal(hasPermission(pubManager, 'attribute.create'), true);
      assert.equal(hasPermission(pubManager, 'attribute.update'), true);
      assert.equal(hasPermission(pubManager, 'attribute.manage_values'), true);
      assert.equal(hasPermission(pubManager, 'attribute.activate'), true);
      assert.equal(hasPermission(pubManager, 'attribute.deactivate'), true);
      assert.equal(hasPermission(pubManager, 'attribute.delete'), false);
    }
  });
});
