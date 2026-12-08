// EcoMap басты беті: карта, тізім, сүзгі, ең жақын пункт, ұсыныс және шағым
(() => {
  const state = {
    types: [],
    typeByCode: {},
    points: [],
    selectedTypes: new Set(),
    query: '',
    userLocation: null,
    activeId: null,
    pickingLocation: false,
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    list: $('point-list'),
    meta: $('list-meta'),
    filters: $('filters'),
    search: $('search'),
    legend: $('legend'),
    nearestHint: $('nearest-hint'),
    dlgPoint: $('dlg-point'),
    details: $('point-details'),
    dlgSuggest: $('dlg-suggest'),
    formSuggest: $('form-suggest'),
    dlgComplaint: $('dlg-complaint'),
    formComplaint: $('form-complaint'),
  };

  // ---------- Карта ----------
  const map = L.map('map', { zoomControl: true }).setView(AKTAU_CENTER, 13);
  L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(map);
  const markersLayer = L.layerGroup().addTo(map);
  const markers = new Map();
  let userMarker = null;
  let routeLine = null;

  function markerIcon(point, active) {
    const primary = state.typeByCode[point.types[0]] || { color: '#16a34a', icon: '♻️' };
    const extra = point.types.length > 1 ? `<span class="pin-count">${point.types.length}</span>` : '';
    return L.divIcon({
      className: '',
      html: `<div class="pin${active ? ' pin-active' : ''}${point.fill?.full ? ' pin-full' : ''}" style="--c:${primary.color}"><span>${primary.icon}</span>${extra}</div>`,
      iconSize: [36, 36],
      iconAnchor: [18, 34],
      popupAnchor: [0, -30],
    });
  }

  function renderMarkers() {
    markersLayer.clearLayers();
    markers.clear();
    for (const p of state.points) {
      const m = L.marker([p.lat, p.lng], { icon: markerIcon(p, p.id === state.activeId), title: p.name, keyboard: true });
      m.on('click', () => selectPoint(p.id, { openDetails: true }));
      m.addTo(markersLayer);
      markers.set(p.id, m);
    }
  }

  // ---------- Деректерді жүктеу ----------
  async function loadPoints() {
    const params = new URLSearchParams();
    if (state.selectedTypes.size) params.set('type', [...state.selectedTypes].join(','));
    if (state.query) params.set('q', state.query);
    if (state.userLocation) {
      params.set('lat', state.userLocation.lat);
      params.set('lng', state.userLocation.lng);
    }
    try {
      state.points = await api(`/api/points?${params}`);
    } catch (err) {
      toast(err.message, 'error');
      state.points = [];
    }
    renderList();
    renderMarkers();
  }

  // ---------- Тізім ----------
  function renderList() {
    els.list.replaceChildren();
    const n = state.points.length;
    els.meta.textContent = n ? `${n} пункт табылды${state.userLocation ? ' · қашықтық бойынша сұрыпталған' : ''}` : '';
    if (!n) {
      els.list.append(h('li', { class: 'empty' }, 'Сәйкес пункт табылмады. Сүзгіні өзгертіп көріңіз.'));
      return;
    }
    for (const p of state.points) {
      const item = h('li', {
        class: `point-card${p.id === state.activeId ? ' active' : ''}`,
        tabindex: '0',
        dataset: { id: p.id },
        onclick: () => selectPoint(p.id, { openDetails: true }),
        onkeydown: (e) => { if (e.key === 'Enter') selectPoint(p.id, { openDetails: true }); },
      },
      h('div', { class: 'point-card-head' },
        h('h3', {}, p.name),
        p.distance_km !== undefined ? h('span', { class: 'distance' }, formatDistance(p.distance_km)) : null),
      h('p', { class: 'address' }, p.address),
      p.hours ? h('p', { class: 'hours' }, `🕒 ${p.hours}`) : null,
      h('div', { class: 'badges' }, p.types.map((c) => typeBadge(state.typeByCode[c]))),
      p.fill.full ? h('span', { class: 'full-tag' }, '🔴 Контейнер толы') : null);
      els.list.append(item);
    }
  }

  function selectPoint(id, { openDetails = false, pan = true } = {}) {
    const point = state.points.find((p) => p.id === id);
    if (!point) return;
    const previous = state.activeId;
    state.activeId = id;
    for (const pid of [previous, id]) {
      const p = state.points.find((x) => x.id === pid);
      if (p && markers.has(pid)) markers.get(pid).setIcon(markerIcon(p, pid === id));
    }
    els.list.querySelectorAll('.point-card').forEach((el) => el.classList.toggle('active', Number(el.dataset.id) === id));
    els.list.querySelector(`[data-id="${id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    if (pan) map.flyTo([point.lat, point.lng], Math.max(map.getZoom(), 15), { duration: 0.6 });
    if (openDetails) showDetails(point);
  }

  // ---------- Пункт туралы толық ақпарат ----------
  function showDetails(p) {
    const osmDirections = state.userLocation
      ? `https://www.openstreetmap.org/directions?route=${state.userLocation.lat},${state.userLocation.lng};${p.lat},${p.lng}`
      : `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=17/${p.lat}/${p.lng}`;
    els.details.replaceChildren(
      h('h2', {}, p.name),
      h('div', { class: 'badges' }, p.types.map((c) => typeBadge(state.typeByCode[c]))),
      h('dl', { class: 'details' },
        h('dt', {}, 'Мекенжай'), h('dd', {}, p.address),
        h('dt', {}, 'Жұмыс уақыты'), h('dd', {}, p.hours || '—'),
        h('dt', {}, 'Байланыс'), h('dd', {}, p.phone ? h('a', { href: `tel:${p.phone.replace(/[^\d+]/g, '')}` }, p.phone) : '—'),
        p.description ? [h('dt', {}, 'Сипаттама'), h('dd', {}, p.description)] : null,
        p.distance_km !== undefined ? [h('dt', {}, 'Қашықтық'), h('dd', {}, `${formatDistance(p.distance_km)} (түзу сызықпен)`)] : null,
        h('dt', {}, 'Дереккөз'), h('dd', { class: 'muted' }, p.source || '—')),
      p.fill.full
        ? h('div', { class: 'fill-status full' }, h('span', { class: 'fill-dot' }), h('div', {},
          h('strong', {}, 'Контейнер толы'), h('p', {}, `${p.fill.reports} хабарлама · басқа пунктті таңдаған дұрыс`)))
        : null,
      h('div', { class: 'dialog-actions' },
        h('a', { class: 'btn btn-primary', href: osmDirections, target: '_blank', rel: 'noopener' }, '🧭 Картадан ашу'),
        h('a', { class: 'btn btn-ghost', href: `/point.html?id=${p.id}` }, '🗑️ Толы ма?'),
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: () => openComplaint(p) }, '⚠️ Шағым')),
    );
    if (!els.dlgPoint.open) els.dlgPoint.showModal();
  }

  // ---------- Сүзгілер ----------
  function renderFilters() {
    els.filters.replaceChildren(...state.types.map((t) => h('button', {
      class: 'chip',
      type: 'button',
      'aria-pressed': String(state.selectedTypes.has(t.code)),
      style: { '--c': t.color },
      onclick: (e) => {
        if (state.selectedTypes.has(t.code)) state.selectedTypes.delete(t.code);
        else state.selectedTypes.add(t.code);
        e.currentTarget.setAttribute('aria-pressed', String(state.selectedTypes.has(t.code)));
        loadPoints();
      },
    }, `${t.icon} ${t.name}`)));

    els.legend.replaceChildren(h('strong', {}, 'Белгілер'),
      ...state.types.map((t) => h('div', { class: 'legend-row' }, h('span', { class: 'legend-dot', style: { '--c': t.color } }), `${t.icon} ${t.name}`)));
  }

  let searchTimer;
  els.search.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { state.query = els.search.value.trim(); loadPoints(); }, 250);
  });

  // ---------- Ең жақын пункт ----------
  function setUserLocation(lat, lng) {
    state.userLocation = { lat, lng };
    if (userMarker) userMarker.setLatLng([lat, lng]);
    else {
      userMarker = L.marker([lat, lng], {
        icon: L.divIcon({ className: '', html: '<div class="you-are-here"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }),
        title: 'Сіздің орныңыз',
        zIndexOffset: 1000,
      }).addTo(map).bindTooltip('Сіз осындасыз');
    }
  }

  async function findNearest() {
    const params = new URLSearchParams({ lat: state.userLocation.lat, lng: state.userLocation.lng });
    if (state.selectedTypes.size) params.set('type', [...state.selectedTypes].join(','));
    try {
      const nearest = await api(`/api/points/nearest?${params}`);
      await loadPoints();
      if (routeLine) routeLine.remove();
      routeLine = L.polyline([[state.userLocation.lat, state.userLocation.lng], [nearest.lat, nearest.lng]], {
        color: '#16a34a', weight: 3, dashArray: '6 8',
      }).addTo(map);
      map.fitBounds(routeLine.getBounds(), { padding: [60, 60], maxZoom: 16 });
      selectPoint(nearest.id, { pan: false });
      els.nearestHint.hidden = false;
      els.nearestHint.textContent = `Ең жақыны: «${nearest.name}» — ${formatDistance(nearest.distance_km)}`;
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function startPickMode() {
    state.pickingLocation = true;
    map.getContainer().classList.add('picking');
    els.nearestHint.hidden = false;
    els.nearestHint.textContent = 'Геолокация қолжетімсіз. Картадан өз орныңызды басыңыз.';
  }

  map.on('click', (e) => {
    if (!state.pickingLocation) return;
    state.pickingLocation = false;
    map.getContainer().classList.remove('picking');
    setUserLocation(e.latlng.lat, e.latlng.lng);
    findNearest();
  });

  $('btn-nearest').addEventListener('click', () => requestNearest());

  function requestNearest() {
    // Орын бұрын анықталса, қайта сұрамаймыз
    if (state.userLocation) return findNearest();
    if (!navigator.geolocation) return startPickMode();
    els.nearestHint.hidden = false;
    els.nearestHint.textContent = 'Орныңыз анықталуда…';
    navigator.geolocation.getCurrentPosition(
      (pos) => { setUserLocation(pos.coords.latitude, pos.coords.longitude); findNearest(); },
      () => startPickMode(),
      { timeout: 6000, maximumAge: 60000 },
    );
  }

  // ---------- Пункт ұсыну ----------
  let pickMap = null;
  let pickMarker = null;
  let pickedLatLng = null;

  $('btn-suggest').addEventListener('click', () => {
    els.formSuggest.reset();
    showFieldErrors(els.formSuggest);
    els.dlgSuggest.showModal();
    if (!pickMap) {
      pickMap = L.map('pick-map').setView(map.getCenter(), 14);
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(pickMap);
      pickMap.on('click', (e) => {
        pickedLatLng = e.latlng;
        if (pickMarker) pickMarker.setLatLng(e.latlng);
        else pickMarker = L.marker(e.latlng, { icon: L.divIcon({ className: '', html: '<div class="pin" style="--c:#16a34a"><span>＋</span></div>', iconSize: [36, 36], iconAnchor: [18, 34] }) }).addTo(pickMap);
        $('pick-coords').textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
        els.formSuggest.querySelector('[data-error-for="location"]').textContent = '';
      });
    } else {
      pickMap.setView(map.getCenter(), 14);
    }
    if (pickMarker) { pickMarker.remove(); pickMarker = null; }
    pickedLatLng = null;
    $('pick-coords').textContent = 'Нүкте таңдалмаған';
    setTimeout(() => pickMap.invalidateSize(), 50);
  });

  els.formSuggest.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(els.formSuggest);
    const body = {
      name: fd.get('name'),
      address: fd.get('address'),
      hours: fd.get('hours'),
      phone: fd.get('phone'),
      description: fd.get('description'),
      suggested_by: fd.get('suggested_by'),
      types: fd.getAll('types'),
      lat: pickedLatLng?.lat,
      lng: pickedLatLng?.lng,
    };
    const btn = els.formSuggest.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const res = await api('/api/points', { method: 'POST', body });
      els.dlgSuggest.close();
      toast(res.message, 'success');
    } catch (err) {
      showFieldErrors(els.formSuggest, err.fields);
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- Шағым ----------
  let complaintPoint = null;

  function openComplaint(p) {
    complaintPoint = p;
    els.formComplaint.reset();
    showFieldErrors(els.formComplaint);
    $('complaint-point-name').textContent = `${p.name} — ${p.address}`;
    els.dlgPoint.close();
    els.dlgComplaint.showModal();
  }

  els.formComplaint.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(els.formComplaint);
    const btn = els.formComplaint.querySelector('[type=submit]');
    btn.disabled = true;
    try {
      const res = await api(`/api/points/${complaintPoint.id}/complaints`, {
        method: 'POST',
        body: { reason: fd.get('reason') || '', message: fd.get('message') },
      });
      els.dlgComplaint.close();
      toast(res.message, 'success');
    } catch (err) {
      showFieldErrors(els.formComplaint, err.fields);
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // ---------- ЖИ арқылы фотодан тану ----------
  const ai = { result: null, sent: false };
  const aiEls = { dlg: $('dlg-ai'), file: $('ai-file'), preview: $('ai-preview'), hint: $('ai-drop-hint'), result: $('ai-result') };

  $('btn-ai').addEventListener('click', () => {
    aiEls.dlg.showModal();
    Recognizer.load().catch(() => {}); // модельді алдын ала жүктей бастаймыз
  });

  aiEls.file.addEventListener('change', () => {
    const file = aiEls.file.files[0];
    if (file) analyzePhoto(file);
    aiEls.file.value = '';
  });

  // Суретті терезеге сүйреп әкелуге де болады
  const drop = $('ai-drop');
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) analyzePhoto(file);
  });

  function aiStatus(text, spinner = false) {
    aiEls.result.replaceChildren(h('p', { class: `ai-status${spinner ? ' loading' : ''}` }, spinner ? h('span', { class: 'spinner' }) : null, text));
  }

  async function analyzePhoto(file) {
    if (aiEls.preview.src) URL.revokeObjectURL(aiEls.preview.src);
    aiEls.preview.src = URL.createObjectURL(file);
    aiEls.preview.hidden = false;
    aiEls.hint.hidden = true;
    ai.result = null;
    ai.sent = false;
    aiStatus('Нейрожелі суретті талдап жатыр…', true);
    try {
      await aiEls.preview.decode();
      const started = performance.now();
      const result = await Recognizer.classify(aiEls.preview);
      result.ms = Math.round(performance.now() - started);
      ai.result = result;
      renderAiResult(result.type);
    } catch (err) {
      console.error(err);
      aiStatus(`Талдау мүмкін болмады: ${err.message}`);
    }
  }

  function renderAiResult(chosenType) {
    const r = ai.result;
    const corrected = chosenType !== r.type;
    const type = chosenType ? state.typeByCode[chosenType] : null;
    const pct = Math.round(r.score * 100);

    const verdict = type
      ? h('div', { class: 'ai-verdict', style: { '--c': type.color } },
        h('span', { class: 'ai-verdict-icon' }, type.icon),
        h('div', {},
          h('p', { class: 'ai-verdict-label' }, corrected ? 'Сіз таңдаған түр' : 'Нейрожелі анықтады'),
          h('p', { class: 'ai-verdict-type' }, type.name),
          !corrected ? h('div', { class: 'confidence' },
            h('div', { class: 'confidence-track' }, h('div', { class: 'confidence-fill', style: { width: `${pct}%` } })),
            h('span', {}, `${pct}% сенімділік`)) : null))
      : h('div', { class: 'ai-verdict unsure' },
        h('span', { class: 'ai-verdict-icon' }, '🤔'),
        h('div', {},
          h('p', { class: 'ai-verdict-label' }, 'Модель сенімді емес'),
          h('p', { class: 'ai-verdict-type' }, 'Түрін төменнен таңдаңыз')));

    const top = r.predictions.slice(0, 3).map((p) => h('li', {},
      h('span', {}, p.className.split(',')[0]),
      h('span', { class: 'muted' }, `${(p.probability * 100).toFixed(1)}%${p.type ? ` → ${state.typeByCode[p.type].name}` : ''}`)));

    const pick = h('div', { class: 'ai-pick' },
      h('p', { class: 'small muted' }, type ? 'Қате тапты ма? Дұрыс түрді таңдаңыз:' : 'Қалдық түрі:'),
      h('div', { class: 'filters' }, state.types.map((t) => h('button', {
        class: 'chip', type: 'button', 'aria-pressed': String(t.code === chosenType), style: { '--c': t.color },
        onclick: () => renderAiResult(t.code),
      }, `${t.icon} ${t.name}`))));

    aiEls.result.replaceChildren(...[
      verdict,
      h('details', { class: 'ai-details' },
        h('summary', {}, `Модель не көрді? (${r.ms} мс)`),
        h('ul', { class: 'ai-top' }, top),
        h('p', { class: 'small muted' }, 'Батареяны модель әлі танымайды (ImageNet-те мұндай класс жоқ), оны қолмен таңдаңыз.')),
      pick,
      type ? h('button', {
        class: 'btn btn-primary btn-block btn-lg', type: 'button',
        onclick: () => goToNearestOfType(chosenType, corrected),
      }, `📍 Ең жақын «${type.name}» пункті`) : null,
    ].filter(Boolean));
  }

  function goToNearestOfType(typeCode, corrected) {
    // Нәтижені статистикаға жібереміз (сурет емес, тек түр мен сенімділік)
    if (!ai.sent) {
      ai.sent = true;
      const top = ai.result.predictions[0];
      api('/api/recognitions', {
        method: 'POST',
        body: { type: typeCode, label: top ? top.className.slice(0, 100) : '', confidence: ai.result.score, corrected },
      }).catch(() => {});
    }
    state.selectedTypes = new Set([typeCode]);
    renderFilters();
    aiEls.dlg.close();
    loadPoints();
    requestNearest();
  }

  // Диалогты фонды басу арқылы жабу
  for (const dlg of document.querySelectorAll('dialog')) {
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  }

  // ---------- Бастау ----------
  (async () => {
    try {
      state.types = await api('/api/types');
    } catch (err) {
      toast(err.message, 'error');
    }
    state.typeByCode = Object.fromEntries(state.types.map((t) => [t.code, t]));
    renderFilters();
    $('suggest-types').replaceChildren(...state.types.map((t) =>
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'types', value: t.code }), ` ${t.icon} ${t.name}`)));
    await loadPoints();

    // /?point=ID — QR беттен келгенде пунктті бірден ашу (complain=1 болса, шағым формасын)
    const params = new URLSearchParams(location.search);
    const linked = Number(params.get('point'));
    if (linked && state.points.some((p) => p.id === linked)) {
      selectPoint(linked, { openDetails: params.get('complain') !== '1' });
      if (params.get('complain') === '1') openComplaint(state.points.find((p) => p.id === linked));
    }
  })();
})();
