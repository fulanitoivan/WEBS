import { db, problem } from './server.js';

const env = process.env;
export const isPaid = status => ['active', 'trialing'].includes(status);

export async function stripe(path, { method = 'GET', fields, key } = {}) {
  if (!env.STRIPE_SECRET_KEY) throw problem(503, 'Los pagos aún no están disponibles.');
  const headers = { Authorization: 'Bearer ' + env.STRIPE_SECRET_KEY, 'Stripe-Version': '2025-03-31.basil' };
  if (key) headers['Idempotency-Key'] = key;
  const response = await fetch('https://api.stripe.com/v1/' + path, {
    method, headers, body: fields ? new URLSearchParams(fields) : undefined, signal: AbortSignal.timeout(8000)
  });
  const result = await response.json();
  if (!response.ok) {
    const error = problem(502, 'Stripe no ha podido confirmar la operación. Vuelve a intentarlo.');
    error.missing = response.status === 404 && result.error?.code === 'resource_missing';
    throw error;
  }
  return result;
}

export function priceText(price) {
  if (!price.active || price.type !== 'recurring' || price.recurring?.interval !== 'month' ||
      price.recurring.interval_count !== 1 || price.recurring.usage_type !== 'licensed' ||
      !['eur','usd','gbp','chf','cad','mxn'].includes(price.currency) ||
      !Number.isSafeInteger(price.unit_amount) || price.unit_amount <= 0) {
    throw problem(503, 'El precio mensual aún no está disponible.');
  }
  return new Intl.NumberFormat('es-ES', { style: 'currency', currency: price.currency })
    .format(price.unit_amount / 100) + ' al mes';
}

let cachedPrice;
export async function offer() {
  if (!env.STRIPE_PRICE_ID || !env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET || !env.APP_URL)
    return { available: false, priceLabel: null };
  if (cachedPrice?.id === env.STRIPE_PRICE_ID && cachedPrice.expires > Date.now()) return cachedPrice.offer;
  const price = await stripe('prices/' + encodeURIComponent(env.STRIPE_PRICE_ID));
  const result = { available: true, priceLabel: priceText(price) };
  cachedPrice = { id: price.id, offer: result, expires: Date.now() + 60_000 };
  return result;
}

export async function account(id) {
  const [record] = await db('billing?user_id=eq.' + encodeURIComponent(id) + '&limit=1');
  return record || { status: 'free', customer_id: null };
}

export async function ensureCustomer(id, existing) {
  if (existing.customer_id) return existing.customer_id;
  const customer = await stripe('customers', {
    method: 'POST', fields: { 'metadata[student_id]': id }, key: 'margen-customer-' + id
  });
  // An existing row may have been created by onboarding. Only the mapping changes.
  await db('billing?on_conflict=user_id', {
    method: 'POST', headers: { Prefer: 'resolution=merge-duplicates' },
    body: { user_id: id, customer_id: customer.id }
  });
  return customer.id;
}

export function selectSubscription(list, id) {
  const current = list.filter(s => s.metadata?.student_id === id && s.metadata?.app === 'margen');
  return current.find(s => isPaid(s.status)) || current.find(s => !['incomplete_expired','canceled'].includes(s.status)) || current[0];
}

export async function syncSubscription(customerId, id) {
  const version = await db('rpc/billing_next_version', { method: 'POST', body: {} });
  const entries = [];
  let page;
  const query = new URLSearchParams({ customer: customerId, status: 'all', limit: '100' });
  do {
    page = await stripe('subscriptions?' + query);
    entries.push(...page.data);
    if (page.has_more) query.set('starting_after', page.data.at(-1).id);
  } while (page.has_more);
  const subscription = selectSubscription(entries, id);
  const status = subscription?.status || 'free';
  await db('billing?user_id=eq.' + encodeURIComponent(id) + '&customer_id=eq.' + encodeURIComponent(customerId) +
    '&sync_version=lt.' + version, {
    method: 'PATCH', body: {
      status, cancel_at_period_end: Boolean(subscription?.cancel_at_period_end || subscription?.cancel_at), sync_version: version
    }
  });
  return status;
}

export async function deleteBilling(id) {
  const { customer_id: customerId } = await account(id);
  if (!customerId) return;
  try {
    await stripe('customers/' + encodeURIComponent(customerId), { method: 'DELETE' });
  } catch (error) {
    if (!error.missing) throw error;
  }
}
