import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { applyEvent, verifySignature } from '../api/webhook.js';
import { priceText, syncSubscription } from '../lib/stripe.js';

test('La firma admite rotación y comprueba cuerpo exacto y antigüedad', () => {
  const raw = Buffer.from('{"id":"evt_local"}');
  const secret = 'fixture';
  const time = 1700000000;
  const signature = createHmac('sha256', secret).update(time + '.').update(raw).digest('hex');
  const header = 't=' + time + ',v1=invalid,v1=' + signature;
  assert.ok(verifySignature(raw, header, secret, time * 1000));
  assert.equal(verifySignature(Buffer.from('{}'), header, secret, time * 1000), false);
  assert.equal(verifySignature(raw, header, secret, (time + 301) * 1000), false);
  assert.equal(verifySignature(raw, header, '', time * 1000), false);
});

test('El webhook relaciona la cuenta por cliente propio y descarta clientes ajenos', async () => {
  const event = { type: 'invoice.paid', data: { object: { customer: 'cus_123', metadata: { student_id: 'externo' } } } };
  const lookup = async path => {
    assert.match(path, /customer_id=eq.cus_123/);
    return [{ user_id: 'interno' }];
  };
  const actions = [];
  await applyEvent(event, lookup, (...args) => actions.push(args));
  await applyEvent(event, async () => [], (...args) => actions.push(args));
  assert.deepEqual(actions, [['cus_123', 'interno']]);
});

test('Estado vigente de Stripe en altas, renovaciones, impagos y bajas', async t => {
  const id = 'student';
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const path = new URL(url).pathname;
    if (path.endsWith('/rpc/billing_next_version')) return Response.json(7);
    if (path === '/v1/subscriptions') return Response.json({
      data: [
        { status: 'active', metadata: { app: 'otro', student_id: id } },
        { status: current, cancel_at_period_end: cancelling, metadata: { app: 'margen', student_id: id } }
      ]
    });
    assert.equal(opts.method, 'PATCH');
    assert.match(String(url), /sync_version=lt.7/);
    assert.deepEqual(JSON.parse(opts.body), { status: current, cancel_at_period_end: cancelling, sync_version: 7 });
    return new Response(null, { status: 204 });
  });
  const old = Object.fromEntries(['STRIPE_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_URL'].map(k => [k, process.env[k]]));
  t.after(() => { for (const [k,v] of Object.entries(old)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  Object.assign(process.env, { STRIPE_SECRET_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test', SUPABASE_URL: 'https://db.example' });
  let current, cancelling;
  for ([current, cancelling] of [['active',false],['active',true],['past_due',false],['canceled',false]]) {
    assert.equal(await syncSubscription('cus_123', id), current);
  }
});

test('El precio visible procede del importe, moneda y periodicidad comprobados', () => {
  const price = { active: true, type: 'recurring', unit_amount: 750, currency: 'eur', recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' } };
  assert.match(priceText(price), /7,50.*€ al mes/);
  assert.throws(() => priceText({ ...price, recurring: { interval: 'year' } }));
  assert.throws(() => priceText({ ...price, active: false }));
});

test('Checkout usa la identidad autenticada, el precio del servidor y una clave estable al reintentar', async t => {
  const { default: handler } = await import('../api/billing.js');
  const vars = { APP_URL: 'https://margen.example', STRIPE_SECRET_KEY: 'test', STRIPE_WEBHOOK_SECRET: 'test',
    STRIPE_PRICE_ID: 'price_test', SUPABASE_URL: 'https://db.example', SUPABASE_ANON_KEY: 'test', SUPABASE_SERVICE_ROLE_KEY: 'test' };
  const old = Object.fromEntries(Object.keys(vars).map(k => [k, process.env[k]]));
  Object.assign(process.env, vars);
  t.after(() => { for (const [k,v] of Object.entries(old)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const path = new URL(url).pathname;
    if (path === '/auth/v1/user') return Response.json({ id: 'real' });
    if (path === '/rest/v1/billing' && opts.method !== 'PATCH') {
      assert.match(String(url), /user_id=eq.real/);
      return Response.json([{ customer_id:'cus_own', status:'free' }]);
    }
    if (path === '/v1/prices/price_test') return Response.json({
      id: 'price_test', active: true, type:'recurring', unit_amount:500, currency:'eur',
      recurring:{interval:'month',interval_count:1,usage_type:'licensed'}
    });
    if (path === '/rest/v1/rpc/billing_next_version') return Response.json(1);
    if (path === '/rest/v1/billing') return new Response(null, {status:204});
    if (path === '/v1/subscriptions' || path === '/v1/checkout/sessions' && opts.method === 'GET') return Response.json({ data: [] });
    assert.equal(path, '/v1/checkout/sessions');
    assert.equal(opts.body.get('customer'), 'cus_own');
    assert.equal(opts.body.get('line_items[0][price]'), 'price_test');
    assert.equal(opts.body.get('subscription_data[metadata][student_id]'), 'real');
    calls.push(opts.headers['Idempotency-Key']);
    return Response.json({url:'https://checkout.stripe.com/example'});
  });
  const req = {method:'POST', headers:{cookie:'m_access=fixture',origin:vars.APP_URL},
    body:{action:'checkout',customer_id:'cus_foreign',user_id:'foreign',price:'price_foreign'}};
  const res = {setHeader(){},status(code){this.code=code;return this;},json(content){this.content=content;}};
  for (let attempt=0;attempt<2;attempt++) {
    await handler(req,res);
    assert.equal(res.code,200);
    assert.match(res.content.url,/checkout.stripe.com/);
  }
  assert.equal(calls.length,2);
  assert.equal(calls[0],calls[1]);
  await handler({...req,headers:{origin:vars.APP_URL}},res);
  assert.equal(res.code,401);
});
