import { createHmac, timingSafeEqual } from 'node:crypto';
import { db } from '../lib/server.js';
import { syncSubscription } from '../lib/stripe.js';

export function verifySignature(body, header, secret, now = Date.now()) {
  if (!secret || !header) return false;
  const parts = header.split(',').map(pair => pair.trim().split('='));
  const time = parts.find(([key]) => key === 't')?.[1];
  if (!/^\d{1,12}$/.test(time || '') || Math.abs(now / 1000 - Number(time)) > 300) return false;
  const expected = createHmac('sha256', secret).update(time + '.').update(body).digest();
  return parts.some(([key, value]) => key === 'v1' && /^[a-f0-9]{64}$/.test(value) &&
    timingSafeEqual(expected, Buffer.from(value, 'hex')));
}

const events = new Set(['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated',
  'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed',
  'invoice.paid', 'invoice.payment_failed']);

export async function applyEvent(event, lookup = db, sync = syncSubscription) {
  if (!events.has(event.type)) return;
  const customer = event.data?.object?.customer;
  if (typeof customer !== 'string' || !/^cus_[a-zA-Z0-9]+$/.test(customer)) return;
  const [record] = await lookup('billing?select=user_id&customer_id=eq.' + customer + '&limit=1');
  if (record) await sync(customer, record.user_id);
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    const signature = request.headers.get('stripe-signature');
    if (!signature) return new Response(null, { status: 400 });
    const raw = Buffer.from(await request.arrayBuffer());
    if (!verifySignature(raw, signature, process.env.STRIPE_WEBHOOK_SECRET)) return new Response(null, { status: 400 });
    try {
      await applyEvent(JSON.parse(raw.toString('utf8')));
      return new Response(null, { status: 204 });
    } catch {
      console.warn('billing_webhook_sync_failed');
      return new Response(null, { status: 503 });
    }
  }
};
