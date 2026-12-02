import test from 'node:test';
import assert from 'node:assert/strict';
import { makeChatHandler } from '../api/chat.js';

function setup({ reserve = true, status = 'completed', flags = [false, false], key = 'example-test-value' } = {}) {
  const calls = [];
  const written = [];
  const owner = 'authenticated-account';
  const handler = makeChatHandler({
    env: { OPENAI_API_KEY: key }, authenticate: async () => ({ id: owner }),
    database: async (path, opts) => {
      calls.push({ path, opts });
      if (path.startsWith('profiles?')) {
        assert.match(path, /^profiles\?id=eq.authenticated-account&/);
        return [{ data: { subjects: ['Física'], language: 'ca', interests: ['cine'], email: 'private@example.test' } }];
      }
      if (path.startsWith('messages?')) {
        const q = new URLSearchParams(path.split('?')[1]);
        assert.equal(q.get('user_id'), 'eq.' + owner);
        assert.equal(q.get('subject'), 'eq."Física"');
        return [{ id: 2, role: 'assistant', content: 'Primer pas' }, { id: 1, role: 'user', content: 'Pregunta anterior' }];
      }
      if (path === 'rpc/reserve_usage') {
        assert.deepEqual(opts, { method: 'POST', body: { uid: owner } });
        return reserve;
      }
      assert.equal(path, 'messages');
      written.push(...opts.body);
    },
    fetcher: async (path, opts) => {
      const payload = JSON.parse(opts.body);
      calls.push({ path, payload });
      assert.equal(opts.headers.Authorization, 'Bearer ' + key);
      if (path.endsWith('/moderations')) return Response.json({ results: [{ flagged: flags.shift() }] });
      assert.equal(path, 'https://api.openai.com/v1/responses');
      assert.equal(payload.store, false);
      assert.match(payload.input[0].content, /catalán/);
      assert.doesNotMatch(JSON.stringify(payload), /private@example|authenticated-account|other-account/);
      assert.deepEqual(payload.input.slice(1, 3).map(x => x.content), ['Pregunta anterior', 'Primer pas']);
      return Response.json({ status, output: [{ content: [{ type: 'output_text', text: 'Una pista' }] }] });
    }
  });
  async function send(overrides = {}) {
    const req = { method: 'POST', body: { subject: 'Física', text: 'Una pista?', user_id: 'other-account' }, ...overrides };
    const res = { setHeader() {}, status(n) { this.code = n; return this; }, json(value) { this.value = value; } };
    await handler(req, res);
    return res;
  }
  return { send, calls, written };
}

test('el tutor usa contexto acotado y guarda la pareja en la cuenta autenticada', async () => {
  const { send, calls, written } = setup();
  const response = await send();
  assert.equal(response.code, 200);
  assert.equal(response.value.answer, 'Una pista');
  assert.equal(calls.filter(x => x.path.endsWith('/moderations')).length, 2);
  assert.deepEqual(written.map(x => [x.user_id, x.role]), [['authenticated-account', 'user'], ['authenticated-account', 'assistant']]);
});

test('la cuota denegada impide toda petición de pago', async () => {
  const { send, calls } = setup({ reserve: false });
  assert.equal((await send()).code, 429);
  assert.equal(calls.some(x => x.path.startsWith('https:')), false);
});

test('al faltar credenciales no se reserva una consulta', async () => {
  const { send, calls } = setup({ key: '' });
  assert.equal((await send()).code, 503);
  assert.equal(calls.some(x => x.path === 'rpc/reserve_usage'), false);
});

test('una materia ajena y una entrada desmesurada se rechazan antes del gasto', async () => {
  const { send, calls } = setup();
  assert.equal((await send({ body: { subject: 'Otra' } })).code, 403);
  assert.equal((await send({ body: { subject: 'Física', text: 'a'.repeat(5001) } })).code, 400);
  assert.equal(calls.some(x => x.path === 'rpc/reserve_usage'), false);
});

test('la lectura ordena el historial y limita la consulta a la cuenta y asignatura', async () => {
  const { send, calls } = setup();
  const { value, code } = await send({ method: 'GET', query: { subject: 'Física', before: '10', user_id: 'other-account' } });
  assert.equal(code, 200);
  assert.deepEqual(value.messages.map(x => x.id), [1, 2]);
  assert.match(calls[1].path, /id=lt.10/);
});

test('una generación interrumpida nunca queda como explicación completa', async () => {
  const { send, written } = setup({ status: 'incomplete' });
  assert.equal((await send()).code, 502);
  assert.equal(written.length, 0);
});

test('la moderación de entrada y salida impide guardar contenido rechazado', async () => {
  for (const flags of [[true], [false, true]]) {
    const { send, written } = setup({ flags });
    assert.equal((await send()).code, 422);
    assert.equal(written.length, 0);
  }
});
