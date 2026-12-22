import { Injectable } from '@nestjs/common';
import type { PublicStaffUser, PushSubscription, StaffSessionRecord, StaffUser } from '../../../../shared/types.ts';
import { dbStore } from './techboutique.store.ts';

/**
 * Infrastructure boundary for the current durable store implementation.
 * Feature services depend on this class instead of a process-global variable.
 */
@Injectable()
export class StoreRepository {
  get snapshot() {
    return dbStore.getPublicSnapshot();
  }

  get databaseMode(): string {
    return dbStore.databaseMode;
  }

  trackSearch(query: string, resultsCount: number): void {
    dbStore.trackSearchEvent(query, resultsCount);
  }

  findActiveStaffByEmail(email: string): StaffUser | null {
    return dbStore.staffUsers.find((user) => user.email.toLowerCase() === email && user.active) ?? null;
  }

  getMfaFactor(userId: string) {
    return dbStore.getMfaFactor(userId);
  }

  verifyMfaFactor(userId: string, code: string) {
    return dbStore.verifyMfaFactor(userId, code);
  }

  createStaffSession(user: StaffUser, deviceLabel: string, ipAddress: string): StaffSessionRecord {
    return dbStore.createStaffSession(user, deviceLabel, ipAddress);
  }

  getPublicStaffUser(id: string): PublicStaffUser | null {
    return dbStore.getPublicUserById(id);
  }

  resolveStaffSession(userId: string, sessionId?: string): Promise<boolean> {
    return dbStore.resolveStaffSessionDurably(userId, sessionId);
  }

  revokeStaffSession(sessionId?: string): void {
    dbStore.revokeStaffSession(sessionId);
  }

  async flushRemoteSync(): Promise<void> {
    await dbStore.flushRemoteSync();
  }

  listManagedStaffUsers(actor: Parameters<typeof dbStore.listManagedStaffUsers>[0]) {
    return dbStore.listManagedStaffUsers(actor);
  }

  createManagedStaffUser(actor: Parameters<typeof dbStore.createManagedStaffUser>[0], input: Parameters<typeof dbStore.createManagedStaffUser>[1]) {
    return dbStore.createManagedStaffUser(actor, input);
  }

  reserveCartStock(cartSessionKey: string, items: { variantId: string; quantity: number }[]) {
    return dbStore.reserveCartStock(cartSessionKey, items);
  }

  confirmPayment(input: Parameters<typeof dbStore.confirmPayment>[0]) {
    return dbStore.confirmPayment(input);
  }

  createOrder(input: Parameters<typeof dbStore.createOrder>[0]) {
    return dbStore.createOrder(input);
  }

  resolveClientSession(clientId: string, sessionId?: string) {
    return dbStore.resolveClientSession(clientId, sessionId);
  }

  listPosSessions(actor: Parameters<typeof dbStore.listPosSessions>[0]) {
    return dbStore.listPosSessions(actor);
  }

  openPosSession(actor: Parameters<typeof dbStore.openPosSession>[0], input: Parameters<typeof dbStore.openPosSession>[1]) {
    return dbStore.openPosSession(actor, input);
  }

  closePosSession(actor: Parameters<typeof dbStore.closePosSession>[0], sessionId: string, closingFloat?: number) {
    return dbStore.closePosSession(actor, sessionId, closingFloat);
  }

  recordPosSale(actor: Parameters<typeof dbStore.recordPosSale>[0], input: Parameters<typeof dbStore.recordPosSale>[1]) {
    return dbStore.recordPosSale(actor, input);
  }

  refundOrder(actor: Parameters<typeof dbStore.refundOrder>[0], orderId: string, reason: string) {
    return dbStore.refundOrder(actor, orderId, reason);
  }

  handlePaymentWebhook(input: Parameters<typeof dbStore.handlePaymentWebhook>[0]) {
    return dbStore.handlePaymentWebhook(input);
  }

  /**
   * Runs a mutating operation atomically: snapshots the working store, runs the
   * operation, and restores the snapshot if it throws (rollback semantics).
   * Use for critical write paths (order, payment, POS, refund, stock).
   */
  runAtomic<T>(fn: () => T): T {
    return dbStore.runAtomic(fn);
  }

  listPaymentDestinations(actor: Parameters<typeof dbStore.listPaymentDestinations>[0], storeId?: string) {
    return dbStore.listPaymentDestinations(actor, storeId);
  }

  upsertPaymentDestination(actor: Parameters<typeof dbStore.upsertPaymentDestination>[0], input: Parameters<typeof dbStore.upsertPaymentDestination>[1]) {
    return dbStore.upsertPaymentDestination(actor, input);
  }

  deactivatePaymentDestination(actor: Parameters<typeof dbStore.deactivatePaymentDestination>[0], id: string) {
    return dbStore.deactivatePaymentDestination(actor, id);
  }

  listSubscriptions(actor: Parameters<typeof dbStore.listSubscriptions>[0]) {
    return dbStore.listSubscriptions(actor);
  }

  upsertSubscription(actor: Parameters<typeof dbStore.upsertSubscription>[0], input: Parameters<typeof dbStore.upsertSubscription>[1]) {
    return dbStore.upsertSubscription(actor, input);
  }

  getSubscriptionForStaff(actor: Parameters<typeof dbStore.getSubscriptionForStaff>[0]) {
    return dbStore.getSubscriptionForStaff(actor);
  }

  upgradeSubscription(
    actor: Parameters<typeof dbStore.upgradeSubscription>[0],
    plan: Parameters<typeof dbStore.upgradeSubscription>[1],
    cycle: Parameters<typeof dbStore.upgradeSubscription>[2],
  ) {
    return dbStore.upgradeSubscription(actor, plan, cycle);
  }

  listMessagingContacts(actor: Parameters<typeof dbStore.listMessagingContacts>[0]) {
    return dbStore.listMessagingContacts(actor);
  }

  getStaffConversation(actor: Parameters<typeof dbStore.getStaffConversation>[0], otherUserId: string) {
    return dbStore.getStaffConversation(actor, otherUserId);
  }

  sendStaffMessage(actor: Parameters<typeof dbStore.sendStaffMessage>[0], input: Parameters<typeof dbStore.sendStaffMessage>[1]) {
    return dbStore.sendStaffMessage(actor, input);
  }

  markStaffConversationRead(actor: Parameters<typeof dbStore.markStaffConversationRead>[0], otherUserId: string) {
    return dbStore.markStaffConversationRead(actor, otherUserId);
  }

  getStaffMessagesSnapshot(actor: Parameters<typeof dbStore.getStaffMessagesSnapshot>[0]) {
    return dbStore.getStaffMessagesSnapshot(actor);
  }

  canStaffAccessAttachment(staffUserId: string, attachmentId: string): boolean {
    return dbStore.canStaffAccessAttachment(staffUserId, attachmentId);
  }

  listPushSubscriptions(actor: Parameters<typeof dbStore.listPushSubscriptions>[0]) {
    return dbStore.listPushSubscriptions(actor);
  }

  subscribePush(
    actor: Parameters<typeof dbStore.subscribePush>[0],
    input: Parameters<typeof dbStore.subscribePush>[1],
  ) {
    return dbStore.subscribePush(actor, input);
  }

  unsubscribePush(actor: Parameters<typeof dbStore.unsubscribePush>[0], endpoint: string) {
    return dbStore.unsubscribePush(actor, endpoint);
  }

  removePushSubscriptionByEndpoint(endpoint: string) {
    return dbStore.removePushSubscriptionByEndpoint(endpoint);
  }

  getPushSubscriptionsForUser(staffUserId: string) {
    return dbStore.getPushSubscriptionsForUser(staffUserId);
  }

  listMessengerConversationsForStaff(actor: Parameters<typeof dbStore.listMessengerConversationsForStaff>[0]) {
    return dbStore.listMessengerConversationsForStaff(actor);
  }

  createMessengerConversation(
    actor: Parameters<typeof dbStore.createMessengerConversation>[0],
    input: Parameters<typeof dbStore.createMessengerConversation>[1],
  ) {
    return dbStore.createMessengerConversation(actor, input);
  }

  getMessengerMessages(
    actor: Parameters<typeof dbStore.getMessengerMessages>[0],
    conversationId: string,
  ) {
    return dbStore.getMessengerMessages(actor, conversationId);
  }

  postMessengerMessage(
    actor: Parameters<typeof dbStore.postMessengerMessage>[0],
    conversationId: string,
    input: Parameters<typeof dbStore.postMessengerMessage>[2],
  ) {
    return dbStore.postMessengerMessage(actor, conversationId, input);
  }

  markMessengerConversationRead(
    actor: Parameters<typeof dbStore.markMessengerConversationRead>[0],
    conversationId: string,
  ) {
    return dbStore.markMessengerConversationRead(actor, conversationId);
  }

  listMessengerNotifications(actor: Parameters<typeof dbStore.listMessengerNotifications>[0]) {
    return dbStore.listMessengerNotifications(actor);
  }

  unreadMessengerCount(actor: Parameters<typeof dbStore.unreadMessengerCount>[0]) {
    return dbStore.unreadMessengerCount(actor);
  }

  listMessengerClientContacts(actor: Parameters<typeof dbStore.listMessengerClientContacts>[0]) {
    return dbStore.listMessengerClientContacts(actor);
  }
}
