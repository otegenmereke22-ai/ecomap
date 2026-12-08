// Әкімші авторизациясы: scrypt хэші + кездейсоқ сессия токені (Bearer).
const crypto = require('node:crypto');

const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 сағат

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, hash, salt) {
  const candidate = Buffer.from(hashPassword(password, salt).hash, 'hex');
  const stored = Buffer.from(hash, 'hex');
  return candidate.length === stored.length && crypto.timingSafeEqual(candidate, stored);
}

function createSession(db, adminId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
  db.prepare('INSERT INTO sessions (token, admin_id, expires_at) VALUES (?, ?, ?)')
    .run(token, adminId, Date.now() + SESSION_TTL_MS);
  return token;
}

// Express middleware: тек әкімшіге рұқсат
function requireAdmin(db) {
  return (req, res, next) => {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'Авторизация қажет' });
    const row = db.prepare(`SELECT a.id, a.username FROM sessions s JOIN admins a ON a.id = s.admin_id
                            WHERE s.token = ? AND s.expires_at > ?`).get(token, Date.now());
    if (!row) return res.status(401).json({ error: 'Сессия жарамсыз немесе мерзімі өтті' });
    req.admin = row;
    req.token = token;
    next();
  };
}

module.exports = { hashPassword, verifyPassword, createSession, requireAdmin };
