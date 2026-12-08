// Қорапқа жапсыратын QR-жапсырма (A5/A6 форматта басып шығаруға арналған)
(async () => {
  const root = document.getElementById('sticker-root');
  const id = Number(new URLSearchParams(location.search).get('id'));
  document.getElementById('btn-print').addEventListener('click', () => window.print());

  try {
    const [types, point] = await Promise.all([api('/api/types'), api(`/api/points/${id}`)]);
    const typeByCode = Object.fromEntries(types.map((t) => [t.code, t]));
    root.replaceChildren(h('article', { class: 'sticker' },
      h('div', { class: 'sticker-stripes' }, point.types.map((c) => h('span', { style: { background: typeByCode[c].color } }))),
      h('header', { class: 'sticker-head' },
        h('span', { class: 'sticker-logo' }, '♻️'),
        h('div', {}, h('strong', {}, 'EcoMap'), h('small', {}, 'Қалдықты дұрыс өткіз')),
        h('span', { class: 'sticker-id' }, `№ ${point.id}`)),
      h('img', { class: 'sticker-qr', src: `/api/points/${point.id}/qr.svg`, alt: `${point.name} пунктінің QR-коды` }),
      h('p', { class: 'sticker-cta' }, 'Контейнер толы ма?'),
      h('p', { class: 'sticker-sub' }, 'Телефонмен сканерлеп, бір батырмамен хабарлаңыз'),
      h('div', { class: 'sticker-types' }, point.types.map((c) => h('span', { class: 'sticker-type', style: { background: typeByCode[c].color } }, `${typeByCode[c].icon} ${typeByCode[c].name}`))),
      h('footer', { class: 'sticker-foot' }, `${point.name} · ${point.address}`)));
  } catch (err) {
    root.replaceChildren(h('p', { class: 'muted' }, `Жапсырма жасалмады: ${err.message}`));
  }
})();
