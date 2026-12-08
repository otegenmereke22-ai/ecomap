// API тесттері: `npm test`
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');
const { seed } = require('../src/seed');
const { createApp } = require('../src/app');
const { distanceKm } = require('../src/geo');

let server;
let base;

before(async () => {
  const db = openDb(':memory:');
  seed(db, { adminPassword: 'test-pass' });
  server = createApp(db, { rateLimits: false }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

async function req(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = res.status === 204 ? null : await res.json();
  return { status: res.status, data };
}

async function login() {
  const { data } = await req('/api/admin/login', { method: 'POST', body: { username: 'admin', password: 'test-pass' } });
  return data.token;
}

const validPoint = {
  name: 'Тест пункті', address: 'Ақтау қ., 8 шағын аудан', lat: 43.66, lng: 51.17, types: ['plastic'],
};

test('қашықтық формуласы дұрыс есептейді', () => {
  assert.equal(distanceKm(43.65, 51.16, 43.65, 51.16), 0);
  const d = distanceKm(43.65, 51.16, 43.66, 51.16); // ~1.11 км
  assert.ok(d > 1.1 && d < 1.12);
});

test('тек бекітілген пункттер көрсетіледі', async () => {
  const { status, data } = await req('/api/points');
  assert.equal(status, 200);
  assert.equal(data.length, 10);
  assert.ok(data.every((p) => p.status === 'approved'));
  assert.ok(data.every((p) => !('suggested_by' in p)));
});

test('қалдық түрі бойынша сүзу', async () => {
  const { data } = await req('/api/points?type=battery');
  assert.ok(data.length > 0);
  assert.ok(data.every((p) => p.types.includes('battery')));
});

test('іздеу атауы мен мекенжайы бойынша', async () => {
  const { data } = await req('/api/points?q=' + encodeURIComponent('32 шағын'));
  assert.equal(data.length, 1);
});

test('ең жақын пункт қашықтықпен қайтарылады', async () => {
  const { status, data } = await req('/api/points/nearest?lat=43.6905&lng=51.1912&type=battery');
  assert.equal(status, 200);
  assert.equal(data.name, 'Университет батарея қорабы');
  assert.ok(data.distance_km < 0.01);
  assert.equal((await req('/api/points/nearest')).status, 400);
});

test('бекітілмеген пункт ашық API-де жоқ', async () => {
  assert.equal((await req('/api/points/11')).status, 404); // pending
  assert.equal((await req('/api/points/abc')).status, 404);
});

test('ұсыныс валидациясы', async () => {
  const { status, data } = await req('/api/points', { method: 'POST', body: { name: 'A', lat: 10, lng: 10, types: ['uranium'] } });
  assert.equal(status, 400);
  assert.ok(data.fields.name && data.fields.address && data.fields.location && data.fields.types);
});

test('ұсыныс әкімші бекіткенге дейін жарияланбайды', async () => {
  const created = await req('/api/points', { method: 'POST', body: validPoint });
  assert.equal(created.status, 201);
  assert.equal(created.data.status, 'pending');
  const id = created.data.id;

  let list = (await req('/api/points')).data;
  assert.ok(!list.some((p) => p.id === id));

  const token = await login();
  const approved = await req(`/api/admin/points/${id}/status`, { method: 'PATCH', body: { status: 'approved' }, token });
  assert.equal(approved.status, 200);

  list = (await req('/api/points')).data;
  assert.ok(list.some((p) => p.id === id));
});

test('шағым жіберу және әкімшіде көру', async () => {
  assert.equal((await req('/api/points/1/complaints', { method: 'POST', body: { reason: 'bad' } })).status, 400);
  assert.equal((await req('/api/points/1/complaints', { method: 'POST', body: { reason: 'other', message: '' } })).status, 400);
  const ok = await req('/api/points/1/complaints', { method: 'POST', body: { reason: 'closed', message: 'Жабық' } });
  assert.equal(ok.status, 201);

  const token = await login();
  const { data } = await req('/api/admin/complaints?status=open', { token });
  assert.ok(data.some((c) => c.id === ok.data.id && c.point_id === 1));
});

test('әкімші API токенсіз жабық', async () => {
  assert.equal((await req('/api/admin/points')).status, 401);
  assert.equal((await req('/api/admin/stats', { token: 'fake' })).status, 401);
  const bad = await req('/api/admin/login', { method: 'POST', body: { username: 'admin', password: 'wrong' } });
  assert.equal(bad.status, 401);
});

test('статистика', async () => {
  const token = await login();
  const { status, data } = await req('/api/admin/stats', { token });
  assert.equal(status, 200);
  assert.ok(data.byStatus.approved >= 10);
  assert.equal(data.byType.length, 5);
  assert.ok(data.complaints.open >= 1);
});

test('шығудан кейін токен жарамсыз', async () => {
  const token = await login();
  assert.equal((await req('/api/admin/logout', { method: 'POST', token })).status, 200);
  assert.equal((await req('/api/admin/stats', { token })).status, 401);
});

test('ЖИ тану нәтижесін тіркеу және статистика', async () => {
  const bad = await req('/api/recognitions', { method: 'POST', body: { type: 'uranium', confidence: 2 } });
  assert.equal(bad.status, 400);
  assert.ok(bad.data.fields.type && bad.data.fields.confidence);

  assert.equal((await req('/api/recognitions', { method: 'POST', body: { type: 'plastic', label: 'water bottle', confidence: 0.8 } })).status, 201);
  assert.equal((await req('/api/recognitions', { method: 'POST', body: { type: 'glass', label: 'water bottle', confidence: 0.6, corrected: true } })).status, 201);

  const token = await login();
  const { data } = await req('/api/admin/stats', { token });
  assert.equal(data.ai.total, 2);
  assert.equal(data.ai.corrected, 1);
  assert.equal(data.ai.accuracy, 50);
  assert.equal(data.ai.avgConfidence, 70);
  assert.equal(data.ai.byType.find((t) => t.code === 'plastic').n, 1);
});

test('ЖИ кітапханалары мен моделі сервер арқылы беріледі', async () => {
  for (const path of ['/vendor/tfjs/tf.es2017.min.js', '/vendor/mobilenet/mobilenet.min.js', '/js/recognize.js',
    '/vendor/three/three.module.js', '/vendor/three/three.core.js', '/box3d.html', '/js/box3d.js']) {
    const res = await fetch(base + path);
    assert.equal(res.status, 200, path);
  }
});

test('QR-код SVG түрінде беріледі', async () => {
  const res = await fetch(`${base}/api/points/1/qr.svg`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /image\/svg\+xml/);
  assert.match(await res.text(), /^<svg/);
  assert.equal((await fetch(`${base}/api/points/11/qr.svg`)).status, 404); // бекітілмеген
});

test('«Контейнер толы» → әкімші босатады', async () => {
  assert.equal((await req('/api/points/7')).data.fill.full, false);
  const r1 = await req('/api/points/7/full', { method: 'POST', body: { source: 'qr' } });
  assert.equal(r1.status, 201);
  await req('/api/points/7/full', { method: 'POST', body: {} });
  const p = (await req('/api/points/7')).data;
  assert.equal(p.fill.full, true);
  assert.equal(p.fill.reports, 2);
  assert.equal((await req('/api/points/11/full', { method: 'POST' })).status, 404);

  const token = await login();
  let full = (await req('/api/admin/full', { token })).data;
  assert.deepEqual(full.map((x) => x.id), [7]);
  const stats = (await req('/api/admin/stats', { token })).data;
  assert.equal(stats.fill.fullNow, 1);
  assert.equal(stats.fill.qrReports, 1);

  assert.equal((await req('/api/admin/points/7/emptied', { method: 'POST', token })).status, 200);
  assert.equal((await req('/api/points/7')).data.fill.full, false);
  full = (await req('/api/admin/full', { token })).data;
  assert.equal(full.length, 0);
});

test('пунктті өңдеу және жою', async () => {
  const token = await login();
  const edited = await req('/api/admin/points/2', { method: 'PUT', token, body: { ...validPoint, name: 'Жаңа атау', types: ['battery', 'paper'] } });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.name, 'Жаңа атау');
  assert.deepEqual(edited.data.types, ['battery', 'paper']);
  assert.equal((await req('/api/admin/points/2', { method: 'DELETE', token })).status, 204);
  assert.equal((await req('/api/points/2')).status, 404);
});
