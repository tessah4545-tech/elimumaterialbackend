/**
 * Gateway tests: KCB <-> Paystack switch, Paystack M-PESA charge, verification, webhook, and the
 * unchanged KCB path. Runs with plain `node test/gateway.test.js` (no network, no database):
 * the real routes/payments.js is loaded with a tiny Express router, an in-memory database and a mocked fetch().
 */
const Module = require('module');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');

// ---------- stand-ins for express / jsonwebtoken / the Postgres-backed db ----------
class Router {
  constructor() { this.routes = []; }
}
['get', 'post', 'put', 'delete'].forEach(m => {
  Router.prototype[m] = function (p, ...h) { this.routes.push({ m: m.toUpperCase(), p, h }); return this; };
});
const express = () => ({}); express.Router = () => new Router();
const jwt = {
  verify(t) { const u = JSON.parse(Buffer.from(t, 'base64').toString()); return u; },
  sign(o) { return Buffer.from(JSON.stringify(o)).toString('base64'); }
};
function memoryDb() {
  const match = (d, q) => Object.entries(q || {}).every(([k, v]) => k === '$or' ? v.some(s => match(d, s)) : d[k] === v);
  const store = () => {
    const rows = [];
    const cursor = (list) => ({ sort() { return cursor(list); }, limit(n) { return cursor(list.slice(0, n)); }, then(r, j) { return Promise.resolve(list).then(r, j); } });
    return {
      rows,
      find: (q) => cursor(rows.filter(d => match(d, q))),
      findOne: async (q) => rows.find(d => match(d, q)) || null,
      insert: async (d) => { const r = { _id: 'id' + (rows.length + 1), ...d }; rows.push(r); return r; },
      update: async (q, u) => { const d = rows.find(x => match(x, q)); if (!d) return 0; Object.assign(d, u.$set || u); return 1; },
      count: async (q) => rows.filter(d => match(d, q)).length
    };
  };
  return { payments: store(), settings: store(), users: store() };
}
let FAKE_DB;
const realLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'express') return express;
  if (request === 'jsonwebtoken') return jwt;
  if (request === '../models/db') return FAKE_DB;
  return realLoad.apply(this, arguments);
};

function loadRouter(env) {
  for (const k of ['KCB_CONSUMER_KEY', 'KCB_CONSUMER_SECRET', 'KCB_CALLBACK_URL', 'KCB_SHORTCODE', 'KCB_TILL', 'PAYSTACK_SECRET_KEY', 'DEFAULT_PAYMENT_GATEWAY']) delete process.env[k];
  Object.assign(process.env, env);
  FAKE_DB = memoryDb();
  for (const k of Object.keys(require.cache)) if (/routes[\\/]payments\.js$|middleware[\\/]auth\.js$/.test(k)) delete require.cache[k];
  const router = require('../routes/payments');
  return { router, db: FAKE_DB };
}
function match(route, url) {
  const names = []; const re = new RegExp('^' + route.p.replace(/:([A-Za-z]+)/g, (_, n) => { names.push(n); return '([^/]+)'; }) + '$');
  const m = re.exec(url); if (!m) return null;
  return Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
}
async function call(router, method, url, { user, body, headers = {}, rawBody } = {}) {
  const route = router.routes.find(r => r.m === method && match(r, url));
  assert.ok(route, `no route ${method} ${url}`);
  const req = { params: match(route, url), body: body || {}, headers: { ...headers }, rawBody };
  if (user) req.headers.authorization = 'Bearer ' + jwt.sign(user);
  const res = { statusCode: 200, body: undefined, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, sendStatus(c) { this.statusCode = c; return this; } };
  let i = 0; const pending = [];
  // Like Express, middleware calls next() without awaiting it, so wait for every handler in the chain to settle.
  const next = () => { const h = route.h[i++]; if (h) pending.push(Promise.resolve(h(req, res, next))); };
  next();
  while (pending.length) await pending.shift();
  return res;
}
const student = { id: 'u1', email: 'student@example.test', role: 'student' };
const admin = { id: 'a1', email: 'admin@example.test', role: 'admin' };
const KCB_ENV = { KCB_CONSUMER_KEY: 'k', KCB_CONSUMER_SECRET: 's', KCB_CALLBACK_URL: 'https://api.test/callback', KCB_SHORTCODE: '123456', KCB_TILL: '123456' };

let calls = [], script = [];
global.fetch = async (url, opts = {}) => {
  calls.push({ url: String(url), opts, body: opts.body ? JSON.parse(opts.body) : null });
  const next = script.shift() || (() => ({ status: 200, json: {} }));
  const r = typeof next === 'function' ? next(String(url), opts) : next;
  return { ok: r.status >= 200 && r.status < 300, status: r.status, json: async () => r.json };
};
const reset = () => { calls = []; script = []; };
const kcbOk = () => [
  { status: 200, json: { access_token: 'tok', expires_in: 3599 } },
  { status: 200, json: { header: { statusCode: '0' }, response: { ResponseCode: '0', CheckoutRequestID: 'CHK1', MerchantRequestID: 'MER1', CustomerMessage: 'sent' } } }
];
const sleep = ms => new Promise(r => setTimeout(r, ms));

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('default gateway is KCB; students can read which one is live; no secrets are exposed', async () => {
  const { router } = loadRouter(KCB_ENV);
  const r = await call(router, 'GET', '/gateway');
  assert.deepStrictEqual(r.body, { gateway: 'kcb', label: 'KCB Buni M-PESA' });
});

test('KCB flow is unchanged: token + STK push with the same payload, record stamped gateway=kcb', async () => {
  reset(); const { router, db } = loadRouter(KCB_ENV); script = kcbOk();
  const r = await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '0797977136', unitCode: 'BIO101', unitName: 'Biology', kind: 'notes' } });
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(r.body.ok, true); assert.strictEqual(r.body.checkoutRequestId, 'CHK1');
  assert.ok(calls[0].url.includes('/token')); assert.ok(calls[1].url.includes('/stkpush'));
  assert.strictEqual(calls[1].body.amount, '23'); assert.strictEqual(calls[1].body.phoneNumber, '254797977136'); assert.strictEqual(calls[1].body.orgShortCode, '123456');
  assert.ok(!calls.some(c => c.url.includes('paystack')));
  const p = db.payments.rows[0]; assert.strictEqual(p.gateway, 'kcb'); assert.strictEqual(p.status, 'pending');
});

test('KCB callback still completes a payment (existing handler untouched)', async () => {
  reset(); const { router, db } = loadRouter(KCB_ENV); script = kcbOk();
  await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '0797977136', unitCode: 'BIO101', kind: 'paper' } });
  await call(router, 'POST', '/callback', { body: { Body: { stkCallback: { CheckoutRequestID: 'CHK1', MerchantRequestID: 'MER1', ResultCode: 0, CallbackMetadata: { Item: [{ Name: 'MpesaReceiptNumber', Value: 'QWE123' }, { Name: 'Amount', Value: 20 }] } } } } });
  assert.strictEqual(db.payments.rows[0].status, 'success'); assert.strictEqual(db.payments.rows[0].mpesaReceipt, 'QWE123');
});

test('admin switch: refused until the gateway is configured, admin-only, validated, then persisted', async () => {
  const noPaystack = loadRouter(KCB_ENV);
  let r = await call(noPaystack.router, 'PUT', '/admin/gateway', { user: admin, body: { gateway: 'paystack' } });
  assert.strictEqual(r.statusCode, 400); assert.match(r.body.error, /PAYSTACK_SECRET_KEY/);
  const { router, db } = loadRouter({ ...KCB_ENV, PAYSTACK_SECRET_KEY: 'sk_test_x' });
  r = await call(router, 'PUT', '/admin/gateway', { user: student, body: { gateway: 'paystack' } }); assert.strictEqual(r.statusCode, 403);
  r = await call(router, 'PUT', '/admin/gateway', { body: { gateway: 'paystack' } }); assert.strictEqual(r.statusCode, 401);
  r = await call(router, 'PUT', '/admin/gateway', { user: admin, body: { gateway: 'stripe' } }); assert.strictEqual(r.statusCode, 400);
  r = await call(router, 'PUT', '/admin/gateway', { user: admin, body: { gateway: 'paystack' } });
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(r.body.active, 'paystack'); assert.strictEqual(r.body.updatedBy, 'admin@example.test');
  assert.deepStrictEqual(r.body.gateways.map(g => [g.id, g.configured]), [['kcb', true], ['paystack', true]]);
  assert.strictEqual(db.settings.rows.length, 1);
  r = await call(router, 'GET', '/gateway'); assert.strictEqual(r.body.gateway, 'paystack');
  r = await call(router, 'PUT', '/admin/gateway', { user: admin, body: { gateway: 'kcb' } }); assert.strictEqual(r.body.active, 'kcb');
  assert.strictEqual(db.settings.rows.length, 1, 'the setting is updated in place, not duplicated');
  r = await call(router, 'GET', '/admin/gateway', { user: student }); assert.strictEqual(r.statusCode, 403);
});

async function paystackReady() {
  reset();
  const ctx = loadRouter({ ...KCB_ENV, PAYSTACK_SECRET_KEY: 'sk_test_x' });
  await call(ctx.router, 'PUT', '/admin/gateway', { user: admin, body: { gateway: 'paystack' } });
  return ctx;
}
const chargeOk = () => ({ status: 200, json: { status: true, message: 'Charge attempted', data: { reference: 'x', status: 'pay_offline', display_text: 'Please complete the authorisation on your phone' } } });

test('Paystack active: M-PESA charge is sent to Paystack (KES x100, +254 phone, student email); KCB is not called', async () => {
  const { router, db } = await paystackReady(); script = [chargeOk()];
  const r = await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '0797 977 136', unitCode: 'BIO101', unitName: 'Biology', kind: 'notes', courseId: 'c1' } });
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(r.body.ok, true); assert.match(r.body.customerMessage, /phone/); assert.ok(r.body.reference.startsWith('ELM'));
  assert.strictEqual(calls.length, 1); assert.strictEqual(calls[0].url, 'https://api.paystack.co/charge');
  assert.strictEqual(calls[0].opts.headers.Authorization, 'Bearer sk_test_x');
  const b = calls[0].body;
  assert.strictEqual(b.amount, 2300); assert.strictEqual(b.currency, 'KES'); assert.strictEqual(b.email, 'student@example.test');
  assert.deepStrictEqual(b.mobile_money, { phone: '+254797977136', provider: 'mpesa' }); assert.strictEqual(b.reference, r.body.reference);
  const p = db.payments.rows[0]; assert.strictEqual(p.gateway, 'paystack'); assert.strictEqual(p.status, 'pending'); assert.strictEqual(p.amount, 23);
});

test('Paystack: past paper is KES 20 (2000), bad phone and missing unit are rejected before any charge', async () => {
  const { router } = await paystackReady(); script = [chargeOk()];
  await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '0711111111', unitCode: 'BIO101', kind: 'paper' } });
  assert.strictEqual(calls[0].body.amount, 2000);
  reset();
  let r = await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '123', unitCode: 'BIO101' } }); assert.strictEqual(r.statusCode, 400);
  r = await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '0797977136' } }); assert.strictEqual(r.statusCode, 400);
  assert.strictEqual(calls.length, 0);
});

test('Paystack rejection or network failure marks the payment failed and tells the student why', async () => {
  const { router, db } = await paystackReady();
  script = [{ status: 400, json: { status: false, message: 'Invalid phone number' } }];
  let r = await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '0797977136', unitCode: 'U1' } });
  assert.strictEqual(r.statusCode, 400); assert.match(r.body.error, /Invalid phone/); assert.strictEqual(db.payments.rows[0].status, 'failed');
  script = [() => { throw new Error('ECONNRESET'); }];
  r = await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '0797977136', unitCode: 'U2' } });
  assert.strictEqual(r.statusCode, 502); assert.strictEqual(db.payments.rows[1].status, 'failed');
});

async function startedPayment(router) {
  script = [chargeOk()];
  const r = await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '0797977136', unitCode: 'BIO101', kind: 'notes' } });
  reset(); return r.body.reference;
}
const verifyReply = (o) => ({ status: 200, json: { status: true, data: o } });

test('status polling verifies with Paystack: success unlocks with the M-PESA receipt, owner-only', async () => {
  const { router, db } = await paystackReady(); const ref = await startedPayment(router);
  script = [verifyReply({ status: 'ongoing' })];
  let r = await call(router, 'GET', '/status/' + ref, { user: student }); assert.strictEqual(r.body.status, 'pending');
  await sleep(4100); // verification is throttled to once per 4 s per payment
  script = [verifyReply({ status: 'success', amount: 2300, currency: 'KES', id: 987, receipt_number: 'TKA1B2C3', paid_at: '2026-12-14T08:00:00.000Z' })];
  r = await call(router, 'GET', '/status/' + ref, { user: student });
  assert.strictEqual(r.body.status, 'success'); assert.strictEqual(r.body.mpesaReceipt, 'TKA1B2C3');
  assert.strictEqual(calls[calls.length - 1].url, 'https://api.paystack.co/transaction/verify/' + ref);
  assert.strictEqual(db.payments.rows[0].gatewayTransactionId, '987');
  r = await call(router, 'GET', '/status/' + ref, { user: { ...student, id: 'someone-else' } }); assert.strictEqual(r.statusCode, 404);
});

test('status polling is throttled: rapid polls cause one Paystack call', async () => {
  const { router } = await paystackReady(); const ref = await startedPayment(router);
  script = [verifyReply({ status: 'ongoing' }), verifyReply({ status: 'ongoing' }), verifyReply({ status: 'ongoing' })];
  for (let i = 0; i < 3; i++) await call(router, 'GET', '/status/' + ref, { user: student });
  assert.strictEqual(calls.length, 1);
});

test('a wrong amount is never treated as paid', async () => {
  const { router, db } = await paystackReady(); const ref = await startedPayment(router);
  script = [verifyReply({ status: 'success', amount: 100, currency: 'KES', id: 1 })];
  const r = await call(router, 'GET', '/status/' + ref, { user: student });
  assert.strictEqual(r.body.status, 'failed'); assert.match(r.body.resultDesc, /mismatch/i); assert.strictEqual(db.payments.rows[0].mpesaReceipt, null);
});

test('cancelled / failed / unanswered prompts map to the same statuses the student UI already handles', async () => {
  for (const [reply, expected] of [
    [{ status: 'failed', gateway_response: 'Request cancelled by user' }, 'cancelled'],
    [{ status: 'failed', gateway_response: 'Insufficient funds' }, 'failed'],
    [{ status: 'failed', gateway_response: 'The transaction timed out' }, 'timeout']]) {
    const { router } = await paystackReady(); const ref = await startedPayment(router);
    script = [verifyReply(reply)];
    const r = await call(router, 'GET', '/status/' + ref, { user: student });
    assert.strictEqual(r.body.status, expected, JSON.stringify(reply));
  }
  const { router, db } = await paystackReady(); const ref = await startedPayment(router);
  db.payments.rows[0].createdAt = new Date(Date.now() - 6 * 60 * 1000).toISOString();
  script = [verifyReply({ status: 'abandoned' })];
  const r = await call(router, 'GET', '/status/' + ref, { user: student }); assert.strictEqual(r.body.status, 'timeout');
});

const sign = (secret, raw) => crypto.createHmac('sha512', secret).update(raw).digest('hex');
test('webhook: bad signature rejected, signed charge.success unlocks (re-verified), replay is harmless, unknown refs ignored', async () => {
  const { router, db } = await paystackReady(); const ref = await startedPayment(router);
  const raw = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: ref } }));
  let r = await call(router, 'POST', '/paystack/webhook', { body: JSON.parse(raw), rawBody: raw, headers: { 'x-paystack-signature': 'nope' } });
  assert.strictEqual(r.statusCode, 401); assert.strictEqual(db.payments.rows[0].status, 'pending'); assert.strictEqual(calls.length, 0);
  script = [verifyReply({ status: 'success', amount: 2300, currency: 'KES', id: 55, receipt_number: 'RCPT9' })];
  r = await call(router, 'POST', '/paystack/webhook', { body: JSON.parse(raw), rawBody: raw, headers: { 'x-paystack-signature': sign('sk_test_x', raw) } });
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(db.payments.rows[0].status, 'success'); assert.strictEqual(db.payments.rows[0].mpesaReceipt, 'RCPT9');
  const n = calls.length;
  r = await call(router, 'POST', '/paystack/webhook', { body: JSON.parse(raw), rawBody: raw, headers: { 'x-paystack-signature': sign('sk_test_x', raw) } });
  assert.strictEqual(calls.length, n, 'an already-paid payment is not verified or changed again'); assert.strictEqual(db.payments.rows[0].status, 'success');
  const other = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: 'NOPE' } }));
  r = await call(router, 'POST', '/paystack/webhook', { body: JSON.parse(other), rawBody: other, headers: { 'x-paystack-signature': sign('sk_test_x', other) } });
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(calls.length, n);
});

test('a webhook that says "success" but Paystack disagrees does not unlock anything', async () => {
  const { router, db } = await paystackReady(); const ref = await startedPayment(router);
  const raw = Buffer.from(JSON.stringify({ event: 'charge.success', data: { reference: ref } }));
  script = [verifyReply({ status: 'failed', gateway_response: 'declined' })];
  await call(router, 'POST', '/paystack/webhook', { body: JSON.parse(raw), rawBody: raw, headers: { 'x-paystack-signature': sign('sk_test_x', raw) } });
  assert.notStrictEqual(db.payments.rows[0].status, 'success');
});

test('switching back and forth: new payments follow the active gateway; an in-flight Paystack payment still completes', async () => {
  const { router, db } = await paystackReady(); const ref = await startedPayment(router);
  await call(router, 'PUT', '/admin/gateway', { user: admin, body: { gateway: 'kcb' } });
  script = kcbOk();
  await call(router, 'POST', '/stk-push', { user: student, body: { phoneNumber: '0797977136', unitCode: 'CHE102', kind: 'notes' } });
  assert.ok(calls[0].url.includes('/token'), 'KCB used after switching back');
  assert.deepStrictEqual(db.payments.rows.map(p => p.gateway), ['paystack', 'kcb']);
  reset(); script = [verifyReply({ status: 'success', amount: 2300, currency: 'KES', id: 7, receipt_number: 'LATE1' })];
  const r = await call(router, 'GET', '/status/' + ref, { user: student });
  assert.strictEqual(r.body.status, 'success', 'the earlier Paystack payment is still honoured');
});

test('wallet summary counts money from both gateways; admin-only', async () => {
  const { router, db } = await paystackReady(); db.payments.rows.push(
    { _id: 'a', status: 'success', amount: 23, gateway: 'kcb' }, { _id: 'b', status: 'success', amount: 20, gateway: 'paystack' }, { _id: 'c', status: 'pending', amount: 23, gateway: 'paystack' });
  let r = await call(router, 'GET', '/admin/summary', { user: admin }); assert.strictEqual(r.body.collected, 43); assert.strictEqual(r.body.total, 3);
  r = await call(router, 'GET', '/admin/summary', { user: student }); assert.strictEqual(r.statusCode, 403);
});

(async () => {
  let failed = 0;
  for (const [name, fn] of tests) {
    try { await fn(); console.log('PASS  ' + name); } catch (e) { failed++; console.log('FAIL  ' + name + '\n      ' + (e.stack || e).split('\n').slice(0, 4).join('\n      ')); }
  }
  console.log(`\n${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
