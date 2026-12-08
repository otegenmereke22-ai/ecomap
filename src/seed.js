// Демо деректер. Барлық пункттер хакатон үшін ойдан құрастырылған —
// нақты ұйымдардың мекенжайы немесе телефоны емес.
const path = require('node:path');
const fs = require('node:fs');
const { openDb, transaction } = require('./db');
const { hashPassword } = require('./auth');

const WASTE_TYPES = [
  { code: 'plastic', name: 'Пластик', color: '#2563eb', icon: '🧴' },
  { code: 'paper', name: 'Қағаз', color: '#ca8a04', icon: '📦' },
  { code: 'battery', name: 'Батарея', color: '#dc2626', icon: '🔋' },
  { code: 'electronics', name: 'Электрондық қалдық', color: '#7c3aed', icon: '💻' },
  { code: 'glass', name: 'Шыны', color: '#059669', icon: '🍾' },
];

const DEMO_SOURCE = 'Демо деректер (хакатон үшін құрастырылған)';

const DEMO_POINTS = [
  { name: 'EcoPunkt №1', address: 'Ақтау қ., 1 шағын аудан, 12 үй жанында', lat: 43.6385, lng: 51.1702, hours: 'Дс–Жм 09:00–18:00', phone: '+7 700 000 00 01', types: ['plastic', 'paper', 'glass'], status: 'approved', description: 'Үш бөлікті сұрыптау контейнері.' },
  { name: 'Батарея жинау қорабы — мектеп', address: 'Ақтау қ., 3 шағын аудан, мектеп ауласы', lat: 43.6462, lng: 51.1618, hours: 'Дс–Сн 08:00–17:00', phone: '', types: ['battery'], status: 'approved', description: 'Кіре берісте қызыл қорап.' },
  { name: 'Қағаз қабылдау орны', address: 'Ақтау қ., 5 шағын аудан, 7 үй', lat: 43.6531, lng: 51.1655, hours: 'Күн сайын 10:00–19:00', phone: '+7 700 000 00 03', types: ['paper'], status: 'approved', description: 'Картон мен газет салмақпен қабылданады.' },
  { name: 'Сауда орталығы — эко-бұрыш', address: 'Ақтау қ., 7 шағын аудан, сауда орталығы, 1 қабат', lat: 43.6577, lng: 51.1749, hours: 'Күн сайын 10:00–22:00', phone: '+7 700 000 00 04', types: ['battery', 'electronics', 'plastic'], status: 'approved', description: 'Ұсақ электроника мен батареялар.' },
  { name: 'Шыны контейнері', address: 'Ақтау қ., 9 шағын аудан, 20 үй', lat: 43.6619, lng: 51.1592, hours: 'Тәулік бойы', phone: '', types: ['glass'], status: 'approved', description: 'Тек шыны бөтелке мен банка.' },
  { name: 'Техника қабылдау пункті', address: 'Ақтау қ., 11 шағын аудан, 35 ғимарат', lat: 43.6668, lng: 51.1687, hours: 'Дс–Жм 09:00–18:00', phone: '+7 700 000 00 06', types: ['electronics', 'battery'], status: 'approved', description: 'Ескі телефон, компьютер, тұрмыстық техника.' },
  { name: 'Колледж эко-станциясы', address: 'Ақтау қ., 14 шағын аудан, колледж ауласы', lat: 43.6724, lng: 51.1773, hours: 'Дс–Жм 08:30–17:30', phone: '+7 700 000 00 07', types: ['plastic', 'paper', 'battery'], status: 'approved', description: 'Студенттер еріктілері жүргізеді.' },
  { name: 'Пластик пресс-аппараты', address: 'Ақтау қ., 15 шағын аудан, супермаркет жанында', lat: 43.6781, lng: 51.1651, hours: 'Күн сайын 08:00–23:00', phone: '', types: ['plastic'], status: 'approved', description: 'ПЭТ бөтелкелерді қабылдайтын автомат.' },
  { name: 'Аралас қабылдау пункті', address: 'Ақтау қ., 27 шағын аудан, 3 үй', lat: 43.6862, lng: 51.1803, hours: 'Дс–Сн 09:00–19:00', phone: '+7 700 000 00 09', types: ['plastic', 'paper', 'glass', 'electronics'], status: 'approved', description: 'Барлық түрді бөлек қабылдайды.' },
  { name: 'Университет батарея қорабы', address: 'Ақтау қ., 32 шағын аудан, университет, 1 қабат', lat: 43.6905, lng: 51.1912, hours: 'Дс–Жм 08:00–20:00', phone: '', types: ['battery'], status: 'approved', description: 'Атриум залының жанында.' },
  { name: 'Жаңа контейнер (ұсыныс)', address: 'Ақтау қ., 12 шағын аудан, 45 үй', lat: 43.6655, lng: 51.1842, hours: 'Тәулік бойы', phone: '', types: ['plastic', 'glass'], status: 'pending', description: 'Тұрғын ұсынған, тексеруді күтуде.', suggested_by: 'Тұрғын' },
  { name: 'Гараждағы қабылдау (қабылданбаған)', address: 'Ақтау қ., өнеркәсіп аймағы', lat: 43.6602, lng: 51.2051, hours: '', phone: '', types: ['electronics'], status: 'rejected', description: 'Дерегі расталмады.', suggested_by: 'Аноним' },
];

function seed(db, { adminUser = 'admin', adminPassword = process.env.ADMIN_PASSWORD || 'ecomap2026' } = {}) {
  transaction(db, () => {
    const insType = db.prepare('INSERT OR IGNORE INTO waste_types (code, name, color, icon) VALUES (?, ?, ?, ?)');
    for (const t of WASTE_TYPES) insType.run(t.code, t.name, t.color, t.icon);

    const count = db.prepare('SELECT COUNT(*) AS n FROM points').get().n;
    if (count === 0) {
      const insPoint = db.prepare(`INSERT INTO points
        (name, address, lat, lng, hours, phone, description, source, status, suggested_by, reviewed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'pending' THEN NULL ELSE datetime('now') END)`);
      const insPT = db.prepare('INSERT INTO point_types (point_id, type_code) VALUES (?, ?)');
      for (const p of DEMO_POINTS) {
        const { lastInsertRowid } = insPoint.run(p.name, p.address, p.lat, p.lng, p.hours, p.phone,
          p.description, DEMO_SOURCE, p.status, p.suggested_by || '', p.status);
        for (const code of p.types) insPT.run(lastInsertRowid, code);
      }
      const insC = db.prepare('INSERT INTO complaints (point_id, reason, message, status) VALUES (?, ?, ?, ?)');
      insC.run(5, 'closed', 'Контейнер екі аптадан бері жоқ.', 'open');
      insC.run(3, 'wrong_data', 'Жұмыс уақыты өзгерген: 11:00-ден басталады.', 'resolved');
    }

    const hasAdmin = db.prepare('SELECT 1 FROM admins WHERE username = ?').get(adminUser);
    if (!hasAdmin) {
      const { hash, salt } = hashPassword(adminPassword);
      db.prepare('INSERT INTO admins (username, password_hash, salt) VALUES (?, ?, ?)').run(adminUser, hash, salt);
    }
  });
}

module.exports = { seed, WASTE_TYPES };

// `npm run seed` — дерекқорды нөлден қайта құру
if (require.main === module) {
  const file = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'ecomap.db');
  if (process.argv.includes('--reset')) {
    for (const f of [file, file + '-wal', file + '-shm']) fs.rmSync(f, { force: true });
  }
  const db = openDb(file);
  seed(db);
  console.log('Демо деректер жүктелді:', file);
}
