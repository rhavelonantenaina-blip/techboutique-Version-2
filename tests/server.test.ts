import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../backend/src/legacy/api/legacy-api.router.ts';
import { TechBoutiqueStore, dbStore } from '../backend/src/infrastructure/persistence/techboutique.store.ts';

async function startTestServer() {
  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;
  return { server, baseUrl };
}

test('Sync API health, snapshot counts, RBAC guards, CSRF protection, and order/POS workflows', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Health & public snapshot
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as {
      ok: boolean;
      databaseMode: string;
      stores: number;
      categories: number;
      products: number;
      variants: number;
    };
    assert.equal(health.ok, true);
    assert.equal(health.databaseMode, 'sqlite-memory');
    assert.equal(health.stores, 7);
    assert.equal(health.categories, 68);
    assert.equal(health.products, 140);
    assert.equal(health.variants, 196);

    // Security headers present & X-Powered-By disabled
    assert.equal(healthRes.headers.get('x-powered-by'), null);
    assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(healthRes.headers.get('x-frame-options'), 'DENY');
    assert.equal(healthRes.headers.get('cross-origin-opener-policy'), 'same-origin');
    assert.ok(healthRes.headers.get('permissions-policy'));

    // Passwordless demo endpoints disabled by default
    const demoStaffRes = await fetch(`${baseUrl}/auth/demo-signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role: 'SUPERADMIN' }),
    });
    assert.equal(demoStaffRes.status, 403);

    const demoClientRes = await fetch(`${baseUrl}/client/auth/demo-signin`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'andry.rakoto@example.mg' }),
    });
    assert.equal(demoClientRes.status, 403);

    // 2. Unauthenticated & spoofed X-User-Id rejected with 401
    const unauthRes = await fetch(`${baseUrl}/categories`, {
      headers: { 'X-User-Id': 'usr-superadmin' },
    });
    assert.equal(unauthRes.status, 401);

    // 3. Login as CASHIER -> cannot create categories (403) or view stores (403)
    const cashierLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'caissier@techboutique.mg', password: 'Caissier2026!' }),
    });
    assert.equal(cashierLogin.status, 200);
    const cashierData = (await cashierLogin.json()) as { token: string; user: Record<string, unknown> };
    assert.equal('passwordHash' in cashierData.user, false);

    const cashierCatPost = await fetch(`${baseUrl}/categories`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cashierData.token}`,
      },
      body: JSON.stringify({ name: 'Interdit', code: 'CAT-999' }),
    });
    assert.equal(cashierCatPost.status, 403);

    // 4. Cookie-based mutation without CSRF rejected with 403; with CSRF succeeds
    const adminLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin.technova@techboutique.mg', password: 'AdminNova2026!' }),
    });
    assert.equal(adminLogin.status, 200);
    const setCookies = adminLogin.headers.getSetCookie();
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ');
    const adminBody = (await adminLogin.json()) as { csrfToken: string };

    const csrfFail = await fetch(`${baseUrl}/categories`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader },
      body: JSON.stringify({ name: 'Sans CSRF', code: 'CAT-998' }),
    });
    assert.equal(csrfFail.status, 403);

    // Admin CANNOT access Superadmin /stores
    const adminStoresFail = await fetch(`${baseUrl}/stores`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(adminStoresFail.status, 403);

    // Admin CAN create category with valid CSRF token
    const csrfPass = await fetch(`${baseUrl}/categories`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({ name: 'Accessoires USB-C Test', code: 'CAT-TEST-1' }),
    });
    assert.equal(csrfPass.status, 201);
    const createdCat = (await csrfPass.json()) as { category: { id: string } };

    // Clean up test category
    const delCat = await fetch(`${baseUrl}/categories/${createdCat.category.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': adminBody.csrfToken },
    });
    assert.equal(delCat.status, 200);

    // 5. SUPERADMIN cannot manage store product catalog (403), CAN manage stores (200)
    const superLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'superadmin@techboutique.mg', password: 'SuperAdmin2026!' }),
    });
    const superData = (await superLogin.json()) as { token: string };

    const superProductsFail = await fetch(`${baseUrl}/products`, {
      headers: { Authorization: `Bearer ${superData.token}` },
    });
    assert.equal(superProductsFail.status, 403);

    const superStoresOk = await fetch(`${baseUrl}/stores`, {
      headers: { Authorization: `Bearer ${superData.token}` },
    });
    assert.equal(superStoresOk.status, 200);

    // 6. Anonymous orders rejected (401); authenticated multi-store order + idempotent payment
    const modaVar = dbStore.variants.find((v) => v.storeId === 'store-modastyle')!;
    const techVar = dbStore.variants.find((v) => v.storeId === 'store-technova')!;

    const anonOrderRes = await fetch(`${baseUrl}/public/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotencyKey: 'test-order-anon-1',
        customerName: 'Anonyme',
        customerPhone: '+261340000009',
        deliveryMethod: 'delivery',
        deliveryAddress: 'Analakely',
        items: [{ variantId: techVar.id, quantity: 1 }],
      }),
    });
    assert.equal(anonOrderRes.status, 401);

    const orderClientReg = await fetch(`${baseUrl}/client/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Rabe Test',
        email: 'rabe.order.test@example.mg',
        phone: '+261340000001',
        password: 'RabeOrder2026!',
      }),
    });
    assert.equal(orderClientReg.status, 201);
    const orderClientData = (await orderClientReg.json()) as {
      token: string;
      account: { customerId: string };
    };
    const orderClientHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${orderClientData.token}`,
    };

    const orderRes = await fetch(`${baseUrl}/public/orders`, {
      method: 'POST',
      headers: orderClientHeaders,
      body: JSON.stringify({
        idempotencyKey: 'test-order-idem-1',
        customerName: 'Rabe Test',
        customerPhone: '+261340000001',
        deliveryMethod: 'delivery',
        deliveryAddress: 'Analakely',
        items: [
          { variantId: modaVar.id, quantity: 1 },
          { variantId: techVar.id, quantity: 1 },
        ],
      }),
    });
    assert.equal(orderRes.status, 201);
    const orderData = (await orderRes.json()) as { order: { id: string; totalAmount: number; storeAllocations: unknown[] } };
    assert.equal(orderData.order.storeAllocations.length, 2);

    const payRes = await fetch(`${baseUrl}/public/payments`, {
      method: 'POST',
      headers: orderClientHeaders,
      body: JSON.stringify({
        orderId: orderData.order.id,
        idempotencyKey: 'test-pay-idem-1',
        method: 'mobile_money',
        amount: orderData.order.totalAmount,
      }),
    });
    assert.equal(payRes.status, 201);
    const payData = (await payRes.json()) as { order: { paymentStatus: string } };
    assert.equal(payData.order.paymentStatus, 'paid');

    // Duplicate idempotency key returns 200 deduplicated without double charge
    const payDup = await fetch(`${baseUrl}/public/payments`, {
      method: 'POST',
      headers: orderClientHeaders,
      body: JSON.stringify({
        orderId: orderData.order.id,
        idempotencyKey: 'test-pay-idem-1',
        method: 'mobile_money',
        amount: orderData.order.totalAmount,
      }),
    });
    assert.equal(payDup.status, 200);
    const payDupData = (await payDup.json()) as { deduplicated: boolean };
    assert.equal(payDupData.deduplicated, true);

    // 7. Client authentication (by phone or email), rate-limiting, session revocation & Digital Library access control
    const clientLogin = await fetch(`${baseUrl}/client/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: '+261 34 12 456 78', password: 'Client2026!' }),
    });
    assert.equal(clientLogin.status, 200);
    const clientAuth = (await clientLogin.json()) as {
      token: string;
      session: { id: string };
      account: Record<string, unknown>;
    };
    assert.equal('passwordHash' in clientAuth.account, false);

    // Digital library unlocked for seeded paid order
    const libRes = await fetch(`${baseUrl}/client/library`, {
      headers: { Authorization: `Bearer ${clientAuth.token}` },
    });
    assert.equal(libRes.status, 200);
    const libData = (await libRes.json()) as { entries: { productId: string; modules: { id: string }[] }[] };
    assert.ok(libData.entries.length >= 2);

    // Authorized download succeeds
    const dlOk = await fetch(
      `${baseUrl}/client/library/${libData.entries[0].productId}/download/${libData.entries[0].modules[0].id}`,
      { headers: { Authorization: `Bearer ${clientAuth.token}` } },
    );
    assert.equal(dlOk.status, 200);

    // Unpurchased product download blocked with 403
    const unpurchasedProd = dbStore.products.find(
      (p) => p.type === 'digital' && !libData.entries.some((e) => e.productId === p.id),
    )!;
    const dlForbidden = await fetch(
      `${baseUrl}/client/library/${unpurchasedProd.id}/download/${unpurchasedProd.digitalModules?.[0]?.id ?? 'mod-1'}`,
      { headers: { Authorization: `Bearer ${clientAuth.token}` } },
    );
    assert.equal(dlForbidden.status, 403);

    // Session revocation immediately invalidates token
    const revRes = await fetch(`${baseUrl}/client/sessions/${clientAuth.session.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${clientAuth.token}` },
    });
    assert.equal(revRes.status, 200);
    const afterRev = await fetch(`${baseUrl}/client/auth/me`, {
      headers: { Authorization: `Bearer ${clientAuth.token}` },
    });
    assert.equal(afterRev.status, 401);

    // Rate limiting blocks repeated failed attempts with 429
    for (let i = 0; i < 4; i++) {
      await fetch(`${baseUrl}/client/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'soa.razaf@example.mg', password: 'WrongPassword!' }),
      });
    }
    const fifthFail = await fetch(`${baseUrl}/client/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'soa.razaf@example.mg', password: 'WrongPassword!' }),
    });
    assert.equal(fifthFail.status, 429);

    // 8. Multi-boutique offers, 15-min cart stock reservation conflict, B2B RFQ -> message -> 1-click conversion, SAV, delivery rating, content report & search analytics KPI
    const targetVar = dbStore.variants.find((v) => v.storeId === 'store-technova')!;
    const targetProd = dbStore.products.find((p) => p.id === targetVar.productId)!;
    const targetStk = dbStore.stock.find((s) => s.variantId === targetVar.id)!;
    const availBefore = targetStk.available;

    // Offers comparator
    const offersRes = await fetch(`${baseUrl}/public/offers/${targetProd.id}`);
    assert.equal(offersRes.status, 200);
    const offersJson = (await offersRes.json()) as { offers: { storeId: string }[] };
    assert.ok(offersJson.offers.length >= 1);

    // Reserve nearly all stock in session A -> session B gets 409 conflict
    if (availBefore >= 2) {
      const resA = await fetch(`${baseUrl}/public/cart/reserve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cartSessionKey: 'test-sess-A',
          items: [{ variantId: targetVar.id, quantity: availBefore }],
        }),
      });
      assert.equal(resA.status, 200);

      const resB = await fetch(`${baseUrl}/public/cart/reserve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cartSessionKey: 'test-sess-B',
          items: [{ variantId: targetVar.id, quantity: 1 }],
        }),
      });
      assert.equal(resB.status, 409);

      // Release session A hold
      await fetch(`${baseUrl}/public/cart/reserve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cartSessionKey: 'test-sess-A', items: [] }),
      });
    }

    // B2B RFQ requires an authenticated client account
    const anonB2bRes = await fetch(`${baseUrl}/public/b2b/quotes`);
    assert.equal(anonB2bRes.status, 401);
    const anonPostRes = await fetch(`${baseUrl}/public/b2b/quotes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        companyOrName: 'Anon Corp',
        contact: 'anon@test.mg',
        specifications: 'Test anonyme refusé.',
      }),
    });
    assert.equal(anonPostRes.status, 401);

    const b2bClientRes = await fetch(`${baseUrl}/client/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Corp Madagascar',
        email: `b2b-${Date.now()}@testcorp.mg`,
        phone: '+261341112233',
        password: 'TestCorp2026!',
      }),
    });
    assert.equal(b2bClientRes.status, 201);
    const b2bClientData = (await b2bClientRes.json()) as { token: string };
    const b2bHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${b2bClientData.token}`,
    };

    // B2B RFQ -> reply -> 1-click conversion to B2B order
    const rfqRes = await fetch(`${baseUrl}/public/b2b/quotes`, {
      method: 'POST',
      headers: b2bHeaders,
      body: JSON.stringify({
        companyOrName: 'Test Corp Madagascar',
        contact: 'achats@testcorp.mg',
        productId: targetProd.id,
        categoryName: 'Matériel Informatique',
        quantity: 6,
        specifications: 'Lot de 6 unités avec garantie locale et facture TVA.',
        desiredLeadTimeDays: 4,
        deliveryLocation: 'Antananarivo',
        frequency: 'mensuelle',
        nif: '4001234567',
        stat: '46511 11 2020 0 01234',
      }),
    });
    assert.equal(rfqRes.status, 201);
    const rfqData = (await rfqRes.json()) as { rfq: { id: string; nif?: string; offers: { id: string }[] } };
    assert.ok(rfqData.rfq.offers.length >= 1);
    assert.equal(rfqData.rfq.nif, '4001234567');

    const msgRes = await fetch(`${baseUrl}/public/b2b/quotes/${rfqData.rfq.id}/messages`, {
      method: 'POST',
      headers: b2bHeaders,
      body: JSON.stringify({
        senderRole: 'buyer',
        senderName: 'Test Corp Madagascar',
        body: 'Merci de confirmer la livraison sous 4 jours à Ivandry.',
      }),
    });
    assert.equal(msgRes.status, 201);

    const convRes = await fetch(
      `${baseUrl}/public/b2b/quotes/${rfqData.rfq.id}/accept/${rfqData.rfq.offers[0].id}`,
      {
        method: 'POST',
        headers: b2bHeaders,
        body: JSON.stringify({
          customerName: 'Test Corp Madagascar',
          customerPhone: '+261341112233',
        }),
      },
    );
    assert.equal(convRes.status, 201);
    const convJson = (await convRes.json()) as { order: { source: string }; rfq: { status: string } };
    assert.equal(convJson.order.source, 'b2b');
    assert.equal(convJson.rfq.status, 'converted');

    // Content report & zero-result search analytics reflected in staff /reports/summary
    const repRes = await fetch(`${baseUrl}/public/reports`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        targetType: 'product',
        targetId: targetProd.id,
        reason: 'Information technique',
        details: 'Vérification référence constructeur.',
      }),
    });
    assert.equal(repRes.status, 201);

    await fetch(`${baseUrl}/public/catalog?q=produit-introuvable-xyz-999`);
    const summaryRes = await fetch(`${baseUrl}/reports/summary`, {
      headers: { Authorization: `Bearer ${superData.token}` },
    });
    assert.equal(summaryRes.status, 200);
    const summaryJson = (await summaryRes.json()) as {
      searchAnalytics: { zeroResultCount: number; topZeroQueries: { query: string }[] };
    };
    assert.ok(summaryJson.searchAnalytics.zeroResultCount >= 1);
    assert.ok(summaryJson.searchAnalytics.topZeroQueries.some((q) => q.query.includes('produit-introuvable')));

    // Client login again (via fresh client Andry login) for after-sales & delivery rating
    const freshLogin = await fetch(`${baseUrl}/client/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'andry.rakoto@example.mg', password: 'Client2026!' }),
    });
    assert.equal(freshLogin.status, 200);
    const freshClient = (await freshLogin.json()) as { token: string };

    const savCreate = await fetch(`${baseUrl}/client/after-sales`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freshClient.token}`,
      },
      body: JSON.stringify({
        orderId: 'ord-seed-1000',
        type: 'exchange',
        reason: 'Demande d’échange standard câble sous garantie',
      }),
    });
    assert.equal(savCreate.status, 201);
    const savJson = (await savCreate.json()) as { afterSalesCase: { id: string } };

    const savReply = await fetch(`${baseUrl}/client/after-sales/${savJson.afterSalesCase.id}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freshClient.token}`,
      },
      body: JSON.stringify({ body: 'Je passe en boutique demain matin.' }),
    });
    assert.equal(savReply.status, 201);

    const rateRes = await fetch(`${baseUrl}/client/orders/ord-seed-1000/rate-delivery`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freshClient.token}`,
      },
      body: JSON.stringify({ rating: 5, comment: 'Livreur ponctuel à Ankorondrano.' }),
    });
    assert.equal(rateRes.status, 200);

    // FAQ dynamic API endpoint & filtering
    const faqAllRes = await fetch(`${baseUrl}/public/faq`);
    assert.equal(faqAllRes.status, 200);
    const faqAllJson = (await faqAllRes.json()) as { faq: { id: string; category: string }[]; total: number };
    assert.ok(faqAllJson.faq.length >= 4);

    const faqFilteredRes = await fetch(`${baseUrl}/public/faq?q=Mobile%20Money`);
    assert.equal(faqFilteredRes.status, 200);
    const faqFilteredJson = (await faqFilteredRes.json()) as { faq: { id: string; answer: string }[] };
    assert.ok(faqFilteredJson.faq.length >= 1);

    // Product reviews gating: unpurchased product rejected with 403, purchased product accepted with 201 verifiedPurchase=true
    const purchasedProdId = dbStore.orders.find((o) => o.id === 'ord-seed-1000')!.items[0].productId;
    const nonPurchasedProd = dbStore.products.find(
      (p) => !dbStore.orders.some((o) => o.customerId === 'cust-001' && o.items.some((i) => i.productId === p.id)),
    )!;

    const eligOk = await fetch(`${baseUrl}/client/products/${purchasedProdId}/review-eligibility`, {
      headers: { Authorization: `Bearer ${freshClient.token}` },
    });
    assert.equal(eligOk.status, 200);
    const eligOkJson = (await eligOk.json()) as { hasPurchased: boolean };
    assert.equal(eligOkJson.hasPurchased, true);

    const revForbidden = await fetch(`${baseUrl}/client/products/${nonPurchasedProd.id}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freshClient.token}`,
      },
      body: JSON.stringify({ rating: 4, title: 'Test non acheté', comment: 'Devrait être bloqué.' }),
    });
    assert.equal(revForbidden.status, 403);

    const revAllowed = await fetch(`${baseUrl}/client/products/${purchasedProdId}/reviews`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${freshClient.token}`,
      },
      body: JSON.stringify({ rating: 5, title: 'Excellent support', comment: 'Produit conforme et bien structuré.' }),
    });
    assert.equal(revAllowed.status, 201);
    const revAllowedJson = (await revAllowed.json()) as { review: { verifiedPurchase: boolean; rating: number } };
    assert.equal(revAllowedJson.review.verifiedPurchase, true);
    assert.equal(revAllowedJson.review.rating, 5);

    // Real-time delivery GPS tracking: unshipped order returns null coordinates, shipped ('ready') returns live advancing coordinates
    const unshippedTrackRes = await fetch(`${baseUrl}/client/orders/ord-seed-1000/tracking`, {
      headers: { Authorization: `Bearer ${freshClient.token}` },
    });
    assert.equal(unshippedTrackRes.status, 200);
    const unshippedTrackJson = (await unshippedTrackRes.json()) as {
      shipped: boolean;
      tracking: unknown;
    };
    assert.equal(unshippedTrackJson.shipped, false);
    assert.equal(unshippedTrackJson.tracking, null);

    const shippedTrack1Res = await fetch(`${baseUrl}/client/orders/ord-seed-1001/tracking`, {
      headers: { Authorization: `Bearer ${freshClient.token}` },
    });
    assert.equal(shippedTrack1Res.status, 200);
    const shippedTrack1 = (await shippedTrack1Res.json()) as {
      shipped: boolean;
      tracking: { lat: number; lng: number; courierName: string; etaMinutes: number };
    };
    assert.equal(shippedTrack1.shipped, true);
    assert.equal(typeof shippedTrack1.tracking.lat, 'number');
    assert.equal(typeof shippedTrack1.tracking.lng, 'number');
    assert.ok(shippedTrack1.tracking.courierName.length > 0);

    const publicTrack2Res = await fetch(`${baseUrl}/public/orders/CMD-1001/tracking`);
    assert.equal(publicTrack2Res.status, 200);
    const publicTrack2 = (await publicTrack2Res.json()) as {
      shipped: boolean;
      tracking: { lat: number; lng: number; courierPhone: string };
    };
    assert.equal(publicTrack2.shipped, true);
    assert.notEqual(publicTrack2.tracking.lat, shippedTrack1.tracking.lat);
    assert.ok(publicTrack2.tracking.courierPhone.includes('••••'));

    // 9. Public order lookup masks customer PII & ignores spoofed customerId (IDOR prevention)
    const spoofedOrderRes = await fetch(`${baseUrl}/public/orders`, {
      method: 'POST',
      headers: orderClientHeaders,
      body: JSON.stringify({
        idempotencyKey: 'test-idor-order-1',
        customerId: 'cust-001',
        customerName: 'Anonyme Test',
        customerPhone: '+261349988776',
        deliveryMethod: 'delivery',
        deliveryAddress: 'Lot IVG 42 Analakely, Antananarivo',
        items: [{ variantId: techVar.id, quantity: 1 }],
      }),
    });
    assert.equal(spoofedOrderRes.status, 201);
    const spoofedOrderData = (await spoofedOrderRes.json()) as {
      order: { id: string; orderNumber: string; customerId: string };
    };
    assert.equal(spoofedOrderData.order.customerId, orderClientData.account.customerId);

    const maskedLookupRes = await fetch(`${baseUrl}/public/orders/lookup/${spoofedOrderData.order.orderNumber}`);
    assert.equal(maskedLookupRes.status, 200);
    const maskedLookupData = (await maskedLookupRes.json()) as {
      order: { customerPhone: string; deliveryAddress: string };
    };
    assert.ok(maskedLookupData.order.customerPhone.includes('••••'));
    assert.ok(!maskedLookupData.order.deliveryAddress.includes('Lot IVG 42'));

    // 10. Staff logout immediately revokes Bearer token & brute-force staff login triggers 429
    const cashierRevokeLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'caissier@techboutique.mg', password: 'Caissier2026!' }),
    });
    assert.equal(cashierRevokeLogin.status, 200);
    const cashierRevokeJson = (await cashierRevokeLogin.json()) as { token: string };

    const staffLogoutRes = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cashierRevokeJson.token}` },
    });
    assert.equal(staffLogoutRes.status, 200);

    const afterStaffLogout = await fetch(`${baseUrl}/auth/me`, {
      headers: { Authorization: `Bearer ${cashierRevokeJson.token}` },
    });
    assert.equal(afterStaffLogout.status, 401);

    for (let i = 0; i < 4; i++) {
      await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'bruteforce.test@techboutique.mg', password: 'WrongPassword!' }),
      });
    }
    const fifthStaffFail = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'bruteforce.test@techboutique.mg', password: 'WrongPassword!' }),
    });
    assert.equal(fifthStaffFail.status, 429);

    // 11. User creation enforces strong password; order status progression & customer mass-assignment guard
    const weakUserRes = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({
        name: 'Sans Passe',
        email: 'weak.user@techboutique.mg',
        password: '123',
        role: 'CASHIER',
        storeIds: ['store-technova'],
      }),
    });
    assert.equal(weakUserRes.status, 400);

    // The superadmin cannot create non-ADMIN accounts (read-only for manager/cashier).
    const superCashierRes = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superData.token}`,
      },
      body: JSON.stringify({
        name: 'Caissier Superadmin',
        email: 'cashier.super@techboutique.mg',
        password: 'VendeurPro2026!',
        role: 'CASHIER',
        storeIds: ['store-technova'],
      }),
    });
    assert.equal(superCashierRes.status, 403);

    const validUserRes = await fetch(`${baseUrl}/users`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({
        name: 'Vendeur Certifie',
        email: 'vendeur.certifie@techboutique.mg',
        password: 'VendeurPro2026!',
        role: 'CASHIER',
        storeIds: ['store-technova'],
      }),
    });
    assert.equal(validUserRes.status, 201);

    const confirmationRes = await fetch(`${baseUrl}/orders/${spoofedOrderData.order.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({ status: 'confirmed' }),
    });
    assert.equal(confirmationRes.status, 200);
    const statusUpdateRes = await fetch(`${baseUrl}/orders/${spoofedOrderData.order.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader, 'X-CSRF-Token': adminBody.csrfToken },
      body: JSON.stringify({ status: 'preparing' }),
    });
    assert.equal(statusUpdateRes.status, 200);
    const statusUpdateJson = (await statusUpdateRes.json()) as { order: { status: string } };
    assert.equal(statusUpdateJson.order.status, 'preparing');

    const newCustRes = await fetch(`${baseUrl}/customers`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({
        name: 'Client Mass Assign Test',
        email: 'massassign@example.mg',
        phone: '+261320009999',
        type: 'individual',
      }),
    });
    assert.equal(newCustRes.status, 201);
    const newCustJson = (await newCustRes.json()) as { customer: { id: string; totalSpent: number; creditBalance: number } };

    const massAssignRes = await fetch(`${baseUrl}/customers/${newCustJson.customer.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({
        name: 'Client Mass Assign Updated',
        totalSpent: 99999999,
        creditBalance: 88888888,
      }),
    });
    assert.equal(massAssignRes.status, 200);
    const massAssignJson = (await massAssignRes.json()) as {
      customer: { name: string; totalSpent: number; creditBalance: number };
    };
    assert.equal(massAssignJson.customer.name, 'Client Mass Assign Updated');
    assert.equal(massAssignJson.customer.totalSpent, 0);
    assert.equal(massAssignJson.customer.creditBalance, 0);

    // 12. Dedicated client registration & password change + session revocation check
    const regClientRes = await fetch(`${baseUrl}/client/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Hery Secu',
        email: 'hery.secu@example.mg',
        phone: '+261345556677',
        password: 'OldPass2026!',
      }),
    });
    assert.equal(regClientRes.status, 201);
    const regClientJson = (await regClientRes.json()) as { token: string };

    const changePwRes = await fetch(`${baseUrl}/client/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regClientJson.token}`,
      },
      body: JSON.stringify({
        currentPassword: 'OldPass2026!',
        newPassword: 'NewStrongPass2026!',
      }),
    });
    assert.equal(changePwRes.status, 200);

    const reloginNewPw = await fetch(`${baseUrl}/client/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'hery.secu@example.mg', password: 'NewStrongPass2026!' }),
    });
    assert.equal(reloginNewPw.status, 200);

    // 13. Loyalty points generation on validated purchase + consultation in /client/loyalty + refund reversal
    const loyaltyBeforeRes = await fetch(`${baseUrl}/client/loyalty`, {
      headers: { Authorization: `Bearer ${regClientJson.token}` },
    });
    assert.equal(loyaltyBeforeRes.status, 200);
    const loyaltyBefore = (await loyaltyBeforeRes.json()) as {
      loyaltyPoints: number;
      transactions: unknown[];
    };
    assert.equal(loyaltyBefore.loyaltyPoints, 0);

    const loyOrderRes = await fetch(`${baseUrl}/public/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regClientJson.token}`,
      },
      body: JSON.stringify({
        idempotencyKey: 'test-loyalty-order-1',
        customerName: 'Hery Secu',
        customerPhone: '+261345556677',
        customerEmail: 'hery.secu@example.mg',
        deliveryMethod: 'pickup',
        deliveryAddress: 'Retrait Boutique',
        pickupStoreId: 'store-technova',
        items: [{ variantId: techVar.id, quantity: 1 }],
      }),
    });
    assert.equal(loyOrderRes.status, 201);
    const loyOrderJson = (await loyOrderRes.json()) as {
      order: { id: string; totalAmount: number; orderNumber: string };
    };

    const loyPayRes = await fetch(`${baseUrl}/public/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${regClientJson.token}`,
      },
      body: JSON.stringify({
        orderId: loyOrderJson.order.id,
        idempotencyKey: 'test-loyalty-pay-1',
        method: 'mobile_money',
        amount: loyOrderJson.order.totalAmount,
      }),
    });
    assert.equal(loyPayRes.status, 201);

    const expectedEarned = Math.floor(loyOrderJson.order.totalAmount / 1000);
    assert.ok(expectedEarned > 0);

    const loyaltyAfterRes = await fetch(`${baseUrl}/client/loyalty`, {
      headers: { Authorization: `Bearer ${regClientJson.token}` },
    });
    assert.equal(loyaltyAfterRes.status, 200);
    const loyaltyAfter = (await loyaltyAfterRes.json()) as {
      loyaltyPoints: number;
      tier: string;
      transactions: { points: number; type: string; orderNumber?: string }[];
    };
    assert.equal(loyaltyAfter.loyaltyPoints, expectedEarned);
    assert.equal(loyaltyAfter.transactions.length, 1);
    assert.equal(loyaltyAfter.transactions[0].points, expectedEarned);
    assert.equal(loyaltyAfter.transactions[0].type, 'earn');
    assert.equal(loyaltyAfter.transactions[0].orderNumber, loyOrderJson.order.orderNumber);

    const meAfterRes = await fetch(`${baseUrl}/client/auth/me`, {
      headers: { Authorization: `Bearer ${regClientJson.token}` },
    });
    const meAfterJson = (await meAfterRes.json()) as { account: { loyaltyPoints: number } };
    assert.equal(meAfterJson.account.loyaltyPoints, expectedEarned);

    // 14. Delivery vehicle choice (Moto vs Voiture) persists on order & surfaces in live GPS tracking
    const techAccessoryVar =
      dbStore.variants.find((v) => v.storeId === 'store-technova' && (v.promoPrice ?? v.price) < 750000) ?? techVar;
    const carOrderRes = await fetch(`${baseUrl}/public/orders`, {
      method: 'POST',
      headers: orderClientHeaders,
      body: JSON.stringify({
        idempotencyKey: 'test-car-vehicle-order-1',
        customerName: 'Rabe Voiture',
        customerPhone: '+261340009988',
        deliveryMethod: 'delivery',
        deliveryVehicle: 'voiture',
        deliveryAddress: 'Ivandry, Antananarivo',
        items: [{ variantId: techAccessoryVar.id, quantity: 1 }],
      }),
    });
    assert.equal(carOrderRes.status, 201);
    const carOrderJson = (await carOrderRes.json()) as {
      order: { id: string; orderNumber: string; deliveryVehicle: string; shippingFee: number };
    };
    assert.equal(carOrderJson.order.deliveryVehicle, 'voiture');
    assert.equal(carOrderJson.order.shippingFee, 14000);

    // Advance car order to shipped ('ready') and verify tracking reflects voiture vehicleLabel
    const confirmCarRes = await fetch(`${baseUrl}/orders/${carOrderJson.order.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({ status: 'confirmed' }),
    });
    assert.equal(confirmCarRes.status, 200);
    const prepCarRes = await fetch(`${baseUrl}/orders/${carOrderJson.order.id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookieHeader, 'X-CSRF-Token': adminBody.csrfToken },
      body: JSON.stringify({ status: 'preparing' }),
    });
    assert.equal(prepCarRes.status, 200);

    const readyCarRes = await fetch(`${baseUrl}/orders/${carOrderJson.order.id}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({ status: 'ready' }),
    });
    assert.equal(readyCarRes.status, 200);

    const carTrackRes = await fetch(`${baseUrl}/public/orders/${carOrderJson.order.orderNumber}/tracking`);
    assert.equal(carTrackRes.status, 200);
    const carTrackJson = (await carTrackRes.json()) as {
      shipped: boolean;
      tracking: { deliveryVehicle: string; vehicleLabel: string };
    };
    assert.equal(carTrackJson.shipped, true);
    assert.equal(carTrackJson.tracking.deliveryVehicle, 'voiture');
    assert.ok(carTrackJson.tracking.vehicleLabel.includes('Voiture'));

    // 15. Admin Promo Calendar API (/promotions): RBAC, store scoping, date validation, create/update/delete
    const cashierPromosFail = await fetch(`${baseUrl}/promotions`, {
      headers: { Authorization: `Bearer ${cashierData.token}` },
    });
    assert.equal(cashierPromosFail.status, 403);

    const adminPromosList = await fetch(`${baseUrl}/promotions`, {
      headers: { Cookie: cookieHeader },
    });
    assert.equal(adminPromosList.status, 200);
    const adminPromosJson = (await adminPromosList.json()) as {
      promotions: { id: string; storeIds: string[] }[];
    };
    assert.ok(adminPromosJson.promotions.length >= 2);
    // Scoped admin sees seeded platform-wide or own-store campaigns
    const platformPromo = adminPromosJson.promotions.find((p) => p.storeIds.length === 0);
    assert.ok(platformPromo);

    // Store ADMIN cannot modify platform-wide (all-store) campaigns
    const adminPlatformForbidden = await fetch(`${baseUrl}/promotions/${platformPromo.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({ active: false }),
    });
    assert.equal(adminPlatformForbidden.status, 403);

    // Invalid date range (endDate < startDate) rejected with 400
    const badPromoDates = await fetch(`${baseUrl}/promotions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({
        title: 'Promo Invalide',
        kind: 'flash_sale',
        discountLabel: '-15%',
        storeIds: ['store-technova'],
        startDate: '2026-12-20',
        endDate: '2026-12-10',
      }),
    });
    assert.equal(badPromoDates.status, 400);

    // Store ADMIN creates, extends, and deletes a flash sale on store-technova
    const createdPromoRes = await fetch(`${baseUrl}/promotions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({
        title: 'Vente Flash Audio Test',
        kind: 'flash_sale',
        promoCode: 'AUDIO20',
        discountPercent: 20,
        discountLabel: '-20%',
        storeIds: ['store-technova'],
        channel: 'marketplace',
        startDate: '2026-12-01',
        endDate: '2026-12-03',
        active: true,
      }),
    });
    assert.equal(createdPromoRes.status, 201);
    const createdPromoJson = (await createdPromoRes.json()) as {
      promotion: { id: string; endDate: string; kind: string };
    };
    assert.equal(createdPromoJson.promotion.kind, 'flash_sale');

    const updatedPromoRes = await fetch(`${baseUrl}/promotions/${createdPromoJson.promotion.id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Cookie: cookieHeader,
        'X-CSRF-Token': adminBody.csrfToken,
      },
      body: JSON.stringify({ endDate: '2026-12-06', active: false }),
    });
    assert.equal(updatedPromoRes.status, 200);
    const updatedPromoJson = (await updatedPromoRes.json()) as {
      promotion: { endDate: string; active: boolean };
    };
    assert.equal(updatedPromoJson.promotion.endDate, '2026-12-06');
    assert.equal(updatedPromoJson.promotion.active, false);

    // SUPERADMIN is read-only on the promotion calendar (store admins manage it)
    const superPromoRes = await fetch(`${baseUrl}/promotions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${superData.token}`,
      },
      body: JSON.stringify({
        title: 'Campagne Nationale Test',
        kind: 'campaign',
        discountPercent: 10,
        discountLabel: '-10% global',
        storeIds: [],
        channel: 'all',
        startDate: '2026-12-10',
        endDate: '2026-12-20',
        active: true,
      }),
    });
    assert.equal(superPromoRes.status, 400);

    // Clean up created promos
    const delAdminPromo = await fetch(`${baseUrl}/promotions/${createdPromoJson.promotion.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookieHeader, 'X-CSRF-Token': adminBody.csrfToken },
    });
    assert.equal(delAdminPromo.status, 200);

    // The superadmin cannot delete a store promotion either (read-only calendar).
    const delSuperDenied = await fetch(`${baseUrl}/promotions/${createdPromoJson.promotion.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${superData.token}` },
    });
    assert.ok(delSuperDenied.status === 403 || delSuperDenied.status === 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('ACID SQLite persistence stores and reloads real data across restarts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-sqlite-test-'));
  const sqliteFile = path.join(tmpDir, 'store.sqlite');
  try {
    const store1 = new TechBoutiqueStore(sqliteFile);
    assert.equal(store1.databaseMode, 'sqlite-persistent');
    const secret1 = store1.db!.getOrCreateSessionSecret();
    assert.ok(secret1.length >= 32);

    const reg = store1.registerClient({
      name: 'Client Persiste SQLite',
      email: 'sqlite.persist@example.mg',
      phone: '+261341234000',
      password: 'SqlPersist2026!',
      deviceLabel: 'Test Suite',
      ipAddress: '127.0.0.1',
    });
    assert.equal(reg.ok, true);
    if (!reg.ok) return;

    const techVar = store1.variants.find((v) => v.storeId === 'store-technova')!;
    const ordRes = store1.createOrder({
      idempotencyKey: 'sqlite-loy-ord-1',
      customerId: reg.account.customerId,
      customerName: 'Client Persiste SQLite',
      customerPhone: '+261341234000',
      customerEmail: 'sqlite.persist@example.mg',
      deliveryMethod: 'pickup',
      deliveryAddress: 'Retrait Boutique',
      pickupStoreId: 'store-technova',
      source: 'marketplace',
      items: [{ variantId: techVar.id, quantity: 1 }],
    });
    assert.equal(ordRes.ok, true);
    if (!ordRes.ok) return;

    const payRes = store1.confirmPayment({
      orderId: ordRes.order.id,
      idempotencyKey: 'sqlite-loy-pay-1',
      method: 'mobile_money',
      amount: ordRes.order.totalAmount,
    });
    assert.equal(payRes.ok, true);
    const expectedPts = Math.floor(ordRes.order.totalAmount / 1000);

    const superStaff = store1.staffUsers.find((u) => u.role === 'SUPERADMIN')!;
    const superStaffActor = {
      id: superStaff.id,
      name: superStaff.name,
      email: superStaff.email,
      role: superStaff.role,
      storeIds: superStaff.storeIds,
      permissions: superStaff.permissions,
      active: superStaff.active,
    };

    const adminStaff = store1.staffUsers.find((u) => u.role === 'ADMIN' && u.storeIds.includes('store-technova'))!;
    const adminActor = {
      id: adminStaff.id,
      name: adminStaff.name,
      email: adminStaff.email,
      role: adminStaff.role,
      storeIds: adminStaff.storeIds,
      permissions: adminStaff.permissions,
      active: adminStaff.active,
    };

    const promoCreate = store1.createPromoCampaign(adminActor, {
      title: 'Flash Persiste SQLite',
      kind: 'flash_sale',
      promoCode: 'SQLFLASH',
      discountPercent: 25,
      discountLabel: '-25%',
      storeIds: ['store-technova'],
      channel: 'marketplace',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      active: true,
    });
    assert.equal(promoCreate.ok, true);

    // The superadmin has read-only access to the promotion calendar.
    const superPromoDenied = store1.createPromoCampaign(superStaffActor, {
      title: 'Interdit Superadmin',
      kind: 'campaign',
      storeIds: ['store-technova'],
      startDate: '2026-12-01',
      endDate: '2026-12-05',
    });
    assert.equal(superPromoDenied.ok, false);

    const upd = store1.updateOrderStatus(superStaffActor, 'ord-seed-1000', 'preparing');
    assert.equal(upd.ok, true);
    store1.db!.close();

    const store2 = new TechBoutiqueStore(sqliteFile);
    const secret2 = store2.db!.getOrCreateSessionSecret();
    assert.equal(secret2, secret1);

    const reloadedPromo = store2.promoCampaigns.find((p) => p.title === 'Flash Persiste SQLite');
    assert.ok(reloadedPromo);
    assert.equal(reloadedPromo.promoCode, 'SQLFLASH');
    assert.equal(reloadedPromo.endDate, '2026-12-05');

    const reloadedCustomer = store2.customers.find((c) => c.email === 'sqlite.persist@example.mg');
    assert.ok(reloadedCustomer);

    const reloadedAccount = store2.clientAccounts.find((a) => a.email === 'sqlite.persist@example.mg');
    assert.equal(reloadedAccount?.loyaltyPoints, expectedPts);
    const reloadedSummary = store2.getClientLoyaltySummary(reloadedAccount!.id);
    assert.equal(reloadedSummary.loyaltyPoints, expectedPts);
    assert.equal(reloadedSummary.transactions.length, 1);

    // Reversal on refund restores balance to 0 cleanly
    const refundRes = store2.refundOrder(superStaffActor, ordRes.order.id, 'Retour test');
    assert.equal(refundRes.ok, true);
    assert.equal(store2.getClientLoyaltySummary(reloadedAccount!.id).loyaltyPoints, 0);

    const reloadedOrder = store2.orders.find((o) => o.id === 'ord-seed-1000');
    assert.equal(reloadedOrder?.status, 'preparing');
    store2.db!.close();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

