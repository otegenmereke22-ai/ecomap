const path = require('node:path');
const express = require('express');
const { transaction } = require('./db');
const { verifyPassword, createSession, requireAdmin } = require('./auth');
const { validatePoint, validateComplaint, validateRecognition, hasErrors } = require('./validate');
const { distanceKm } = require('./geo');
const { rateLimit } = require('./rateLimit');

const QRCode = require('qrcode');

const POINT_STATUSES = ['pending', 'approved', 'rejected', 'hidden'];

// QR ішіндегі сілтеменің негізі. Телефоннан ашылуы үшін PUBLIC_URL-ге
// компьютердің желідегі мекенжайын беріңіз, мысалы: http://192.168.1.10:3000
function publicBase(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const host = req.get('host') || 'localhost:3000';
  return /^[\w.-]+(:\d+)?$/.test(host) ? `${req.protocol}://${host}` : 'http://localhost:3000';
}

function createApp(db, { rateLimits = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Хостингте (Render т.б.) сервер прокси артында тұрады: нақты IP мен https-ті
  // X-Forwarded-* тақырыптарынан алу үшін TRUST_PROXY=1 орнатылады.
  if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY) || 1);
  app.use(express.json({ limit: '20kb' }));

  // Қауіпсіздік тақырыптары (CSP: скрипттер тек өз серверімізден)
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
        "connect-src 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    });
    next();
  });

  const limit = (opts) => (rateLimits ? rateLimit(opts) : (req, res, next) => next());

  // ---------- Көмекші функциялар ----------
  const typeCodes = () => db.prepare('SELECT code FROM waste_types').all().map((r) => r.code);

  // Соңғы «босатылды» оқиғасынан кейінгі «толы» хабарламалары
  const FULL_AFTER_EMPTIED = `f.point_id = p.id AND f.kind = 'full' AND f.id > COALESCE(
      (SELECT MAX(e.id) FROM fill_events e WHERE e.point_id = p.id AND e.kind = 'emptied'), 0)`;

  const POINT_SELECT = `
    SELECT p.*, GROUP_CONCAT(pt.type_code) AS type_list,
           (SELECT COUNT(*) FROM complaints c WHERE c.point_id = p.id AND c.status = 'open') AS open_complaints,
           (SELECT COUNT(*) FROM fill_events f WHERE ${FULL_AFTER_EMPTIED}) AS full_reports,
           (SELECT MIN(f.created_at) FROM fill_events f WHERE ${FULL_AFTER_EMPTIED}) AS full_since
    FROM points p LEFT JOIN point_types pt ON pt.point_id = p.id`;

  function toPoint(row, { admin = false } = {}) {
    const point = {
      id: row.id,
      name: row.name,
      address: row.address,
      lat: row.lat,
      lng: row.lng,
      hours: row.hours,
      phone: row.phone,
      description: row.description,
      source: row.source,
      types: row.type_list ? row.type_list.split(',').sort() : [],
      status: row.status,
      fill: { full: row.full_reports > 0, reports: row.full_reports, since: row.full_since },
    };
    if (admin) {
      Object.assign(point, {
        suggested_by: row.suggested_by,
        created_at: row.created_at,
        reviewed_at: row.reviewed_at,
        open_complaints: row.open_complaints,
      });
    }
    return point;
  }

  function findPoint(id) {
    return db.prepare(`${POINT_SELECT} WHERE p.id = ? GROUP BY p.id`).get(id);
  }

  function parseId(raw) {
    const id = Number(raw);
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  function parseCoords(query) {
    if (query.lat === undefined || query.lng === undefined) return null;
    const lat = Number(query.lat);
    const lng = Number(query.lng);
    return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
  }

  // Бекітілген пункттерді сүзгімен алу
  function listApproved(query) {
    const types = String(query.type || '').split(',').map((s) => s.trim()).filter(Boolean);
    const q = String(query.q || '').trim().toLocaleLowerCase('kk');
    const here = parseCoords(query);

    let points = db.prepare(`${POINT_SELECT} WHERE p.status = 'approved' GROUP BY p.id ORDER BY p.name`).all().map((r) => toPoint(r));
    if (types.length) points = points.filter((p) => p.types.some((t) => types.includes(t)));
    if (q) points = points.filter((p) => `${p.name} ${p.address}`.toLocaleLowerCase('kk').includes(q));
    if (here) {
      for (const p of points) p.distance_km = Math.round(distanceKm(here.lat, here.lng, p.lat, p.lng) * 100) / 100;
      points.sort((a, b) => a.distance_km - b.distance_km);
    }
    return points;
  }

  function insertTypes(pointId, types) {
    const ins = db.prepare('INSERT INTO point_types (point_id, type_code) VALUES (?, ?)');
    for (const t of types) ins.run(pointId, t);
  }

  // ---------- Ашық API ----------
  const api = express.Router();

  api.get('/types', (req, res) => {
    res.json(db.prepare('SELECT code, name, color, icon FROM waste_types ORDER BY rowid').all());
  });

  api.get('/points', (req, res) => {
    res.json(listApproved(req.query));
  });

  // Ең жақын пункт (қалдық түрі бойынша сүзуге болады)
  api.get('/points/nearest', (req, res) => {
    if (!parseCoords(req.query)) return res.status(400).json({ error: 'lat және lng параметрлері қажет' });
    const [nearest] = listApproved(req.query);
    if (!nearest) return res.status(404).json({ error: 'Сәйкес пункт табылмады' });
    res.json(nearest);
  });

  api.get('/points/:id', (req, res) => {
    const id = parseId(req.params.id);
    const row = id && findPoint(id);
    if (!row || row.status !== 'approved') return res.status(404).json({ error: 'Пункт табылмады' });
    res.json(toPoint(row));
  });

  // Жаңа пункт ұсыну — әкімші бекіткенге дейін жарияланбайды
  api.post('/points', limit({ windowMs: 60 * 60 * 1000, max: 10 }), (req, res) => {
    const { value, errors } = validatePoint(req.body || {}, typeCodes());
    if (hasErrors(errors)) return res.status(400).json({ error: 'Деректер қате', fields: errors });
    const id = transaction(db, () => {
      const { lastInsertRowid } = db.prepare(`INSERT INTO points
        (name, address, lat, lng, hours, phone, description, source, status, suggested_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`).run(
        value.name, value.address, value.lat, value.lng, value.hours, value.phone, value.description,
        value.source || 'Тұрғын ұсынысы', value.suggested_by);
      insertTypes(lastInsertRowid, value.types);
      return Number(lastInsertRowid);
    });
    res.status(201).json({ id, status: 'pending', message: 'Рақмет! Ұсыныс әкімші тексергеннен кейін картада пайда болады.' });
  });

  // Қате дерек немесе жұмыс істемейтін пункт туралы шағым
  api.post('/points/:id/complaints', limit({ windowMs: 60 * 60 * 1000, max: 20 }), (req, res) => {
    const id = parseId(req.params.id);
    const row = id && findPoint(id);
    if (!row || row.status !== 'approved') return res.status(404).json({ error: 'Пункт табылмады' });
    const { value, errors } = validateComplaint(req.body || {});
    if (hasErrors(errors)) return res.status(400).json({ error: 'Деректер қате', fields: errors });
    const { lastInsertRowid } = db.prepare('INSERT INTO complaints (point_id, reason, message) VALUES (?, ?, ?)')
      .run(id, value.reason, value.message);
    res.status(201).json({ id: Number(lastInsertRowid), message: 'Шағым қабылданды. Рақмет!' });
  });

  // «Контейнер толы» хабарламасы (қораптағы QR арқылы немесе сайттан)
  api.post('/points/:id/full', limit({ windowMs: 60 * 60 * 1000, max: 20 }), (req, res) => {
    const id = parseId(req.params.id);
    const row = id && findPoint(id);
    if (!row || row.status !== 'approved') return res.status(404).json({ error: 'Пункт табылмады' });
    const source = req.body?.source === 'qr' ? 'qr' : 'web';
    db.prepare("INSERT INTO fill_events (point_id, kind, source) VALUES (?, 'full', ?)").run(id, source);
    res.status(201).json({ point: toPoint(findPoint(id)), message: 'Рақмет! Әкімші контейнерді босатуға хабардар болды.' });
  });

  // Пункттің QR-коды (SVG). Сканерлегенде пункттің беті ашылады.
  api.get('/points/:id/qr.svg', async (req, res) => {
    const id = parseId(req.params.id);
    const row = id && findPoint(id);
    if (!row || row.status !== 'approved') return res.status(404).json({ error: 'Пункт табылмады' });
    const svg = await QRCode.toString(`${publicBase(req)}/point.html?id=${id}&src=qr`, {
      type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0f2a1e', light: '#ffffff' },
    });
    res.type('image/svg+xml').set('Cache-Control', 'no-cache').send(svg);
  });

  // ЖИ тану нәтижесін тіркеу (сурет жіберілмейді, тек нәтиже). Модель дәлдігін бағалау үшін қажет.
  api.post('/recognitions', limit({ windowMs: 60 * 60 * 1000, max: 120 }), (req, res) => {
    const { value, errors } = validateRecognition(req.body || {}, typeCodes());
    if (hasErrors(errors)) return res.status(400).json({ error: 'Деректер қате', fields: errors });
    const { lastInsertRowid } = db.prepare('INSERT INTO recognitions (type_code, label, confidence, corrected) VALUES (?, ?, ?, ?)')
      .run(value.type, value.label, value.confidence, value.corrected ? 1 : 0);
    res.status(201).json({ id: Number(lastInsertRowid) });
  });

  // ---------- Әкімші API ----------
  const admin = express.Router();

  admin.post('/login', limit({ windowMs: 15 * 60 * 1000, max: 10, message: 'Тым көп әрекет. 15 минуттан кейін қайталаңыз.' }), (req, res) => {
    const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const row = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
    if (!row || !verifyPassword(password, row.password_hash, row.salt)) {
      return res.status(401).json({ error: 'Логин немесе құпиясөз қате' });
    }
    res.json({ token: createSession(db, row.id), username: row.username });
  });

  admin.use(requireAdmin(db));

  admin.post('/logout', (req, res) => {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token);
    res.json({ ok: true });
  });

  admin.get('/points', (req, res) => {
    const status = String(req.query.status || '');
    const rows = POINT_STATUSES.includes(status)
      ? db.prepare(`${POINT_SELECT} WHERE p.status = ? GROUP BY p.id ORDER BY p.created_at DESC, p.id DESC`).all(status)
      : db.prepare(`${POINT_SELECT} GROUP BY p.id ORDER BY p.created_at DESC, p.id DESC`).all();
    res.json(rows.map((r) => toPoint(r, { admin: true })));
  });

  admin.patch('/points/:id/status', (req, res) => {
    const id = parseId(req.params.id);
    const status = req.body?.status;
    if (!POINT_STATUSES.includes(status)) return res.status(400).json({ error: 'Мәртебе қате' });
    const info = db.prepare(`UPDATE points SET status = ?, reviewed_at = datetime('now') WHERE id = ?`).run(status, id);
    if (info.changes === 0) return res.status(404).json({ error: 'Пункт табылмады' });
    res.json(toPoint(findPoint(id), { admin: true }));
  });

  admin.put('/points/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (!id || !findPoint(id)) return res.status(404).json({ error: 'Пункт табылмады' });
    const { value, errors } = validatePoint(req.body || {}, typeCodes());
    if (hasErrors(errors)) return res.status(400).json({ error: 'Деректер қате', fields: errors });
    transaction(db, () => {
      db.prepare(`UPDATE points SET name = ?, address = ?, lat = ?, lng = ?, hours = ?, phone = ?,
                  description = ?, source = ? WHERE id = ?`).run(
        value.name, value.address, value.lat, value.lng, value.hours, value.phone, value.description,
        value.source, id);
      db.prepare('DELETE FROM point_types WHERE point_id = ?').run(id);
      insertTypes(id, value.types);
    });
    res.json(toPoint(findPoint(id), { admin: true }));
  });

  admin.delete('/points/:id', (req, res) => {
    const info = db.prepare('DELETE FROM points WHERE id = ?').run(parseId(req.params.id));
    if (info.changes === 0) return res.status(404).json({ error: 'Пункт табылмады' });
    res.status(204).end();
  });

  // Толы контейнерлер: ең ұзақ күткені бірінші
  admin.get('/full', (req, res) => {
    const rows = db.prepare(`${POINT_SELECT} WHERE p.status = 'approved' GROUP BY p.id HAVING full_reports > 0 ORDER BY full_since`).all();
    res.json(rows.map((r) => toPoint(r, { admin: true })));
  });

  admin.post('/points/:id/emptied', (req, res) => {
    const id = parseId(req.params.id);
    if (!id || !findPoint(id)) return res.status(404).json({ error: 'Пункт табылмады' });
    db.prepare("INSERT INTO fill_events (point_id, kind, source) VALUES (?, 'emptied', 'admin')").run(id);
    res.json(toPoint(findPoint(id), { admin: true }));
  });

  admin.get('/complaints', (req, res) => {
    const status = ['open', 'resolved'].includes(req.query.status) ? req.query.status : null;
    const sql = `SELECT c.*, p.name AS point_name, p.status AS point_status
                 FROM complaints c JOIN points p ON p.id = c.point_id
                 ${status ? 'WHERE c.status = ?' : ''} ORDER BY c.created_at DESC, c.id DESC`;
    res.json(status ? db.prepare(sql).all(status) : db.prepare(sql).all());
  });

  admin.patch('/complaints/:id', (req, res) => {
    const status = req.body?.status;
    if (!['open', 'resolved'].includes(status)) return res.status(400).json({ error: 'Мәртебе қате' });
    const info = db.prepare('UPDATE complaints SET status = ? WHERE id = ?').run(status, parseId(req.params.id));
    if (info.changes === 0) return res.status(404).json({ error: 'Шағым табылмады' });
    res.json({ ok: true });
  });

  admin.get('/stats', (req, res) => {
    const byStatus = Object.fromEntries(POINT_STATUSES.map((s) => [s, 0]));
    for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM points GROUP BY status').all()) byStatus[r.status] = r.n;

    const byType = db.prepare(`SELECT t.code, t.name, t.color, t.icon, COUNT(p.id) AS n
      FROM waste_types t
      LEFT JOIN point_types pt ON pt.type_code = t.code
      LEFT JOIN points p ON p.id = pt.point_id AND p.status = 'approved'
      GROUP BY t.code ORDER BY n DESC, t.rowid`).all();

    const complaints = { open: 0, resolved: 0 };
    for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM complaints GROUP BY status').all()) complaints[r.status] = r.n;

    const complaintsByReason = db.prepare('SELECT reason, COUNT(*) AS n FROM complaints GROUP BY reason').all();

    const topComplained = db.prepare(`SELECT p.id, p.name, COUNT(c.id) AS n FROM complaints c
      JOIN points p ON p.id = c.point_id WHERE c.status = 'open'
      GROUP BY p.id ORDER BY n DESC LIMIT 5`).all();

    const suggestionsLast7Days = db.prepare(`SELECT COUNT(*) AS n FROM points
      WHERE suggested_by != '' AND created_at >= datetime('now', '-7 days')`).get().n;

    // ЖИ статистикасы: қанша рет қолданылды, қай түр жиі, модель қаншалықты дұрыс тапты
    const rec = db.prepare(`SELECT COUNT(*) AS total, COALESCE(SUM(corrected), 0) AS corrected,
      COALESCE(AVG(confidence), 0) AS avg_conf FROM recognitions`).get();
    const recByType = db.prepare(`SELECT t.code, t.name, t.color, t.icon, COUNT(r.id) AS n
      FROM waste_types t LEFT JOIN recognitions r ON r.type_code = t.code
      GROUP BY t.code ORDER BY n DESC, t.rowid`).all();
    const ai = {
      total: rec.total,
      corrected: rec.corrected,
      accuracy: rec.total ? Math.round(((rec.total - rec.corrected) / rec.total) * 100) : null,
      avgConfidence: Math.round(rec.avg_conf * 100),
      byType: recByType,
    };

    const fullNow = db.prepare(`SELECT COUNT(*) AS n FROM points p WHERE p.status = 'approved'
      AND EXISTS (SELECT 1 FROM fill_events f WHERE ${FULL_AFTER_EMPTIED})`).get().n;
    const qrScansReports = db.prepare("SELECT COUNT(*) AS n FROM fill_events WHERE kind = 'full' AND source = 'qr'").get().n;

    res.json({ byStatus, byType, complaints, complaintsByReason, topComplained, suggestionsLast7Days, ai, fill: { fullNow, qrReports: qrScansReports } });
  });

  app.use('/api', api);
  app.use('/api/admin', admin);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Мұндай API жоқ' }));

  // ---------- Статикалық файлдар ----------
  const vendor = (pkg) => express.static(path.join(__dirname, '..', 'node_modules', ...pkg.split('/'), 'dist'));
  app.use('/vendor/leaflet', vendor('leaflet'));
  app.use('/vendor/tfjs', vendor('@tensorflow/tfjs'));
  app.use('/vendor/mobilenet', vendor('@tensorflow-models/mobilenet'));
  app.use('/vendor/three', express.static(path.join(__dirname, '..', 'node_modules', 'three', 'build')));
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Қате JSON және күтпеген қателер
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON пішімі қате' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Сұраныс тым үлкен' });
    console.error(err);
    res.status(500).json({ error: 'Сервер қатесі' });
  });

  return app;
}

module.exports = { createApp };
