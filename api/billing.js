import { user, fail, problem } from '../lib/server.js';
import { account, ensureCustomer, offer, stripe, syncSubscription, isPaid } from '../lib/stripe.js';
export { deleteBilling } from '../lib/stripe.js';

async function checkout(id, record, returnUrl) {
  const { available } = await offer();
  if (!available) throw problem(503, 'La contratación aún no está disponible.');
  const customer = await ensureCustomer(id, record);
  const previous = await stripe('checkout/sessions?' + new URLSearchParams({ customer, limit: 1 }));
  const status = await syncSubscription(customer, id);
  if (!['free','canceled','incomplete_expired'].includes(status))
    throw problem(409, 'Ya tienes una suscripción en curso. Puedes gestionarla desde tu perfil.');
  const last = previous.data[0];
  if (last?.status === 'open' && last.metadata?.app === 'margen') {
    if (last.metadata.price === process.env.STRIPE_PRICE_ID) return last.url;
    await stripe('checkout/sessions/' + encodeURIComponent(last.id) + '/expire', { method: 'POST' });
  }
  const session = await stripe('checkout/sessions', {
    method: 'POST', key: ['margen', id, process.env.STRIPE_PRICE_ID, last?.id || 'first'].join('-'),
    fields: {
      mode: 'subscription', customer, 'line_items[0][price]': process.env.STRIPE_PRICE_ID, 'line_items[0][quantity]': '1',
      'metadata[app]': 'margen', 'metadata[price]': process.env.STRIPE_PRICE_ID,
      'subscription_data[metadata][app]': 'margen', 'subscription_data[metadata][student_id]': id,
      success_url: returnUrl, cancel_url: returnUrl, locale: 'auto'
    }
  });
  return session.url;
}

export default async function handler(req, res) {
  try {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET') {
      if (new URL(req.url, 'https://localhost').searchParams.get('account') !== '1') {
        return res.status(200).json(await offer());
      }
      const { id } = await user(req);
      const record = await account(id);
      return res.status(200).json({ ...await offer(), status: record.status, hasCustomer: Boolean(record.customer_id),
        paid: isPaid(record.status), cancelAtPeriodEnd: !!record.cancel_at_period_end });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no admitido.' });
    const { id } = await user(req);
    const action = req.body?.action;
    if (!['portal', 'checkout'].includes(action)) throw problem(400, 'Selecciona una operación válida.');
    if (!process.env.APP_URL) throw problem(503, 'Los pagos aún no están disponibles.');
    const returnUrl = new URL('/aula.html#cuenta', process.env.APP_URL).href;
    const record = await account(id);
    if (action === 'checkout') return res.status(200).json({ url: await checkout(id, record, returnUrl) });
    if (!record.customer_id) throw problem(409, 'Aún no tienes una cuenta de facturación.');
    const portal = await stripe('billing_portal/sessions', {
      method: 'POST', fields: { customer: record.customer_id, return_url: returnUrl }
    });
    return res.status(200).json({ url: portal.url });
  } catch (error) {
    return fail(res, error);
  }
}
