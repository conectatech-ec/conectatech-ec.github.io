import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runPrivateCheckout, handleCheckoutAdmin, handleCheckoutPublic} from '../checkout-entry.mjs';
import {seal, unseal} from '../messenger-control.mjs';
import {CHECKOUT_CONFIG} from '../checkout-config.mjs';

async function fixture(t) {
  const folder = await mkdtemp(join(tmpdir(), 'checkout-private-new-'));
  let db;
  const box = {name: 'messenger-development', env: {
    FREE_TIER_VERIFIED: 'true', PILOT_TOKEN: 'synthetic-local-only-never-deployed'
  }, state: {storage: {}}};
  function open() {
    db = new DatabaseSync(join(folder, 'test.sqlite'));
    box.sql = {exec(sql, ...args) {const rows = db.prepare(sql).all(...args); return {toArray: () => rows};}};
    box.state.storage.transactionSync = fn => {
      db.exec('BEGIN IMMEDIATE');
      try {const value = fn(); db.exec('COMMIT'); return value;}
      catch (error) {db.exec('ROLLBACK'); throw error;}
    };
  }
  open();
  t.after(async () => {db.close(); await rm(folder, {recursive: true});});
  const deps = {clock: () => Date.parse('2026-11-19T04:00:00Z'), seal, unseal,
    sourceProvider: async () => ({sourceHash: 'a'.repeat(64), version: 'b'.repeat(64),
      cutDate: '2026-11-18', sourceGeneratedAt: '2026-11-19T03:00:00Z',
      sourceTimestampBasis: 'original_workbook_core', products: [{sku: 'ADAP004', name: 'Producto sintético',
        stock: 3, priceCents: 350, pvpCents: 402, url: 'https://conectatech-ec.github.io/productos/prueba/',
        image: 'https://conectatech-ec.github.io/imagenes/prueba.webp'}]})};
  const call = action => runPrivateCheckout('/web-checkout/private-test/' + action,
    new Request('https://inbox/', {method: 'POST'}), box, deps);
  return {box, deps, call, rows: sql => db.prepare(sql).all(), restart() {db.close(); open();}};
}

test('nueva ruta privada exige autenticación y compra pública conserva cierre', async () => {
  assert.equal(CHECKOUT_CONFIG.enabled, false);
  assert.deepEqual(CHECKOUT_CONFIG.deliveries, []);
  const privateResponse = await handleCheckoutAdmin(new Request('https://example.test/api/compra/admin/prueba', {method: 'POST'}), {});
  assert.equal(privateResponse.status, 401);
  const publicResponse = await handleCheckoutPublic(new Request('https://example.test/api/compra/catalogo', {
    headers: {Origin: 'https://conectatech-ec.github.io'}}), {});
  assert.equal(publicResponse.status, 503);
});

test('nuevo recorrido privado crea exactamente un sintético, cancela y verifica tras otra solicitud/reinicio', async t => {
  const s = await fixture(t);
  const response = await s.call('run');
  const result = await response.json();
  assert.equal(response.status, 200, JSON.stringify(result));
  assert.equal(result.quote, 200);
  assert.equal(result.confirm, 201);
  assert.equal(result.totalCents, 850);
  assert.equal(result.allocation, 'cancelled');
  assert.equal(result.duplicatePrevented, true);
  const stored = s.rows('SELECT receipt, customer_sealed FROM checkout_orders')[0];
  assert.equal(JSON.parse(stored.receipt).liveOrder, false);
  assert.equal(JSON.parse(stored.receipt).syntheticTest, true);
  assert.ok(!stored.customer_sealed.includes('Cliente sintético'));
  s.restart();
  const verification = await s.call('verify');
  assert.equal(verification.status, 200, JSON.stringify(await verification.clone().json()));
  assert.equal((await verification.json()).verifiedInSeparateRequest, true);
  assert.equal((await s.call('run')).status, 409);
  assert.equal(s.rows('SELECT count(*) AS n FROM checkout_orders')[0].n, 1);
});

test('fuente caducada bloquea antes de crear tablas y no se sustituye por fixture remoto', async t => {
  const s = await fixture(t);
  const getSource = s.deps.sourceProvider;
  s.deps.sourceProvider = async () => ({...await getSource(), sourceGeneratedAt: '2026-11-17T03:00:00Z'});
  const response = await s.call('run');
  assert.equal((await response.json()).error, 'FUENTE_PRUEBA_NO_VIGENTE');
  assert.equal(s.rows("SELECT name FROM sqlite_master WHERE name LIKE 'checkout_%'").length, 0);
});

test('caducidad del acceso privado cierra el ensayo sin escribir', async t => {
  const s = await fixture(t);
  s.deps.clock = () => Date.parse('2026-11-26T04:27:09Z');
  assert.equal((await s.call('run')).status, 503);
  assert.equal(s.rows("SELECT name FROM sqlite_master WHERE name LIKE 'checkout_%'").length, 0);
});

test('GET identifica entry y store y prueba ausencia sin crear pedido ni consumir permiso', async t => {
  const s = await fixture(t);
  t.mock.method(Date, 'now', s.deps.clock);
  const env = s.box.env;
  env.MESSENGER_TEST_INBOX = {idFromName: name => name, get(name) {
    assert.equal(name, 'messenger-development');
    return {fetch(url, options) {
      assert.equal(new URL(url).pathname, '/web-checkout/private-test/verify');
      assert.equal(options.method, 'POST'); // Existing internal RPC for the external GET.
      return runPrivateCheckout(new URL(url).pathname, new Request(url, options), s.box, s.deps);
    }};
  }};
  const response = await handleCheckoutAdmin(new Request('https://pilot/api/compra/admin/prueba', {
    headers: {Authorization: 'Bearer ' + env.PILOT_TOKEN}
  }), env);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {error: 'PEDIDO_PRUEBA_NO_ENCONTRADO', syntheticTest: true});
  assert.equal(response.headers.get('X-CT-PR396-Entry'), 'CT_PR396_STATE_V1');
  assert.equal(response.headers.get('X-CT-PR396-Store'), 'CT_PR396_STATE_V1');
  assert.equal(s.rows('SELECT count(*) AS n FROM checkout_orders')[0].n, 0);
  assert.equal(s.rows("SELECT count(*) AS n FROM checkout_rate WHERE scope LIKE 'private-test:%'")[0].n, 0);
});

test('entry nuevo y store anterior dan 404 distinguible de ausencia confirmada', async t => {
  const s = await fixture(t);
  t.mock.method(Date, 'now', s.deps.clock);
  const response = await handleCheckoutAdmin(new Request('https://pilot/api/compra/admin/prueba', {
    headers: {Authorization: 'Bearer ' + s.box.env.PILOT_TOKEN}
  }), {...s.box.env, MESSENGER_TEST_INBOX: {idFromName: name => name, get: () => ({
    fetch: async () => Response.json({error: 'RUTA_NO_DISPONIBLE'}, {status: 404})
  })}});
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('X-CT-PR396-Entry'), 'CT_PR396_STATE_V1');
  assert.equal(response.headers.get('X-CT-PR396-Store'), null);
  assert.deepEqual(await response.json(), {error: 'RUTA_NO_DISPONIBLE'});
});

test('GET sin autorización no alcanza el store ni expone el marcador privado', async () => {
  let calls = 0;
  const response = await handleCheckoutAdmin(new Request('https://pilot/api/compra/admin/prueba'), {
    PILOT_TOKEN: 'synthetic-only', MESSENGER_TEST_INBOX: {idFromName() {calls++;}}
  });
  assert.equal(response.status, 401);assert.equal(calls, 0);
  assert.equal(response.headers.get('X-CT-PR396-Entry'), null);
  assert.equal(response.headers.get('X-CT-PR396-Store'), null);
});

test('GET detecta permiso durable consumido sin pedido y no invita a otro POST', async t => {
  const s = await fixture(t), provider = s.deps.sourceProvider;
  s.deps.sourceProvider = async () => ({...await provider(), products: (await provider()).products.map(p => ({...p, stock: 0}))});
  assert.equal((await s.call('run')).status, 503);
  assert.equal(s.rows('SELECT count(*) AS n FROM checkout_orders')[0].n, 0);
  const before = s.rows("SELECT * FROM checkout_rate WHERE scope LIKE 'private-test:%'");
  assert.equal(before.length, 1);
  const response = await s.call('verify');
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error, 'PRUEBA_PRIVADA_YA_CONSUMIDA');
  assert.equal(response.headers.get('X-CT-PR396-Store'), 'CT_PR396_STATE_V1');
  assert.deepEqual(s.rows("SELECT * FROM checkout_rate WHERE scope LIKE 'private-test:%'"), before);
  assert.equal(s.rows('SELECT count(*) AS n FROM checkout_orders')[0].n, 0);
});
