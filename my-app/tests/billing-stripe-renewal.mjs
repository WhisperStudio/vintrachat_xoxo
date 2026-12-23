// Run with the same Stripe test key and demo emulator as billing-stripe-smoke.mjs.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import nextEnv from '@next/env';
import Stripe from 'stripe';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createBillingService, loadPrices } from '../src/lib/billing/service.mjs';

nextEnv.loadEnvConfig(process.cwd(), true);
assert.equal(process.env.RUN_STRIPE_SANDBOX_TEST, '1');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8089');
assert.ok(process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_'), 'Sandbox only');
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
const clocks = stripe.testHelpers.testClocks;
const app = initializeApp({ projectId: 'demo-vintra-notifications' }, 'renewal');
const db = getFirestore(app);
const businessId = 'renewal-' + Date.now();
const business = db.doc('businesses/' + businessId);
const account = db.doc('billingAccounts/' + businessId);
const actor = { uid: 'owner', email_verified: true };
const service = createBillingService({ db, stripe, origin: 'http://localhost:3000',
  portalConfiguration: process.env.STRIPE_PORTAL_CONFIGURATION_ID });
const status = () => service.status(actor, { businessId });
const sync = object => service.webhook({ data: { object } });
let clock;

async function advance(frozen_time) {
  await clocks.advance(clock.id, { frozen_time });
  for (let i = 0; i < 60; i++) {
    await delay(2000);
    const { status } = await clocks.retrieve(clock.id);
    if (status === 'ready') return;
    assert.equal(status, 'advancing');
  }
  throw new Error('Stripe test clock timed out');
}

try {
  const prices = await loadPrices(stripe);
  const price = prices.find(p => p.plan === 'pro' && p.cycle === 'monthly');
  clock = await clocks.create({ frozen_time: Math.floor(Date.now() / 1000), name: 'Vintra renewal QA' });
  assert.equal(clock.livemode, false);
  const { id: customer } = await stripe.customers.create({ test_clock: clock.id, name: 'Vintra renewal QA' });
  await business.set({ ownerId: actor.uid, name: 'Renewal test' });
  await account.set({ customerId: customer });
  const good = await stripe.paymentMethods.attach('pm_card_visa', { customer });
  const bad = await stripe.paymentMethods.attach('pm_card_chargeCustomerFail', { customer });
  const first = await stripe.subscriptions.create({ customer, items: [{ price: price.id }],
    default_payment_method: good.id, payment_behavior: 'error_if_incomplete' });
  const retrieve = () => stripe.subscriptions.retrieve(first.id, { expand: ['latest_invoice'] });
  await sync(first);
  const initial = await status();
  assert.equal(initial.plan, 'pro');
  await advance(initial.billing.currentPeriodEnd + 7200);
  const renewed = await retrieve();
  assert.equal(renewed.latest_invoice.status, 'paid');
  assert.equal(renewed.latest_invoice.amount_paid, 29900);
  await sync(renewed.latest_invoice);
  const second = await status();
  assert.equal(second.plan, 'pro');
  assert.ok(second.billing.currentPeriodEnd > initial.billing.currentPeriodEnd);
  console.log('PASS paid renewal and new access period');
  await stripe.subscriptions.update(first.id, { default_payment_method: bad.id });
  await advance(second.billing.currentPeriodEnd + 7200);
  const failed = await retrieve();
  assert.equal(failed.latest_invoice.status, 'open');
  assert.ok(failed.latest_invoice.attempt_count > 0);
  await sync(failed.latest_invoice);
  await sync(renewed.latest_invoice);
  assert.equal((await status()).plan, 'free');
  console.log('PASS declined renewal and replay of previous paid invoice');
  await stripe.subscriptions.update(first.id, { default_payment_method: good.id });
  const recovered = await stripe.invoices.pay(failed.latest_invoice.id, { payment_method: good.id });
  await sync(recovered);
  assert.equal((await status()).plan, 'pro');
  const scheduled = await stripe.subscriptions.update(first.id, { cancel_at_period_end: true });
  await sync(scheduled);
  const paid = await status();
  assert.equal(paid.billing.cancelAtPeriodEnd, true);
  assert.equal(paid.plan, 'pro');
  await advance(paid.billing.currentPeriodEnd + 60);
  const ended = await retrieve();
  assert.equal(ended.status, 'canceled');
  await sync(ended);
  await sync(first);
  assert.equal((await status()).plan, 'free');
  console.log('PASS recovery, scheduled cancellation, automatic end and delayed event');
} finally {
  try {
    if (clock) await clocks.del(clock.id); // Stripe deletes the simulated customers with the clock.
  } finally {
    await Promise.all([db.recursiveDelete(business), account.delete()]);
    await deleteApp(app);
  }
}
