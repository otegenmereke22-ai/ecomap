// Фотодан қалдық түрін тану: MobileNet v2 нейрожелісі тікелей браузерде жұмыс істейді.
// Сурет серверге жіберілмейді. Модель ImageNet-тің 1000 класын таниды,
// ал біз сол кластарды қалдықтың 5 түріне сәйкестендіреміз.
const Recognizer = (() => {
  // ImageNet класы → қалдық түрі (класс атауының кез келген бөлігі сәйкес келсе болды)
  const CLASS_MAP = {
    plastic: [
      'water bottle', 'pop bottle', 'soda bottle', 'plastic bag', 'pill bottle', 'water jug', 'lotion',
      'sunscreen', 'sunblock', 'soap dispenser', 'packet', 'bucket', 'pail', 'shower cap', 'measuring cup',
    ],
    paper: [
      'carton', 'envelope', 'paper towel', 'toilet tissue', 'toilet paper', 'book jacket', 'dust cover',
      'comic book', 'crossword puzzle', 'menu', 'binder', 'ring-binder', 'paper', 'tissue',
    ],
    electronics: [
      'laptop', 'notebook computer', 'cellular telephone', 'cellular phone', 'cellphone', 'mobile phone',
      'ipod', 'computer keyboard', 'keypad', 'mouse', 'computer mouse', 'remote control', 'monitor', 'screen',
      'television', 'desktop computer', 'hand-held computer', 'printer', 'modem', 'hard disc', 'hard disk',
      'joystick', 'loudspeaker', 'radio', 'tape player', 'cassette player', 'cd player', 'digital clock',
      'digital watch', 'hair drier', 'iron', 'toaster', 'microwave', 'electric fan', 'vacuum', 'space heater',
      'dial telephone', 'pay-phone', 'projector', 'switch', 'power drill', 'oscilloscope', 'dishwasher',
      'washer', 'refrigerator', 'polaroid camera', 'reflex camera', 'camera', 'headphone', 'earphone',
      'calculator', 'scale',
    ],
    glass: [
      'beer bottle', 'wine bottle', 'beer glass', 'red wine', 'goblet', 'perfume', 'essence', 'vase',
      'beaker', 'water glass', 'wine glass', 'cocktail shaker', 'mason jar', 'jar',
    ],
    battery: [
      // ImageNet-те «батарея» класы жоқ. Сондықтан батареяны пайдаланушы қолмен таңдайды.
    ],
  };

  const MIN_SCORE = 0.12; // осыдан төмен болса, нәтиже «сенімсіз» деп есептеледі

  function typeForClass(className) {
    const parts = className.toLowerCase().split(',').map((s) => s.trim());
    for (const [type, words] of Object.entries(CLASS_MAP)) {
      if (parts.some((p) => words.includes(p))) return type;
    }
    return null;
  }

  let modelPromise = null;

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error(`Скрипт жүктелмеді: ${src}`));
      document.head.append(s);
    });
  }

  // Кітапханалар мен модель тек алғашқы қолданғанда жүктеледі (бетті ауырлатпау үшін)
  function load() {
    if (!modelPromise) {
      modelPromise = (async () => {
        // ES2017 нұсқасы: eval қолданбайды, сондықтан қатаң CSP-мен жұмыс істейді
        await loadScript('/vendor/tfjs/tf.es2017.min.js');
        await loadScript('/vendor/mobilenet/mobilenet.min.js');
        await tf.ready();
        return mobilenet.load({ version: 2, alpha: 1.0, modelUrl: '/models/mobilenet_v2/model.json', inputRange: [0, 1] });
      })().catch((err) => {
        modelPromise = null;
        throw err;
      });
    }
    return modelPromise;
  }

  // Нәтиже: { type, score, predictions: [{ className, probability, type }] }
  async function classify(imgEl) {
    const model = await load();
    const raw = await model.classify(imgEl, 10);
    const predictions = raw.map((p) => ({ ...p, type: typeForClass(p.className) }));
    const scores = {};
    for (const p of predictions) if (p.type) scores[p.type] = (scores[p.type] || 0) + p.probability;
    const [best] = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    if (!best || best[1] < MIN_SCORE) return { type: null, score: best ? best[1] : 0, predictions };
    return { type: best[0], score: Math.min(1, best[1]), predictions };
  }

  return { load, classify, typeForClass };
})();
