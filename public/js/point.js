// Қораптағы QR-кодты сканерлегенде ашылатын бет: пункт туралы ақпарат және «Контейнер толы» батырмасы
(async () => {
  const root = document.getElementById('point-page');
  const params = new URLSearchParams(location.search);
  const id = Number(params.get('id'));
  const fromQr = params.get('src') === 'qr';
  const SENT_KEY = `ecomap_full_${id}`;

  let types = [];
  let point;
  try {
    [types, point] = await Promise.all([api('/api/types'), api(`/api/points/${id}`)]);
  } catch (err) {
    root.replaceChildren(h('div', { class: 'point-card-big' },
      h('h1', {}, 'Пункт табылмады'),
      h('p', { class: 'muted' }, err.message),
      h('a', { class: 'btn btn-primary btn-block btn-lg', href: '/' }, '🗺 Картаға өту')));
    return;
  }
  const typeByCode = Object.fromEntries(types.map((t) => [t.code, t]));
  document.title = `EcoMap — ${point.name}`;

  function fillBlock() {
    // Бір құрылғыдан қайта-қайта басуды болдырмау (1 сағат)
    const sentAt = Number(localStorage.getItem(SENT_KEY) || 0);
    const alreadySent = Date.now() - sentAt < 60 * 60 * 1000;

    const status = point.fill.full
      ? h('div', { class: 'fill-status full' }, h('span', { class: 'fill-dot' }), h('div', {},
        h('strong', {}, 'Контейнер толы'),
        h('p', {}, `${point.fill.reports} хабарлама · ${formatDate(point.fill.since)} бастап. Әкімші хабардар.`)))
      : h('div', { class: 'fill-status ok' }, h('span', { class: 'fill-dot' }), h('div', {},
        h('strong', {}, 'Контейнер қабылдауға дайын'),
        h('p', {}, 'Толы туралы хабарлама жоқ')));

    const button = alreadySent
      ? h('p', { class: 'thanks' }, '✅ Хабарламаңыз қабылданды. Рақмет!')
      : h('button', {
        class: 'btn btn-danger-solid btn-block btn-xl', type: 'button',
        onclick: async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            const res = await api(`/api/points/${id}/full`, { method: 'POST', body: { source: fromQr ? 'qr' : 'web' } });
            point = res.point;
            localStorage.setItem(SENT_KEY, String(Date.now()));
            toast(res.message, 'success');
            render();
          } catch (err) {
            toast(err.message, 'error');
            btn.disabled = false;
          }
        },
      }, '🗑️ Контейнер толы — хабарлау');

    return [status, button];
  }

  function render() {
    root.replaceChildren(h('div', { class: 'point-card-big' },
      fromQr ? h('p', { class: 'qr-badge' }, '📷 QR арқылы ашылды') : null,
      h('h1', {}, point.name),
      h('p', { class: 'muted' }, point.address),
      h('div', { class: 'badges big' }, point.types.map((c) => typeBadge(typeByCode[c]))),
      h('dl', { class: 'details' },
        h('dt', {}, 'Жұмыс уақыты'), h('dd', {}, point.hours || '—'),
        h('dt', {}, 'Байланыс'), h('dd', {}, point.phone ? h('a', { href: `tel:${point.phone.replace(/[^\d+]/g, '')}` }, point.phone) : '—'),
        point.description ? [h('dt', {}, 'Сипаттама'), h('dd', {}, point.description)] : null),
      fillBlock(),
      h('div', { class: 'point-links' },
        h('a', { class: 'btn btn-ghost', href: `/?point=${point.id}` }, '🗺 Картадан көру'),
        h('a', { class: 'btn btn-ghost', href: `/?point=${point.id}&complain=1` }, '⚠️ Басқа мәселе')),
      h('p', { class: 'muted small' }, `Дереккөз: ${point.source || '—'}`)));
  }

  render();
})();
