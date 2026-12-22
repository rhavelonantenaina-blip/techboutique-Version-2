import { Inject, Injectable } from '@nestjs/common';
import crypto from 'node:crypto';
import type { DeliveryMethod, PaymentMethod } from '../../../../shared/types.ts';
import { verifySessionToken } from '../../legacy/security/security.ts';
import { StoreRepository } from '../../infrastructure/persistence/store.repository.ts';
import type { CartReservationDto, CreateOrderDto } from './dto/checkout.dto.ts';

@Injectable()
export class CheckoutService {
  constructor(@Inject(StoreRepository) private readonly storeRepository: StoreRepository) {}

  reserveStock(input: CartReservationDto) {
    const items = Array.isArray(input.items)
      ? input.items.map((item) => ({
          variantId: String(item?.variantId ?? '').trim(),
          quantity: Math.trunc(Number(item?.quantity ?? 0)),
        }))
      : [];
    return this.storeRepository.reserveCartStock(String(input.cartSessionKey ?? ''), items);
  }

  createOrder(input: CreateOrderDto, clientToken?: string) {
    const payload = clientToken ? verifySessionToken(clientToken) : null;
    const client = payload?.role === 'CLIENT'
      ? this.storeRepository.resolveClientSession(payload.userId, payload.sessionId)
      : null;
    if (!client) {
      return {
        ok: false as const,
        status: 401 as const,
        error: 'Créez un compte ou connectez-vous pour passer commande.',
      };
    }
    const deliveryMethod: DeliveryMethod = input.deliveryMethod === 'pickup' || input.deliveryMethod === 'click_collect'
      ? input.deliveryMethod
      : 'delivery';
    return this.storeRepository.runAtomic(() =>
      this.storeRepository.createOrder({
        idempotencyKey: String(input.idempotencyKey ?? crypto.randomUUID()).trim().slice(0, 120),
        cartSessionKey: input.cartSessionKey ? String(input.cartSessionKey).trim().slice(0, 120) : undefined,
        customerId: client.customerId,
        customerName: String(input.customerName || client.name).trim().slice(0, 140),
        customerPhone: String(input.customerPhone || client.phone).trim().slice(0, 50),
        customerEmail: String(input.customerEmail || client.email).trim().slice(0, 160) || undefined,
        deliveryMethod,
        deliveryVehicle: input.deliveryVehicle === 'voiture' || input.deliveryVehicle === 'moto' ? input.deliveryVehicle : undefined,
        deliveryAddress: String(input.deliveryAddress ?? '').trim().slice(0, 300),
        billingAddress: input.billingAddress ? String(input.billingAddress).trim().slice(0, 300) : undefined,
        pickupStoreId: input.pickupStoreId ? String(input.pickupStoreId).trim().slice(0, 80) : undefined,
        promoCode: input.promoCode ? String(input.promoCode).trim().slice(0, 40) : undefined,
        cashOnDelivery: Boolean(input.cashOnDelivery),
        notificationChannels: input.notificationChannels ? {
          email: Boolean(input.notificationChannels.email), sms: Boolean(input.notificationChannels.sms), whatsapp: Boolean(input.notificationChannels.whatsapp),
        } : undefined,
        source: 'marketplace',
        items: Array.isArray(input.items) ? input.items.map((item) => ({
          variantId: String(item?.variantId ?? '').trim(), quantity: Math.trunc(Number(item?.quantity ?? 0)),
        })) : [],
      }),
    );
  }
}
