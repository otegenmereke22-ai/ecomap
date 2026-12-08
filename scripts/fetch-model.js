// MobileNet v2 моделін (TF Hub, Google) бір рет жүктеп, public/models ішіне сақтайды.
// Осыдан кейін фотодан тану интернетсіз де жұмыс істейді.
// Іске қосу: npm run fetch-model
const fs = require('node:fs');
const path = require('node:path');

const BASE = 'https://tfhub.dev/google/tfjs-model/imagenet/mobilenet_v2_100_224/classification/3/default/1';
const OUT = path.join(__dirname, '..', 'public', 'models', 'mobilenet_v2');

async function get(url) {
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const modelRes = await get(`${BASE}/model.json?tfjs-format=file`);
  const model = await modelRes.json();
  fs.writeFileSync(path.join(OUT, 'model.json'), JSON.stringify(model));
  const shards = model.weightsManifest.flatMap((g) => g.paths);
  for (const shard of shards) {
    if (!/^[\w.-]+$/.test(shard)) throw new Error(`Күдікті файл атауы: ${shard}`);
    // Әр файлдың өз қолтаңбалы сілтемесі болады, сондықтан TF Hub арқылы сұраймыз
    const buf = Buffer.from(await (await get(`${BASE}/${shard}?tfjs-format=file`)).arrayBuffer());
    fs.writeFileSync(path.join(OUT, shard), buf);
    console.log(`  ${shard}  ${(buf.length / 1024).toFixed(0)} КБ`);
  }
  console.log('Модель сақталды:', OUT);
})().catch((err) => {
  console.error('Модельді жүктеу сәтсіз аяқталды:', err.message);
  process.exit(1);
});
