const path = require('node:path');
const { openDb } = require('./db');
const { seed } = require('./seed');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'ecomap.db');

const db = openDb(DB_FILE);
seed(db); // бос дерекқорға демо деректерді жүктейді, бар деректерге тимейді

createApp(db).listen(PORT, () => {
  console.log(`EcoMap іске қосылды: http://localhost:${PORT}`);
  console.log(`Әкімші панелі:      http://localhost:${PORT}/admin.html`);
});
