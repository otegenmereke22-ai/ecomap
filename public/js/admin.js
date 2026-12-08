// EcoMap әкімші панелі: кіру, статистика, пункттерді бекіту/өңдеу, шағымдар
(() => {
  const TOKEN_KEY = 'ecomap_admin_token';
  const $ = (id) => document.getElementById(id);

  const STATUS_LABELS = { pending: 'Тексеруде', approved: 'Бекітілген', rejected: 'Қабылданбаған', hidden: 'Жасырылған', open: 'Ашық', resolved: 'Шешілген' };
  const REASON_LABELS = { closed: 'Жұмыс істемейді', wrong_data: 'Қате ақпарат', other: 'Басқа' };
  const POINT_TABS = [['pending', 'Тексеруде'], ['approved', 'Бекітілген'], ['hidden', 'Жасырылған'], ['rejected', 'Қабылданбаған'], ['', 'Барлығы']];
  const COMPLAINT_TABS = [['open', 'Ашық'], ['resolved', 'Шешілген'], ['', 'Барлығы']];

  const state = { token: sessionStorage.getItem(TOKEN_KEY), types: [], typeByCode: {}, pointTab: 'pending', complaintTab: 'open', editing: null };

  const call = async (url, opts = {}) => {
    try {
      return await api(url, { ...opts, token: state.token });
    } catch (err) {
      if (err.status === 401) logout(false);
      throw err;
    }
  };

  // ---------- Кіру / шығу ----------
  function showView() {
    const loggedIn = Boolean(state.token);
    $('login-view').hidden = loggedIn;
    $('admin-view').hidden = !loggedIn;
    $('btn-logout').hidden = !loggedIn;
    if (loggedIn) refreshAll();
  }

  $('form-login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const loginForm = e.currentTarget;
    const fd = new FormData(loginForm);
    $('login-error').textContent = '';
    try {
      const res = await api('/api/admin/login', { method: 'POST', body: { username: fd.get('username'), password: fd.get('password') } });
      state.token = res.token;
      sessionStorage.setItem(TOKEN_KEY, res.token);
      loginForm.reset();
      showView();
    } catch (err) {
      $('login-error').textContent = err.message;
    }
  });

  async function logout(callServer = true) {
    if (callServer && state.token) await api('/api/admin/logout', { method: 'POST', token: state.token }).catch(() => {});
    state.token = null;
    sessionStorage.removeItem(TOKEN_KEY);
    showView();
  }
  $('btn-logout').addEventListener('click', () => logout());

  // ---------- Статистика ----------
  async function loadStats() {
    const s = await call('/api/admin/stats');
    const totalApproved = s.byStatus.approved;
    $('stats').replaceChildren(
      stat(totalApproved, 'Картадағы пункттер'),
      stat(s.byStatus.pending, 'Тексеруді күтетін ұсыныс', s.byStatus.pending ? 'warn' : ''),
      stat(s.complaints.open, 'Ашық шағым', s.complaints.open ? 'bad' : ''),
      stat(s.complaints.resolved, 'Шешілген шағым'),
      stat(s.suggestionsLast7Days, 'Соңғы 7 күндегі ұсыныс'),
      stat(s.fill.fullNow, 'Толы контейнер (босату керек)', s.fill.fullNow ? 'bad' : ''),
      stat(s.fill.qrReports, 'QR арқылы хабарлама'),
      stat(s.ai.total, 'ЖИ арқылы тану'),
      stat(s.ai.accuracy === null ? '—' : `${s.ai.accuracy}%`, 'Модель дәлдігі (түзетілмегені)'),
    );
    const maxAi = Math.max(1, ...s.ai.byType.map((t) => t.n));
    $('bars-ai').replaceChildren(...(s.ai.total
      ? s.ai.byType.map((t) => bar(`${t.icon} ${t.name}`, t.n, maxAi, t.color))
      : [h('p', { class: 'muted' }, 'Әзірге ЖИ арқылы тану болған жоқ')]));
    $('ai-note').textContent = s.ai.total
      ? `Орташа сенімділік: ${s.ai.avgConfidence}% · Пайдаланушы түзеткені: ${s.ai.corrected} / ${s.ai.total}`
      : '';
    const maxType = Math.max(1, ...s.byType.map((t) => t.n));
    $('bars-types').replaceChildren(...s.byType.map((t) => bar(`${t.icon} ${t.name}`, t.n, maxType, t.color)));
    const maxC = Math.max(1, ...s.topComplained.map((t) => t.n));
    $('bars-complaints').replaceChildren(...(s.topComplained.length
      ? s.topComplained.map((t) => bar(t.name, t.n, maxC, '#dc2626'))
      : [h('p', { class: 'muted' }, 'Ашық шағым жоқ 🎉')]));
  }

  const stat = (num, label, kind = '') => h('div', { class: `stat ${kind}` }, h('div', { class: 'num' }, num), h('div', { class: 'lbl' }, label));
  const bar = (label, n, max, color) => h('div', { class: 'bar-row' },
    h('span', {}, label),
    h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill', style: { width: `${(n / max) * 100}%`, '--c': color } })),
    h('span', { class: 'bar-num' }, n));

  // ---------- Қойындылар ----------
  function renderTabs(container, tabs, current, onPick) {
    container.replaceChildren(...tabs.map(([value, label]) => h('button', {
      class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(value === current),
      onclick: () => onPick(value),
    }, label)));
  }

  // ---------- Пункттер ----------
  async function loadPoints() {
    renderTabs($('point-tabs'), POINT_TABS, state.pointTab, (v) => { state.pointTab = v; loadPoints(); });
    const points = await call(`/api/admin/points${state.pointTab ? `?status=${state.pointTab}` : ''}`);
    const body = $('points-body');
    body.replaceChildren();
    if (!points.length) {
      body.append(h('tr', {}, h('td', { colspan: '5', class: 'muted' }, 'Бұл бөлімде пункт жоқ')));
      return;
    }
    for (const p of points) {
      body.append(h('tr', {},
        h('td', {},
          h('strong', {}, p.name), h('br'), h('span', { class: 'muted' }, p.address),
          p.open_complaints ? h('div', { class: 'small', style: { color: 'var(--danger)' } }, `⚠️ ${p.open_complaints} ашық шағым`) : null),
        h('td', {}, h('div', { class: 'badges' }, p.types.map((c) => typeBadge(state.typeByCode[c])))),
        h('td', {}, p.suggested_by || h('span', { class: 'muted' }, '—'), h('br'), h('span', { class: 'muted small' }, formatDate(p.created_at))),
        h('td', {}, h('span', { class: `status status-${p.status}` }, STATUS_LABELS[p.status])),
        h('td', {}, h('div', { class: 'actions' }, pointActions(p)))));
    }
  }

  function pointActions(p) {
    const setStatus = (status, label) => h('button', {
      class: `btn btn-sm ${status === 'approved' ? 'btn-primary' : 'btn-ghost'}`, type: 'button',
      onclick: async () => {
        try {
          await call(`/api/admin/points/${p.id}/status`, { method: 'PATCH', body: { status } });
          toast(`«${p.name}»: ${STATUS_LABELS[status]}`, 'success');
          refreshAll();
        } catch (err) { toast(err.message, 'error'); }
      },
    }, label);

    const buttons = [];
    if (p.status !== 'approved') buttons.push(setStatus('approved', p.status === 'pending' ? '✓ Бекіту' : 'Жариялау'));
    if (p.status === 'pending') buttons.push(setStatus('rejected', '✕ Қабылдамау'));
    if (p.status === 'approved') buttons.push(setStatus('hidden', 'Жасыру'));
    buttons.push(h('button', { class: 'btn btn-sm btn-ghost', type: 'button', onclick: () => openEdit(p) }, 'Өңдеу'));
    if (p.status === 'approved') buttons.push(h('a', { class: 'btn btn-sm btn-ghost', href: `/sticker.html?id=${p.id}`, target: '_blank', rel: 'noopener' }, '🔳 QR'));
    buttons.push(h('button', {
      class: 'btn btn-sm btn-danger', type: 'button',
      onclick: async () => {
        if (!confirm(`«${p.name}» пунктін біржола жою керек пе? Оған қатысты шағымдар да жойылады.`)) return;
        try {
          await call(`/api/admin/points/${p.id}`, { method: 'DELETE' });
          toast('Пункт жойылды', 'success');
          refreshAll();
        } catch (err) { toast(err.message, 'error'); }
      },
    }, 'Жою'));
    return buttons;
  }

  // ---------- Толы контейнерлер ----------
  async function loadFull() {
    const list = await call('/api/admin/full');
    const body = $('full-body');
    body.replaceChildren();
    if (!list.length) {
      body.append(h('tr', {}, h('td', { colspan: '4', class: 'muted' }, 'Барлық контейнер қабылдауға дайын ✅')));
      return;
    }
    for (const p of list) {
      body.append(h('tr', {},
        h('td', {}, h('strong', {}, p.name), h('br'), h('span', { class: 'muted' }, p.address)),
        h('td', {}, h('span', { class: 'status status-rejected' }, `🔴 ${p.fill.reports} рет`)),
        h('td', { class: 'muted small' }, formatDate(p.fill.since)),
        h('td', {}, h('button', {
          class: 'btn btn-sm btn-primary', type: 'button',
          onclick: async () => {
            try {
              await call(`/api/admin/points/${p.id}/emptied`, { method: 'POST' });
              toast(`«${p.name}» босатылды`, 'success');
              refreshAll();
            } catch (err) { toast(err.message, 'error'); }
          },
        }, '✓ Босатылды'))));
    }
  }

  // ---------- Шағымдар ----------
  async function loadComplaints() {
    renderTabs($('complaint-tabs'), COMPLAINT_TABS, state.complaintTab, (v) => { state.complaintTab = v; loadComplaints(); });
    const list = await call(`/api/admin/complaints${state.complaintTab ? `?status=${state.complaintTab}` : ''}`);
    const body = $('complaints-body');
    body.replaceChildren();
    if (!list.length) {
      body.append(h('tr', {}, h('td', { colspan: '6', class: 'muted' }, 'Шағым жоқ')));
      return;
    }
    for (const c of list) {
      const next = c.status === 'open' ? 'resolved' : 'open';
      body.append(h('tr', {},
        h('td', {}, h('strong', {}, c.point_name), ' ', h('span', { class: `status status-${c.point_status}` }, STATUS_LABELS[c.point_status])),
        h('td', {}, REASON_LABELS[c.reason]),
        h('td', {}, c.message || h('span', { class: 'muted' }, '—')),
        h('td', { class: 'muted small' }, formatDate(c.created_at)),
        h('td', {}, h('span', { class: `status status-${c.status}` }, STATUS_LABELS[c.status])),
        h('td', {}, h('div', { class: 'actions' },
          h('button', {
            class: `btn btn-sm ${next === 'resolved' ? 'btn-primary' : 'btn-ghost'}`, type: 'button',
            onclick: async () => {
              try {
                await call(`/api/admin/complaints/${c.id}`, { method: 'PATCH', body: { status: next } });
                refreshAll();
              } catch (err) { toast(err.message, 'error'); }
            },
          }, next === 'resolved' ? '✓ Шешілді' : 'Қайта ашу'),
          c.point_status === 'approved' && c.status === 'open' ? h('button', {
            class: 'btn btn-sm btn-ghost', type: 'button',
            onclick: async () => {
              try {
                await call(`/api/admin/points/${c.point_id}/status`, { method: 'PATCH', body: { status: 'hidden' } });
                await call(`/api/admin/complaints/${c.id}`, { method: 'PATCH', body: { status: 'resolved' } });
                toast('Пункт картадан жасырылды', 'success');
                refreshAll();
              } catch (err) { toast(err.message, 'error'); }
            },
          }, 'Пунктті жасыру') : null)),
      ));
    }
  }

  // ---------- Өңдеу ----------
  let editMap = null;
  let editMarker = null;
  const form = $('form-edit');

  function openEdit(p) {
    state.editing = { ...p };
    showFieldErrors(form);
    for (const name of ['name', 'address', 'hours', 'phone', 'description', 'source']) form.elements[name].value = p[name] || '';
    form.querySelectorAll('input[name=types]').forEach((cb) => { cb.checked = p.types.includes(cb.value); });
    $('dlg-edit').showModal();
    if (!editMap) {
      editMap = L.map('edit-map');
      L.tileLayer(TILE_URL, { maxZoom: 19, attribution: TILE_ATTRIBUTION }).addTo(editMap);
      editMarker = L.marker([p.lat, p.lng]).addTo(editMap);
      editMap.on('click', (e) => {
        state.editing.lat = e.latlng.lat;
        state.editing.lng = e.latlng.lng;
        editMarker.setLatLng(e.latlng);
        $('edit-coords').textContent = `${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}`;
      });
    }
    editMap.setView([p.lat, p.lng], 16);
    editMarker.setLatLng([p.lat, p.lng]);
    $('edit-coords').textContent = `${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
    setTimeout(() => editMap.invalidateSize(), 50);
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const body = {
      name: fd.get('name'), address: fd.get('address'), hours: fd.get('hours'), phone: fd.get('phone'),
      description: fd.get('description'), source: fd.get('source'), types: fd.getAll('types'),
      lat: state.editing.lat, lng: state.editing.lng,
    };
    try {
      await call(`/api/admin/points/${state.editing.id}`, { method: 'PUT', body });
      $('dlg-edit').close();
      toast('Сақталды', 'success');
      refreshAll();
    } catch (err) {
      showFieldErrors(form, err.fields);
      toast(err.message, 'error');
    }
  });

  $('dlg-edit').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  // ---------- Бастау ----------
  async function refreshAll() {
    try {
      await Promise.all([loadStats(), loadFull(), loadPoints(), loadComplaints()]);
    } catch (err) {
      if (err.status !== 401) toast(err.message, 'error');
    }
  }

  (async () => {
    state.types = await api('/api/types').catch(() => []);
    state.typeByCode = Object.fromEntries(state.types.map((t) => [t.code, t]));
    $('edit-types').replaceChildren(...state.types.map((t) =>
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'types', value: t.code }), ` ${t.icon} ${t.name}`)));
    showView();
  })();
})();
