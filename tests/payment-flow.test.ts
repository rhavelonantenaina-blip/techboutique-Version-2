import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import type { AddressInfo } from 'node:net';
import {
  canPrintOrderInvoice,
  getInvoicePrintEligibility,
  getVariantAvailableStock,
} from '../shared/rules.ts';
import { createApiApp } from '../backend/src/legacy/api/legacy-api.router.ts';
import { TechBoutiqueStore, dbStore } from '../backend/src/infrastructure/persistence/techboutique.store.ts';
import { LegacyApiAdapter } from '../backend/src/modules/legacy/legacy-api.adapter.ts';

function staff(store: TechBoutiqueStore, role: string, storeId?: string) {
  const u = store.staffUsers.find(
    (s) => s.role === role && s.active && (!storeId || s.storeIds.includes(storeId)),
  )!;
  const { passwordHash: _omit, ...pub } = u;
  return pub;
}

function findAvailableVariant(store: TechBoutiqueStore, storeId: string) {
  const products = new Map(store.products.map((p) => [p.id, p]));
  const stocks = new Map(store.stock.map((s) => [s.variantId, s]));
  const variant = store.variants.find((v) => {
    const product = products.get(v.productId);
    return v.storeId === storeId && product && getVariantAvailableStock(v, product, stocks) > 0;
  });
  assert.ok(variant, `No available variant found for store ${storeId}`);
  return variant;
}

function createOrderForStore(store: TechBoutiqueStore, storeId: string, key: string) {
  const variant = findAvailableVariant(store, storeId);
  const res = store.createOrder({
    idempotencyKey: key,
    customerName: 'Rabe Mobile Money',
    customerPhone: '+261340011223',
    deliveryMethod: 'pickup',
    deliveryAddress: 'Retrait boutique',
    source: 'marketplace',
    items: [{ variantId: variant.id, quantity: 1 }],
  });
  if (!res.ok) throw new Error(res.error);
  return res.order;
}

// ST-PAY-001: cashier → admin → owner chain, wrong order rejected
test('ST-PAY-001: payment validation chain cashier→admin→owner', () => {
  const store = new TechBoutiqueStore(':memory:');
  const cashier = staff(store, 'CASHIER');
  const admin = staff(store, 'ADMIN');
  const storeId = (cashier.storeIds[0] ?? admin.storeIds[0])!;
  const client = store.clientAccounts[0];

  const created = store.createPaymentRequest({ storeId, customerId: client.customerId, amount: 39000, method: 'MVOLA', reference: 'MV-123456' });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const id = created.payment.id;

  // Admin cannot approve before cashier verification.
  const tooEarly = store.approvePaymentByAdmin(admin, id);
  assert.equal(tooEarly.ok, false);

  assert.equal(store.verifyPaymentByCashier(cashier, id).ok, true);
  assert.equal(store.approvePaymentByAdmin(admin, id).ok, true);
  const final = store.approvePaymentByOwner(admin, id);
  assert.equal(final.ok, true);
  assert.equal(final.ok && final.payment.status, 'CONFIRMED');
});

// ST-PAY-002: reject requires reason
test('ST-PAY-002: reject requires motif', () => {
  const store = new TechBoutiqueStore(':memory:');
  const admin = staff(store, 'ADMIN');
  const storeId = admin.storeIds[0];
  const created = store.createPaymentRequest({ storeId, amount: 1000, method: 'CARD', reference: 'CARD-1' });
  assert.equal(created.ok, true);
  if (!created.ok) return;
  const noReason = store.rejectPayment(admin, created.payment.id, '');
  assert.equal(noReason.ok, false);
  const withReason = store.rejectPayment(admin, created.payment.id, 'Référence invalide');
  assert.equal(withReason.ok, true);
  assert.equal(withReason.ok && withReason.payment.status, 'REJECTED');
});

// ST-PAY-003: reference required
test('ST-PAY-003: reference obligatoire', () => {
  const store = new TechBoutiqueStore(':memory:');
  const res = store.createPaymentRequest({ storeId: store.stores[0].id, amount: 100, method: 'ORANGE_MONEY', reference: '' });
  assert.equal(res.ok, false);
});

// ST-PAY-004: manual Mobile Money declaration + cashier confirmation + idempotency
test('ST-PAY-004: manual Mobile Money proof fields, deduplication, and cashier confirm updates order', () => {
  const store = new TechBoutiqueStore(':memory:');
  const cashier = staff(store, 'CASHIER');
  const storeId = cashier.storeIds[0];
  const order = createOrderForStore(store, storeId, 'mm-order-cashier-1');

  const payload = {
    storeId,
    orderId: order.id,
    orderNumber: order.orderNumber,
    amount: order.totalAmount,
    method: 'MVOLA' as const,
    reference: 'PP260120.1234.A1',
    beneficiaryPhone: '+261 34 99 887 76',
    beneficiaryName: 'Boutique Officielle',
    payerName: 'Rakoto Jean',
    payerPhone: '+261 34 11 223 34',
    simRegisteredName: 'Jean Rakotomalala',
    smsProof: 'Ref PP260120.1234.A1 recu par Boutique Officielle',
    idempotencyKey: 'mm-idem-cashier-1',
  };

  const first = store.createPaymentRequest(payload);
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.deduplicated, false);
  assert.equal(first.payment.status, 'SUBMITTED');
  assert.equal(first.payment.beneficiaryPhone, '+261 34 99 887 76');
  assert.equal(first.payment.simRegisteredName, 'Jean Rakotomalala');
  assert.equal(first.payment.orderNumber, order.orderNumber);

  // Deduplication with same idempotencyKey
  const dup = store.createPaymentRequest(payload);
  assert.equal(dup.ok, true);
  assert.equal(dup.ok && dup.deduplicated, true);
  assert.equal(dup.ok && dup.payment.id, first.payment.id);

  // Order must still be pending before confirmation
  assert.equal(store.orders.find((o) => o.id === order.id)?.paymentStatus, 'pending');

  // Cross-store isolation: admin from another boutique cannot confirm or reject
  const otherAdmin = store.staffUsers.find((s) => s.role === 'ADMIN' && s.active && !s.storeIds.includes(storeId))!;
  const { passwordHash: _omit, ...otherAdminPub } = otherAdmin;
  assert.equal(store.confirmManualPaymentRequest(otherAdminPub, first.payment.id).ok, false);
  assert.equal(store.rejectPayment(otherAdminPub, first.payment.id, 'Autre boutique').ok, false);

  // Cashier of the owning store confirms → order becomes paid/confirmed
  const confirmed = store.confirmManualPaymentRequest(cashier, first.payment.id);
  assert.equal(confirmed.ok, true);
  if (!confirmed.ok) return;
  assert.equal(confirmed.payment.status, 'CONFIRMED');
  assert.equal(confirmed.payment.confirmedById, cashier.id);
  assert.equal(confirmed.order?.paymentStatus, 'paid');
  assert.equal(confirmed.order?.status, 'confirmed');

  // Re-confirming is rejected cleanly
  assert.equal(store.confirmManualPaymentRequest(cashier, first.payment.id).ok, false);
});

// ST-PAY-005: HTTP routes (/public/payments, /public/payments/mobile-money, /payments/:id/confirm & reject)
test('ST-PAY-005: HTTP Mobile Money manual verification flow and legacy adapter route fix', async () => {
  const adapter = new LegacyApiAdapter();
  const isHandledByNest = (adapter as unknown as { isHandledByNest: (path: string, method: string) => boolean }).isHandledByNest.bind(adapter);
  assert.equal(isHandledByNest('/public/payments', 'POST'), false, 'POST /public/payments must be routed to legacyRouter');

  const app = createApiApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  try {
    const adminLogin = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'admin.technova@techboutique.mg', password: 'AdminNova2026!' }),
    });
    assert.equal(adminLogin.status, 200);
    const adminAuth = (await adminLogin.json()) as { token: string };

    const variant = findAvailableVariant(dbStore, 'store-technova');

    // Anonymous order placement must be rejected with 401
    const anonOrderRes = await fetch(`${baseUrl}/public/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idempotencyKey: 'http-anon-order-1',
        customerName: 'Anonyme',
        customerPhone: '+261340000000',
        deliveryMethod: 'pickup',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(anonOrderRes.status, 401);

    // Register a client account for authenticated ordering
    const clientReg = await fetch(`${baseUrl}/client/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Client MM',
        email: 'client-mm-test@example.mg',
        phone: '+261341234567',
        password: 'ClientPass2026!',
      }),
    });
    assert.equal(clientReg.status, 201);
    const clientAuth = (await clientReg.json()) as { token: string };
    const clientHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${clientAuth.token}`,
    };

    const otherClientReg = await fetch(`${baseUrl}/client/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Autre Client',
        email: 'other-mm-test@example.mg',
        phone: '+261341112233',
        password: 'OtherPass2026!',
      }),
    });
    assert.equal(otherClientReg.status, 201);
    const otherClientAuth = (await otherClientReg.json()) as { token: string };

    const orderRes = await fetch(`${baseUrl}/public/orders`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        idempotencyKey: 'http-mm-order-1',
        customerName: 'Test Client MM',
        customerPhone: '+261341234567',
        deliveryMethod: 'pickup',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(orderRes.status, 201);
    const { order } = (await orderRes.json()) as { order: { id: string; totalAmount: number } };

    // Anonymous and cross-account payment declarations must be rejected
    const anonMmRes = await fetch(`${baseUrl}/public/payments/mobile-money`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.id, operator: 'MVOLA', reference: 'ANON-1' }),
    });
    assert.equal(anonMmRes.status, 401);

    const crossMmRes = await fetch(`${baseUrl}/public/payments/mobile-money`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${otherClientAuth.token}` },
      body: JSON.stringify({ orderId: order.id, operator: 'MVOLA', reference: 'CROSS-1' }),
    });
    assert.equal(crossMmRes.status, 403);

    // Missing required fields must fail 400
    const badRes = await fetch(`${baseUrl}/public/payments/mobile-money`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({ orderId: order.id, operator: 'MVOLA', reference: '' }),
    });
    assert.equal(badRes.status, 400);

    // Valid declaration with tampered amount -> server enforces order.totalAmount and keeps pending
    const mmRes = await fetch(`${baseUrl}/public/payments/mobile-money`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        orderId: order.id,
        operator: 'ORANGE_MONEY',
        amount: 1,
        beneficiaryPhone: '+261 32 00 112 23',
        payerName: 'Andry Test',
        simRegisteredName: 'Andry Rakoto',
        reference: 'OM-2026-9988',
        smsProof: 'Transfert OM-2026-9988 confirme',
        idempotencyKey: 'http-mm-idem-1',
      }),
    });
    assert.equal(mmRes.status, 201);
    const mmData = (await mmRes.json()) as {
      pendingVerification: boolean;
      order: { paymentStatus: string };
      paymentRequest: { id: string; amount: number; status: string };
    };
    assert.equal(mmData.pendingVerification, true);
    assert.equal(mmData.paymentRequest.amount, order.totalAmount);
    assert.equal(mmData.paymentRequest.status, 'SUBMITTED');
    assert.equal(mmData.order.paymentStatus, 'pending');

    // Admin sees it in GET /payments and rejects without reason -> 400
    const listRes = await fetch(`${baseUrl}/payments`, {
      headers: { Authorization: `Bearer ${adminAuth.token}` },
    });
    assert.equal(listRes.status, 200);
    const listData = (await listRes.json()) as { payments: { id: string }[] };
    assert.ok(listData.payments.some((p) => p.id === mmData.paymentRequest.id));

    const rejectEmpty = await fetch(`${baseUrl}/payments/${mmData.paymentRequest.id}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ reason: '' }),
    });
    assert.equal(rejectEmpty.status, 400);

    // Admin confirms via POST /payments/:id/confirm
    const confirmRes = await fetch(`${baseUrl}/payments/${mmData.paymentRequest.id}/confirm`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAuth.token}` },
    });
    assert.equal(confirmRes.status, 200);
    const confirmData = (await confirmRes.json()) as {
      payment: { status: string };
      order: { paymentStatus: string };
    };
    assert.equal(confirmData.payment.status, 'CONFIRMED');
    assert.equal(confirmData.order.paymentStatus, 'paid');

    // Test POST /public/payments manual branch also derives amount server-side and returns pendingVerification
    const orderRes2 = await fetch(`${baseUrl}/public/orders`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        idempotencyKey: 'http-mm-order-2',
        customerName: 'Test Client MM 2',
        customerPhone: '+261349999999',
        deliveryMethod: 'pickup',
        items: [{ variantId: variant.id, quantity: 1 }],
      }),
    });
    assert.equal(orderRes2.status, 201);
    const { order: order2 } = (await orderRes2.json()) as { order: { id: string; totalAmount: number } };
    const manualFallbackRes = await fetch(`${baseUrl}/public/payments`, {
      method: 'POST',
      headers: clientHeaders,
      body: JSON.stringify({
        orderId: order2.id,
        method: 'mobile_money',
        operator: 'AIRTEL_MONEY',
        amount: 5,
        beneficiaryPhone: '+261 33 00 111 22',
        payerName: 'Soa',
        simRegisteredName: 'Soa Rasoa',
        reference: 'AM-2026-777',
      }),
    });
    assert.equal(manualFallbackRes.status, 201);
    const manualFallbackData = (await manualFallbackRes.json()) as {
      pendingVerification: boolean;
      paymentRequest: { id: string; amount: number };
    };
    assert.equal(manualFallbackData.pendingVerification, true);
    assert.equal(manualFallbackData.paymentRequest.amount, order2.totalAmount);

    // Reject with reason leaves order2 unpaid
    const rejectOk = await fetch(`${baseUrl}/payments/${manualFallbackData.paymentRequest.id}/reject`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminAuth.token}` },
      body: JSON.stringify({ reason: 'SMS introuvable chez Airtel' }),
    });
    assert.equal(rejectOk.status, 200);
    assert.equal(dbStore.orders.find((o) => o.id === order2.id)?.paymentStatus, 'pending');
  } finally {
    server.close();
  }
});

// ST-INV-001: Invoice printing allowed ONLY when BOTH order AND payment are accepted
test('ST-INV-001: invoice print eligibility requires accepted order and accepted payment', () => {
  assert.equal(canPrintOrderInvoice(null), false);
  assert.equal(canPrintOrderInvoice({ status: 'pending', paymentStatus: 'pending' }), false);
  assert.equal(canPrintOrderInvoice({ status: 'confirmed', paymentStatus: 'pending' }), false);
  assert.equal(canPrintOrderInvoice({ status: 'pending', paymentStatus: 'paid' }), false);
  assert.equal(canPrintOrderInvoice({ status: 'cancelled', paymentStatus: 'paid' }), false);
  assert.equal(canPrintOrderInvoice({ status: 'refunded', paymentStatus: 'paid' }), false);
  assert.equal(canPrintOrderInvoice({ status: 'confirmed', paymentStatus: 'refunded' }), false);

  assert.equal(canPrintOrderInvoice({ status: 'confirmed', paymentStatus: 'paid' }), true);
  assert.equal(canPrintOrderInvoice({ status: 'confirmed', paymentStatus: 'partial' }), true);
  assert.equal(canPrintOrderInvoice({ status: 'preparing', paymentStatus: 'paid' }), true);
  assert.equal(canPrintOrderInvoice({ status: 'ready', paymentStatus: 'paid' }), true);
  assert.equal(canPrintOrderInvoice({ status: 'completed', paymentStatus: 'paid' }), true);

  assert.ok(getInvoicePrintEligibility({ status: 'pending', paymentStatus: 'pending' }).reason);
  assert.ok(getInvoicePrintEligibility({ status: 'pending', paymentStatus: 'paid' }).reason);
  assert.ok(getInvoicePrintEligibility({ status: 'confirmed', paymentStatus: 'pending' }).reason);
  assert.equal(getInvoicePrintEligibility({ status: 'confirmed', paymentStatus: 'paid' }).allowed, true);
});