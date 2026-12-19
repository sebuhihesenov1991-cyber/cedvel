/* SHM Mobil — Tələbə / Müəllim / İdarəetmə tətbiqi (bir kod, kateqoriya config.js-dən).
 * Şəbəkə istifadə olunmur: cədvəl yalnız imzalı .shmc faylından gəlir və telefonda saxlanılır.
 * Fayl hər açılışda yenidən yoxlanılır (imza + kateqoriya + açar), köhnə nəşr qəbul edilmir. */
(function () {
  'use strict';
  const APP_BUILD = '4.21.285';   // tətbiqin versiyası (Ayarlar → Haqqında)
  const CFG = window.SHM_APP_CONFIG || null, S = window.SHMC;
  const ROLE = CFG && CFG.role;
  const STD_DAYS = ['Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'];
  const SHORT_DAY = { 'Bazar ertəsi': 'B.e.', 'Çərşənbə axşamı': 'Ç.a.', 'Çərşənbə': 'Ç.', 'Cümə axşamı': 'C.a.', 'Cümə': 'C.', 'Şənbə': 'Ş.' };
  const WEEK_LABEL = ['Üst həftə', 'Alt həftə'];
  const K = suffix => `shmm.${ROLE}.${suffix}`;
  const $ = s => document.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, def) { try { const v = localStorage.getItem(K(k)); return v === null ? def : JSON.parse(v); } catch { return def; } },
    set(k, v) { try { localStorage.setItem(K(k), JSON.stringify(v)); return true; } catch { toast('Telefonun yaddaşına yazmaq mümkün olmadı.'); return false; } },
    del(k) { try { localStorage.removeItem(K(k)); } catch (_) {} }
  };
  const app = { data: null, seq: null, tab: null, week: null, day: null, prefs: {}, adminSel: { group: null, teacher: null, room: null }, free: null, clockNow: () => new Date() };

  // ---------- köməkçilər ----------
  function toast(msg, ms = 3800) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms); }
  const cmp = (a, b) => String(a).localeCompare(String(b), 'az', { numeric: true });
  const fold = s => String(s || '').normalize('NFD').replace(/\u0307/g, '').toLocaleLowerCase('az').normalize('NFC').replace(/ə/g, 'e').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ğ/g, 'g').replace(/ş/g, 's').replace(/ç/g, 'c').replace(/[^a-z0-9]+/g, ' ').trim();
  const slotOf = n => app.data.slots.find(s => s.n === n) || { n, start: '', end: '' };
  const LS = () => (app.data && app.data.lessons) || [];
  const noLessons = () => !(app.data && Array.isArray(app.data.lessons));
  const NO_LESSONS = '<div class="empty small"><h2>Dərs cədvəli nəşr olunmayıb</h2><p>Dərs cədvəli hazır olanda burada görünəcək.</p></div>';
  const L = { d: 0, slot: 1, w: 2, subj: 3, type: 4, t: 5, room: 6, groups: 7, sg: 8 };
  const subjName = l => app.data.subjects[l[L.subj]] || '';
  const typeName = l => app.data.types[l[L.type]] || '';
  const roomName = l => (l[L.room] >= 0 && app.data.rooms[l[L.room]]) ? app.data.rooms[l[L.room]].name : '';
  const teacherShort = l => (l[L.t] >= 0 && app.data.teachers[l[L.t]]) ? app.data.teachers[l[L.t]].short : '';
  const groupNames = l => l[L.groups].map(i => app.data.groups[i] && app.data.groups[i].name).filter(Boolean);
  const typeShort = t => ({ 'Mühazirə': 'Müh.', 'Seminar': 'Sem.', 'Laboratoriya': 'Lab.' }[t] || t);

  // ---------- təqvim: bu gün, bu həftə üst/alt ----------
  function mondayOf(d) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const wd = (x.getDay() + 6) % 7; x.setDate(x.getDate() - wd); return x; }
  function weekInfo(now = app.clockNow()) {
    const cal = app.data && app.data.calendar; if (!cal || !/^\d{4}-\d{2}-\d{2}$/.test(cal.start)) return null;
    const [y, m, d] = cal.start.split('-').map(Number), m0 = mondayOf(new Date(y, m - 1, d)), m1 = mondayOf(now);
    const weeks = Math.round((m1 - m0) / (7 * 864e5)), first = cal.firstWeek === 'lower' ? 1 : 0;
    return { index: weeks + 1, week: weeks < 0 ? first : ((first + (((weeks % 2) + 2) % 2)) % 2), before: weeks < 0 };
  }
  function todayDayIdx(now = app.clockNow()) { const name = STD_DAYS[(now.getDay() + 6) % 7]; const i = app.data.days.indexOf(name); return now.getDay() === 0 ? -1 : i; }
  function currentSlot(now = app.clockNow()) { const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`; const s = app.data.slots.find(x => x.start <= hm && hm <= x.end) || app.data.slots.find(x => hm < x.start); return s ? s.n : app.data.slots[0] && app.data.slots[0].n; }

  // ---------- faylın qəbulu ----------
  async function acceptText(text, { silent = false, online = false } = {}) {
    if (!CFG || !CFG.publicKeyJwk) { toast('Tətbiq düzgün qurulmayıb (açar yoxdur).'); return false; }
    const st = store.get('state', {});
    const r = await S.openFile(text, CFG, st);
    // saytdan avtomatik yükləmədə köhnə/eyni nəşr səssizcə ötürülür (sayt keşi bir neçə dəqiqə köhnə faylı verə bilər)
    if (!r.ok) { if (online) { if (r.code !== 'older') toast(r.error, 5000); return false; } showError(r.error); return false; }
    if (r.same && app.data && app.data.seq === r.seq) { if (!silent) toast(`Bu cədvəl artıq telefondadır (nəşr №${r.seq}).`); return true; }
    if (!store.set('file', text)) return false;
    store.set('state', { seq: r.seq, dataHash: r.dataHash, keyId: CFG.keyId, acceptedAt: new Date().toISOString() });
    load(r.data); if (!silent) toast(`✓ Cədvəl yeniləndi (nəşr №${r.seq}).`);
    render(); return true;
  }
  function showError(msg) { openSheet(`<h2>Fayl qəbul edilmədi</h2><p class="err">${esc(msg)}</p><div class="sheet-actions"><button class="btn" data-close>Bağla</button></div>`); }
  async function boot() {
    if (!CFG || !S || !CFG.publicKeyJwk || CFG.role !== ROLE || !['student', 'teacher', 'admin'].includes(ROLE)) { $('#main').innerHTML = `<div class="empty"><h2>Tətbiq qurulmayıb</h2><p>Bu nüsxədə müəssisənin açarı yoxdur. Tətbiqi SHM-in “Mobil tətbiqlər” bölməsindən çıxarılmış layihədən yığın.</p></div>`; $('#btnUpdate').hidden = true; return; }
    applyPalette(CFG.palette);
    document.title = `SHM · ${CFG.label}`; $('#brand').textContent = `SHM · ${CFG.label}`;
    app.prefs = store.get('prefs', {}) || {};
    const st0 = store.get('state', {}); if (st0 && st0.keyId && st0.keyId !== CFG.keyId) { store.del('file'); store.del('state'); }   // müəssisənin açarı dəyişib
    const text = store.get('file', null);
    if (typeof text === 'string') {
      const r = await S.openFile(text, CFG, {});
      const st = store.get('state', {});
      if (r.ok && (!st || st.seq === undefined || st.seq === r.seq)) load(r.data);
      else { store.del('file'); toast('Telefondakı cədvəl zədələnib və silindi. Faylı yenidən açın.', 6000); }
    }
    render();
    if (window.SHMNative && typeof window.SHMNative.takePendingFile === 'function') onNativeFile();
    if (CFG.dataUrl) { refreshOnline(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Date.now() - (app.lastCheck || 0) > 5 * 60000) refreshOnline(); }); }
  }
  // Saytdan (QR kodla açılan variant): cədvəl faylı tətbiqin yanındadır; hər açılışda yoxlanılır, internet yoxdursa telefondakı nüsxə göstərilir
  async function refreshOnline(manual = false) {
    if (!CFG.dataUrl || app.loading) return; app.loading = true; if (manual) toast('Yoxlanılır…', 1500);
    try {
      const res = await fetch(`${CFG.dataUrl}?t=${Date.now()}`, { cache: 'no-store', credentials: 'omit' });
      if (!res.ok) throw new Error(String(res.status));
      const text = await res.text(); app.lastCheck = Date.now(); store.set('lastCheck', new Date().toISOString());
      const before = app.data && app.data.seq; const ok = await acceptText(text, { silent: true, online: true });
      if (ok && before !== undefined && before !== null && app.data.seq !== before) toast(`✓ Cədvəl yeniləndi (nəşr №${app.data.seq}).`);
      else if (manual) toast(app.data ? 'Cədvəl aktualdır.' : 'Cədvəl hələ nəşr olunmayıb.');
    } catch (e) { if (manual || !app.data) toast(app.data ? 'İnternet yoxdur — telefondakı cədvəl göstərilir.' : 'Cədvəli yükləmək üçün internetə qoşulun.', 4000); }
    finally { app.loading = false; if (!app.data) render(); }
  }
  // SHM-in palitrası: nəşrdən (data.palette), olmasa tətbiqin konfiqurasiyasından
  function applyPalette(p) { const v = p === 'classic' ? 'classic' : 'purple'; document.documentElement.dataset.palette = v; const m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', v === 'classic' ? '#05172a' : '#21112c'); }
  function load(data) { applyPalette(data.palette || (CFG && CFG.palette)); app.data = data; app.seq = data.seq; const wi = weekInfo(); app.week = wi ? wi.week : (app.week ?? 0); const td = todayDayIdx(); app.day = td >= 0 ? td : 0; }
  // Android: faylı paylaşanda/açanda yerli hissə saxlayır və bu funksiyanı çağırır
  async function onNativeFile() { try { const t = window.SHMNative.takePendingFile(); if (t) await acceptText(String(t)); } catch (e) { toast('Fayl oxunmadı.'); } }

  // ---------- ümumi görünüş ----------
  function openSheet(html) { const s = $('#sheet'); s.innerHTML = `<div class="sheet-card" role="dialog" aria-modal="true">${html}</div>`; s.hidden = false; const f = s.querySelector('input,select,button'); f && f.focus(); }
  function closeSheet() { const s = $('#sheet'); s.hidden = true; s.innerHTML = ''; }
  function setTabs(list) {
    if (!list.some(t => t[0] === app.tab)) app.tab = list[0][0];
    $('#tabs').innerHTML = list.map(([k, l]) => `<button type="button" role="tab" class="tab ${k === app.tab ? 'on' : ''}" aria-selected="${k === app.tab}" data-tab="${k}">${esc(l)}</button>`).join('');
    $('#tabs').hidden = list.length < 2;
  }
  function header() {
    const d = app.data, wi = weekInfo();
    const pub = d.publishedAt ? new Date(d.publishedAt) : null;
    $('#sub').textContent = [d.institution, `nəşr №${d.seq}${pub && !isNaN(pub) ? ' · ' + pub.toLocaleDateString('az-AZ') : ''}`, wi ? `${wi.before ? 'semestr başlamayıb' : `${wi.index}-ci həftə`} · ${WEEK_LABEL[wi.week].toLowerCase()}` : ''].filter(Boolean).join(' · ');
  }
  function noData() {
    $('#tabs').hidden = true; $('#sub').textContent = CFG.institution || '';
    if (CFG.dataUrl) { $('#main').innerHTML = `<div class="empty"><div class="big">📅</div><h2>${app.loading ? 'Cədvəl yüklənir…' : 'Cədvəl yüklənmədi'}</h2><p>${app.loading ? '' : 'İnternet bağlantısını yoxlayıb yenidən cəhd edin.'}</p>${app.loading ? '' : '<button class="btn" data-refresh>Yenidən cəhd et</button>'}</div>`; return; }
    $('#main').innerHTML = `<div class="empty"><div class="big">📅</div><h2>Cədvəl hələ yoxdur</h2><p>Sizə göndərilən <b>${esc(fileNameHint())}</b> faylını açın: Telegram və ya WhatsApp-da faylı basıb “SHM ${esc(CFG.label)}” ilə açın, yaxud aşağıdakı düymə ilə seçin.</p><button class="btn" data-pick>Faylı seç</button></div>`;
  }
  const fileNameHint = () => ({ student: 'Cedvel-Telebe.shmc', teacher: 'Cedvel-Muellim.shmc', admin: 'Cedvel-Idare.shmc' }[ROLE]);

  function weekSwitch() { return `<div class="seg" role="group" aria-label="Həftə">${[0, 1].map(w => `<button type="button" class="${app.week === w ? 'on' : ''}" data-week="${w}">${WEEK_LABEL[w]}${weekInfo() && weekInfo().week === w ? ' •' : ''}</button>`).join('')}</div>`; }
  function daySwitch() { const td = todayDayIdx(); return `<div class="days" role="group" aria-label="Gün">${app.data.days.map((d, i) => `<button type="button" class="${app.day === i ? 'on' : ''} ${td === i ? 'today' : ''}" data-day="${i}" aria-label="${esc(d)}">${esc(SHORT_DAY[d] || d.slice(0, 3))}</button>`).join('')}</div>`; }

  // lesson kartı; who: 'teacher' | 'groups' | 'both'
  function lessonCard(l, opts = {}) {
    const s = slotOf(l[L.slot]), room = roomName(l), sg = l[L.sg], g = groupNames(l);
    const meta = [];
    if (opts.who !== 'groups') { const t = teacherShort(l); t && meta.push(`<span>👤 ${esc(t)}</span>`); }
    if (opts.who !== 'teacher' || opts.showGroups) meta.push(`<span>👥 ${esc(g.join(', '))}${sg ? ` · ${sg}-ci yarımqrup` : ''}</span>`);
    else if (sg) meta.push(`<span>${sg}-ci yarımqrup</span>`);
    return `<article class="lesson ${opts.conflict ? 'conflict' : ''} ${opts.extra ? 'extra' : ''}">
      <div class="time"><b>${esc(s.start)}</b><span>${esc(s.end)}</span><i>${l[L.slot]}</i></div>
      <div class="body"><div class="subj">${esc(subjName(l))}</div>
        <div class="meta"><span class="type t${l[L.type]}">${esc(typeShort(typeName(l)))}</span>${room ? `<span>🚪 ${esc(room)}</span>` : ''}${meta.join('')}</div>
        ${opts.extra ? `<div class="tag">Əlavə etdiyiniz fənn (${esc(opts.extra)})</div>` : ''}${opts.conflict ? '<div class="tag warn">Bu saatda başqa dərsiniz də var</div>' : ''}
        ${opts.actions || ''}</div></article>`;
  }
  // gün siyahısı: lessons → saat üzrə
  function dayList(lessons, opts = {}) {
    if (!lessons.length) return `<div class="free-day">${opts.emptyText || 'Bu gün dərs yoxdur'}</div>`;
    const bySlot = new Map(); lessons.forEach(x => { const k = x.l[L.slot]; if (!bySlot.has(k)) bySlot.set(k, []); bySlot.get(k).push(x); });
    // üst-üstə düşmə yalnız tələbənin əlavə etdiyi fənnlə mümkündür (öz qrupunun cədvəli artıq yoxlanılıb)
    return [...bySlot.keys()].sort((a, b) => a - b).map(k => { const xs = bySlot.get(k); const conflict = !!opts.markConflicts && xs.length > 1 && xs.some(x => x.extra); return xs.map(x => lessonCard(x.l, { ...opts, extra: x.extra, conflict, actions: opts.actionsFor ? opts.actionsFor(x) : '' })).join(''); }).join('');
  }
  function weekView(collect, opts = {}) {
    // collect(dayIdx, week) → [{l, extra?}]
    const showDay = (d) => { const xs = collect(d, app.week); return `<section class="day"><h3>${esc(app.data.days[d])}${todayDayIdx() === d && weekInfo() && weekInfo().week === app.week ? ' <span class="pill">bu gün</span>' : ''}</h3>${dayList(xs, opts)}</section>`; };
    const mode = app.prefs.view || 'day';
    return `${weekSwitch()}<div class="viewmode"><button type="button" data-view="day" class="${mode === 'day' ? 'on' : ''}">Gün</button><button type="button" data-view="week" class="${mode === 'week' ? 'on' : ''}">Bütün həftə</button></div>
      ${mode === 'day' ? `${daySwitch()}${showDay(app.day)}` : app.data.days.map((_, d) => showDay(d)).join('')}`;
  }
  function picker(kind, items, current, label) {
    // items: [{key, title, sub}]
    return `<div class="picker"><label class="search"><span>${esc(label)}</span><input type="search" data-filter="${kind}" placeholder="Axtar…" autocomplete="off"></label>
      <ul class="pick-list" data-list="${kind}">${items.map(it => `<li><button type="button" data-pick-${kind}="${esc(it.key)}" data-text="${esc(fold(it.title + ' ' + (it.sub || '')))}" class="${it.key === current ? 'on' : ''}"><b>${esc(it.title)}</b>${it.sub ? `<span>${esc(it.sub)}</span>` : ''}</button></li>`).join('')}</ul></div>`;
  }
  const groupItems = () => app.data.groups.map((g, i) => ({ key: g.name, title: g.name, sub: [g.course ? `${g.course} kurs` : '', g.deanery, g.studyForm].filter(Boolean).join(' · '), i })).sort((a, b) => cmp(a.title, b.title));
  const teacherItems = () => app.data.teachers.map(t => ({ key: t.full || t.short, title: t.full || t.short, sub: [t.short !== t.full ? t.short : '', t.dept].filter(Boolean).join(' · ') })).sort((a, b) => cmp(a.title, b.title));
  const roomItems = () => app.data.rooms.filter(r => r.active !== false).map(r => ({ key: r.name, title: `Auditoriya ${r.name}`, sub: [r.building, r.capacity ? `${r.capacity} yer` : '', r.type].filter(Boolean).join(' · ') })).sort((a, b) => cmp(a.key, b.key));

  // ---------- TƏLƏBƏ ----------
  const gIndex = name => app.data.groups.findIndex(g => g.name === name);
  const extraKey = e => `${e.g}|${e.s}|${e.t}|${e.sg}`;
  function studentLessons(d, w) {
    const p = app.prefs, gi = gIndex(p.group); if (gi < 0) return [];
    const hidden = new Set(p.hidden || []), out = [];
    for (const l of LS()) {
      if (l[L.d] !== d || l[L.w] !== w || !l[L.groups].includes(gi)) continue;
      if (l[L.sg] && p.subgroup && l[L.sg] !== p.subgroup) continue;
      if (hidden.has(`${subjName(l)}|${typeName(l)}|${l[L.sg]}`)) continue;
      out.push({ l });
    }
    for (const e of p.extras || []) {
      const egi = gIndex(e.g); if (egi < 0) continue;
      for (const l of LS()) if (l[L.d] === d && l[L.w] === w && l[L.groups].includes(egi) && subjName(l) === e.s && typeName(l) === e.t && (l[L.sg] || 0) === e.sg && !out.some(x => x.l === l)) out.push({ l, extra: e.g });
    }
    return out.sort((a, b) => a.l[L.slot] - b.l[L.slot]);
  }
  function extrasMissing() { return (app.prefs.extras || []).filter(e => { const gi = gIndex(e.g); return gi < 0 || !LS().some(l => l[L.groups].includes(gi) && subjName(l) === e.s && typeName(l) === e.t && (l[L.sg] || 0) === e.sg); }); }
  function groupHasSubgroups(name) { const gi = gIndex(name); return LS().some(l => l[L.sg] && l[L.groups].includes(gi)); }
  function studentSetup() {
    const p = app.prefs;
    if (!p.group || gIndex(p.group) < 0) return `<div class="card"><h2>Qrupunuzu seçin</h2>${p.group ? `<p class="err">“${esc(p.group)}” qrupu yeni cədvəldə yoxdur. Yenidən seçin.</p>` : ''}${picker('group', groupItems(), p.group, 'Akademik qrup')}</div>`;
    if (p.subgroup === undefined && groupHasSubgroups(p.group)) return `<div class="card"><h2>${esc(p.group)}: yarımqrupunuz</h2><p>Laboratoriya/seminar dərsləri yarımqruplara bölünür.</p><div class="choices"><button class="btn" data-subgroup="1">1-ci yarımqrup</button><button class="btn" data-subgroup="2">2-ci yarımqrup</button><button class="btn secondary" data-subgroup="0">Hamısını göstər</button></div></div>`;
    return '';
  }
  function renderStudent() {
    setTabs([['week', 'Cədvəlim'], ['exams', 'İmtahanlar'], ['extra', 'Fənn əlavə et'], ['settings', 'Ayarlar']]);
    const setup = studentSetup(); if (setup) { $('#tabs').hidden = true; return setup; }
    const p = app.prefs, miss = noLessons() ? [] : extrasMissing();
    if (app.tab === 'exams') return `<div class="who">👥 <b>${esc(p.group)}</b></div>${examList(studentExams(), { who: 'student' })}`;
    if (app.tab === 'week' && noLessons()) return NO_LESSONS;
    if (app.tab === 'week') {
      return `<div class="who">👥 <b>${esc(p.group)}</b>${p.subgroup ? ` · ${p.subgroup}-ci yarımqrup` : ''}${(p.extras || []).length ? ` · +${p.extras.length} əlavə fənn` : ''}</div>
        ${miss.length ? `<div class="note warn">Əlavə etdiyiniz ${miss.length} fənn yeni cədvəldə tapılmadı: ${esc(miss.map(e => `${e.s} (${e.g})`).join('; '))}. “Fənn əlavə et” bölməsində yoxlayın.</div>` : ''}
        ${weekView(studentLessons, { who: 'teacher', markConflicts: true })}`;
    }
    if (app.tab === 'extra') return renderExtras();
    return renderSettings();
  }
  function renderExtras() {
    if (noLessons()) return NO_LESSONS;
    const p = app.prefs, ex = p.extras || [], sel = app.extraGroup || '';
    let list = '';
    if (sel) {
      const gi = gIndex(sel), combos = new Map();
      LS().forEach(l => { if (!l[L.groups].includes(gi)) return; const e = { g: sel, s: subjName(l), t: typeName(l), sg: l[L.sg] || 0 }; const k = extraKey(e); if (!combos.has(k)) combos.set(k, { e, n: 0, teacher: teacherShort(l) }); combos.get(k).n++; });
      const have = new Set(ex.map(extraKey));
      list = `<h3>${esc(sel)} — fənlər</h3><ul class="combo">${[...combos.values()].sort((a, b) => cmp(a.e.s, b.e.s) || cmp(a.e.t, b.e.t) || a.e.sg - b.e.sg).map(c => `<li><div><b>${esc(c.e.s)}</b><span>${esc(c.e.t)}${c.e.sg ? ` · ${c.e.sg}-ci yarımqrup` : ''} · ${esc(c.teacher)} · ${c.n} dərs/2 həftə</span></div>${have.has(extraKey(c.e)) ? '<em>Əlavə edilib</em>' : `<button type="button" class="btn small" data-add-extra="${esc(JSON.stringify(c.e))}">Əlavə et</button>`}</li>`).join('')}</ul><button type="button" class="btn secondary" data-extra-group="">Başqa qrup seç</button>`;
    } else list = picker('xgroup', groupItems().filter(g => g.key !== p.group), '', 'Fənni hansı qrupla keçirsiniz?');
    const hidden = p.hidden || [], hiddenSet = new Set(hidden);
    // öz qrupunun fənləri (seçilmiş yarımqrup üzrə) — keçmədiyi seçmə fənni gizlətmək üçün
    const ogi = gIndex(p.group), own = new Map();
    LS().forEach(l => { if (!l[L.groups].includes(ogi) || (l[L.sg] && p.subgroup && l[L.sg] !== p.subgroup)) return; const k = `${subjName(l)}|${typeName(l)}|${l[L.sg]}`; if (!hiddenSet.has(k) && !own.has(k)) own.set(k, l); });
    return `<div class="card"><h2>Əlavə fənlər</h2><p class="muted">Seçmə (alt qrup) fənni başqa qrupla keçirsinizsə, o qrupun həmin fənnini cədvəlinizə əlavə edin. Öz qrupunuzun keçmədiyiniz fənnini “Cədvəlim”də gizlədə bilərsiniz.</p>
      ${ex.length ? `<ul class="combo">${ex.map((e, i) => `<li><div><b>${esc(e.s)}</b><span>${esc(e.g)} · ${esc(e.t)}${e.sg ? ` · ${e.sg}-ci yarımqrup` : ''}</span></div><button type="button" class="btn small secondary" data-del-extra="${i}">Sil</button></li>`).join('')}</ul>` : '<p class="muted">Əlavə fənn yoxdur.</p>'}
      <h3>${esc(p.group)} qrupunun fənləri</h3><ul class="combo">${[...own.entries()].sort((a, b) => cmp(a[0], b[0])).map(([k, l]) => `<li><div><b>${esc(subjName(l))}</b><span>${esc(typeName(l))}${l[L.sg] ? ` · ${l[L.sg]}-ci yarımqrup` : ''}</span></div><button type="button" class="btn small secondary" data-hide="${esc(k)}">Gizlət</button></li>`).join('')}</ul>
      ${hidden.length ? `<h3>Gizlədilən fənlər</h3><ul class="combo">${hidden.map((h, i) => { const [s, t, sg] = h.split('|'); return `<li><div><b>${esc(s)}</b><span>${esc(t)}${Number(sg) ? ` · ${sg}-ci yarımqrup` : ''}</span></div><button type="button" class="btn small secondary" data-unhide="${i}">Göstər</button></li>`; }).join('')}</ul>` : ''}
    </div><div class="card">${list}</div>`;
  }

  // ---------- MÜƏLLİM ----------
  const tIndex = full => app.data.teachers.findIndex(t => (t.full || t.short) === full);
  function teacherLessons(ti) { return (d, w) => LS().filter(l => l[L.d] === d && l[L.w] === w && l[L.t] === ti).map(l => ({ l })); }
  function renderTeacher() {
    setTabs([['week', 'Dərslərim'], ['exams', 'İmtahanlar'], ['settings', 'Ayarlar']]);
    const p = app.prefs, ti = p.teacher ? tIndex(p.teacher) : -1;
    if (ti < 0) { $('#tabs').hidden = true; return `<div class="card"><h2>Özünüzü seçin</h2>${p.teacher ? `<p class="err">“${esc(p.teacher)}” yeni cədvəldə yoxdur. Yenidən seçin.</p>` : ''}<p class="muted">Seçimdən sonra tətbiq yalnız sizin dərslərinizi göstərir.</p>${picker('teacher', teacherItems(), '', 'Soyad, ad')}</div>`; }
    if (app.tab === 'exams') { const t = app.data.teachers[ti]; return `<div class="who">👤 <b>${esc(t.full || t.short)}</b></div>${examList(teacherExams(ti), { who: 'teacher' })}`; }
    if (app.tab === 'week' && noLessons()) return NO_LESSONS;
    if (app.tab === 'week') { const t = app.data.teachers[ti]; return `<div class="who">👤 <b>${esc(t.full || t.short)}</b>${t.dept ? ` · ${esc(t.dept)}` : ''}</div>${weekView(teacherLessons(ti), { who: 'groups' })}`; }
    return renderSettings();
  }

  // ---------- İDARƏETMƏ ----------
  function renderAdmin() {
    setTabs([['free', 'Boş otaqlar'], ['group', 'Qruplar'], ['teacher', 'Müəllimlər'], ['room', 'Auditoriyalar'], ['exams', 'İmtahanlar'], ['settings', 'Ayarlar']]);
    if (app.tab === 'settings') return renderSettings();
    if (app.tab === 'exams') return renderAdminExams();
    if (noLessons()) return NO_LESSONS;
    if (app.tab === 'free') return renderFree();
    const kind = app.tab, sel = app.adminSel[kind];
    const items = kind === 'group' ? groupItems() : kind === 'teacher' ? teacherItems() : roomItems();
    if (!sel) return `<div class="card">${picker('a' + kind, items, '', kind === 'group' ? 'Akademik qrup' : kind === 'teacher' ? 'Müəllim' : 'Auditoriya')}</div>`;
    let collect, who, title;
    if (kind === 'group') { const gi = gIndex(sel); title = `👥 <b>${esc(sel)}</b>`; collect = (d, w) => LS().filter(l => l[L.d] === d && l[L.w] === w && l[L.groups].includes(gi)).map(l => ({ l })); who = 'teacher'; }
    else if (kind === 'teacher') { const ti = tIndex(sel); title = `👤 <b>${esc(sel)}</b>`; collect = teacherLessons(ti); who = 'groups'; }
    else { const ri = app.data.rooms.findIndex(r => r.name === sel), r = app.data.rooms[ri]; title = `🚪 <b>Auditoriya ${esc(sel)}</b>${r ? ` · ${esc([r.building, r.capacity ? r.capacity + ' yer' : '', r.type].filter(Boolean).join(' · '))}` : ''}`; collect = (d, w) => LS().filter(l => l[L.d] === d && l[L.w] === w && l[L.room] === ri).map(l => ({ l })); who = 'both'; }
    return `<div class="who">${title} <button type="button" class="link" data-admin-clear="${kind}">dəyiş</button></div>${weekView(collect, { who, showGroups: true, emptyText: kind === 'room' ? 'Bu gün auditoriyada dərs yoxdur' : 'Bu gün dərs yoxdur' })}`;
  }
  // Boş auditoriyalar: seçilən həftə/gün/saatda heç bir dərsi olmayan aktiv auditoriyalar
  function freeRooms(w, d, slot, f = {}) {
    const busy = new Map();
    for (const l of LS()) if (l[L.w] === w && l[L.d] === d && l[L.slot] === slot && l[L.room] >= 0) busy.set(l[L.room], l);
    const all = app.data.rooms.map((r, i) => ({ r, i })).filter(x => x.r.active !== false);
    const ok = x => (!f.building || x.r.building === f.building) && (!f.minCap || (x.r.capacity || 0) >= f.minCap) && (!f.type || x.r.type === f.type);
    return { free: all.filter(x => !busy.has(x.i) && ok(x)).sort((a, b) => cmp(a.r.name, b.r.name)), busy: all.filter(x => busy.has(x.i) && ok(x)).map(x => ({ ...x, l: busy.get(x.i) })).sort((a, b) => cmp(a.r.name, b.r.name)), total: all.filter(ok).length };
  }
  // Nəticə hissəsi ayrıca yenilənir: seçim dəyişəndə forma yenidən qurulmur (telefonun açılan siyahısı açıq ikən element itməsin)
  function freeResults() {
    const f = app.free, res = freeRooms(f.w, f.d, f.slot, f), s = slotOf(f.slot);
    return `<div class="free-head"><b>${res.free.length}</b> boş / ${res.total} auditoriya · ${WEEK_LABEL[f.w].toLowerCase()}, ${esc(app.data.days[f.d])}, ${f.slot}-ci saat (${esc(s.start)}–${esc(s.end)})</div>
      <ul class="rooms">${res.free.map(x => `<li><b>${esc(x.r.name)}</b><span>${esc([x.r.building, x.r.capacity ? x.r.capacity + ' yer' : '', x.r.type].filter(Boolean).join(' · '))}</span></li>`).join('') || '<li class="muted">Şərtlərə uyğun boş auditoriya yoxdur.</li>'}</ul>
      <button type="button" class="link" data-free-busy>${f.showBusy ? 'Məşğul auditoriyaları gizlət' : `Məşğul auditoriyaları göstər (${res.busy.length})`}</button>
      ${f.showBusy ? `<ul class="rooms busy">${res.busy.map(x => `<li><b>${esc(x.r.name)}</b><span>${esc(subjName(x.l))} · ${esc(groupNames(x.l).join(', '))} · ${esc(teacherShort(x.l))}</span></li>`).join('')}</ul>` : ''}`;
  }
  function renderFree() {
    if (!app.free) { const td = todayDayIdx(), wi = weekInfo(); app.free = { w: wi ? wi.week : app.week, d: td >= 0 ? td : 0, slot: currentSlot(), building: '', minCap: 0, type: '', showBusy: false }; }
    const f = app.free, rooms = app.data.rooms.filter(r => r.active !== false);
    const buildings = [...new Set(rooms.map(r => r.building).filter(Boolean))].sort(cmp), types = [...new Set(rooms.map(r => r.type).filter(Boolean))].sort(cmp);
    const res = freeRooms(f.w, f.d, f.slot, f), s = slotOf(f.slot);
    // Seçimlər düymələrlədir (telefonun açılan siyahısı istifadə olunmur): hər toxunuş dərhal nəticəni dəyişir
    const chip = (attr, val, on, label, sub) => `<button type="button" class="${on ? 'on' : ''}" ${attr}="${esc(val)}" aria-pressed="${on}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`;
    const td = todayDayIdx(), caps = [0, 15, 25, 30, 40, 50, 75, 100, 150];
    const filtersOn = [f.building, f.minCap ? `${f.minCap}+ yer` : '', f.type].filter(Boolean);
    const sum = freeRooms(f.w, f.d, f.slot, f);
    return `<div class="card free-form">
      <div class="free-sum" aria-live="polite"><b>${sum.free.length}</b> boş auditoriya · ${esc(WEEK_LABEL[f.w].toLowerCase())}, ${esc(app.data.days[f.d])}, ${f.slot}-ci saat</div>
      <div class="fl">Həftə</div><div class="seg" role="group" aria-label="Həftə">${[0, 1].map(w => chip('data-fw', w, f.w === w, WEEK_LABEL[w])).join('')}</div>
      <div class="fl">Gün</div><div class="days" role="group" aria-label="Gün">${app.data.days.map((d, i) => `<button type="button" class="${f.d === i ? 'on' : ''} ${td === i ? 'today' : ''}" data-fday="${i}" aria-pressed="${f.d === i}" aria-label="${esc(d)}">${esc(SHORT_DAY[d] || d.slice(0, 3))}</button>`).join('')}</div>
      <div class="fl">Dərs saatı</div><div class="slotchips" role="group" aria-label="Dərs saatı">${app.data.slots.map(x => chip('data-fslot', x.n, f.slot === x.n, `<b>${x.n}</b>`, esc(x.start))).join('')}</div>
      <details class="ffilter" ${filtersOn.length ? 'open' : ''}><summary>Filtrlər${filtersOn.length ? `: ${esc(filtersOn.join(', '))}` : ' (korpus, tutum, növ)'}</summary>
        ${buildings.length > 1 ? `<div class="fl">Korpus</div><div class="chips">${chip('data-fbuild', '', !f.building, 'Hamısı')}${buildings.map(x => chip('data-fbuild', x, f.building === x, esc(x))).join('')}</div>` : ''}
        <div class="fl">Ən azı yer</div><div class="chips">${caps.map(n => chip('data-fcap', n, f.minCap === n, n ? `${n}+` : 'Fərqi yoxdur')).join('')}</div>
        ${types.length ? `<div class="fl">Növ</div><div class="chips">${chip('data-ftype', '', !f.type, 'Hamısı')}${types.map(x => chip('data-ftype', x, f.type === x, esc(x))).join('')}</div>` : ''}
      </details>
      <div class="free-btns"><button type="button" class="btn secondary" data-free-now>İndi</button></div></div>
      <div id="freeResults" aria-live="polite">${freeResults()}</div>`;
  }

  // ---------- İMTAHANLAR ----------
  // e: [tarix, növbə, fənn, qrup, [[otaq, tələbə, [nəzarətçilər]]], forma, qeyd, [komissiya]]
  const EX = () => (app.data && app.data.exams) || null;
  const WD_SHORT = ['B.', 'B.e.', 'Ç.a.', 'Ç.', 'C.a.', 'C.', 'Ş.'];
  const WD = ['Bazar', 'Bazar ertəsi', 'Çərşənbə axşamı', 'Çərşənbə', 'Cümə axşamı', 'Cümə', 'Şənbə'];
  const isoDate = iso => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(y, m - 1, d); };
  const dmy = iso => { const [y, m, d] = String(iso).split('-'); return `${d}.${m}.${y}`; };
  const todayIso = () => { const n = app.clockNow(); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; };
  function daysLeft(iso) { const n = app.clockNow(), t = new Date(n.getFullYear(), n.getMonth(), n.getDate()); return Math.round((isoDate(iso) - t) / 864e5); }
  const lc = v => String(v || '').toLocaleLowerCase('az');
  function studentExams() {
    const ex = EX(); if (!ex) return null;
    const p = app.prefs, gi = gIndex(p.group), hiddenSubj = new Set((p.hidden || []).map(h => lc(h.split('|')[0])));
    const out = [];
    ex.items.forEach(e => { if (e[3] === gi && !hiddenSubj.has(lc(app.data.subjects[e[2]]))) out.push({ e }); });
    (p.extras || []).forEach(x => { const egi = gIndex(x.g); ex.items.forEach(e => { if (e[3] === egi && lc(app.data.subjects[e[2]]) === lc(x.s) && !out.some(o => o.e === e)) out.push({ e, extra: x.g }); }); });
    return out;
  }
  function teacherExams(ti) {
    const ex = EX(); if (!ex) return null;
    const mine = new Set(LS().filter(l => l[L.t] === ti).flatMap(l => l[L.groups].map(g => `${lc(subjName(l))}|${g}`)));
    const out = [];
    ex.items.forEach(e => {
      const roles = [];
      const rooms = e[4].filter(r => (r[2] || []).includes(ti)).map(r => r[0]);
      if (rooms.length) roles.push(`Nəzarət: otaq ${rooms.join(', ')}`);
      if ((e[7] || []).includes(ti)) roles.push('Komissiya üzvü');
      if (mine.has(`${lc(app.data.subjects[e[2]])}|${e[3]}`)) roles.push('Fənnimin imtahanı');
      if (roles.length) out.push({ e, roles });
    });
    return out;
  }
  function examCard(x, opts = {}) {
    const e = x.e, ex = EX(), s = ex.sessions[e[1]] || {}, g = app.data.groups[e[3]] || {};
    const rooms = e[4].map(r => `${r[0]}${opts.who === 'admin' && e[4].length > 1 && r[1] ? ` (${r[1]})` : ''}`).join(', ');
    const inv = opts.who === 'admin' ? e[4].map(r => (r[2] || []).map(i => app.data.teachers[i] && app.data.teachers[i].short).filter(Boolean).join(', ')).filter(Boolean).join(' / ') : '';
    return `<article class="lesson exam ${x.extra ? 'extra' : ''}">
      <div class="time"><b>${esc(s.start || '')}</b><span>${esc(s.end || '')}</span></div>
      <div class="body"><div class="subj">${esc(app.data.subjects[e[2]] || '')}</div>
        <div class="meta"><span class="type">${esc(s.name || '')}</span>${rooms ? `<span>🚪 ${esc(rooms)}</span>` : ''}<span>👥 ${esc(g.name || '')}</span>${inv ? `<span>👁 ${esc(inv)}</span>` : ''}</div>
        ${e[6] ? `<div class="tag">${esc(e[6])}</div>` : ''}${x.extra ? `<div class="tag">Əlavə etdiyiniz fənn (${esc(x.extra)})</div>` : ''}${(x.roles || []).map(r => `<div class="tag role">${esc(r)}</div>`).join('')}</div></article>`;
  }
  function examList(list, opts = {}) {
    if (list === null) return '<div class="empty small"><h2>İmtahan cədvəli nəşr olunmayıb</h2><p>İmtahan cədvəli hazır olanda burada görünəcək.</p></div>';
    if (!list.length) return `<div class="free-day">${opts.who === 'teacher' ? 'Sizin imtahan tapşırığınız yoxdur' : 'İmtahan yoxdur'}</div>`;
    const today = todayIso(), showPast = !!app.showPastExams;
    const sorted = list.slice().sort((a, b) => a.e[0].localeCompare(b.e[0]) || a.e[1] - b.e[1]);
    const past = sorted.filter(x => x.e[0] < today), rest = showPast ? sorted : sorted.filter(x => x.e[0] >= today);
    const by = new Map(); rest.forEach(x => { if (!by.has(x.e[0])) by.set(x.e[0], []); by.get(x.e[0]).push(x); });
    return `${past.length ? `<button type="button" class="link" data-past-exams>${showPast ? 'Keçmiş imtahanları gizlət' : `Keçmiş imtahanlar (${past.length})`}</button>` : ''}
      ${by.size ? [...by.entries()].map(([d, xs]) => { const left = daysLeft(d); return `<section class="day"><h3>${esc(dmy(d))}, ${esc(WD[isoDate(d).getDay()])} ${left === 0 ? '<span class="pill">bu gün</span>' : left === 1 ? '<span class="pill">sabah</span>' : left > 1 ? `<span class="muted">· ${left} gün qalıb</span>` : ''}</h3>${xs.map(x => examCard(x, opts)).join('')}</section>`; }).join('') : '<div class="free-day">Qarşıda imtahan yoxdur</div>'}`;
  }
  function renderAdminExams() {
    const ex = EX(); if (!ex) return examList(null);
    const dates = [...new Set(ex.items.map(e => e[0]))].sort();
    if (!dates.length) return '<div class="free-day">İmtahan yoxdur</div>';
    const today = todayIso();
    if (!app.examDate || !dates.includes(app.examDate)) app.examDate = dates.find(d => d >= today) || dates[dates.length - 1];
    const q = fold(app.examQuery || '');
    const items = ex.items.filter(e => e[0] === app.examDate).filter(e => !q || fold([app.data.subjects[e[2]], (app.data.groups[e[3]] || {}).name, e[4].map(r => r[0]).join(' '), e[4].flatMap(r => (r[2] || []).map(i => (app.data.teachers[i] || {}).full || '')).join(' ')].join(' ')).includes(q));
    const groups = items.reduce((a, e) => a + 1, 0), students = items.reduce((a, e) => a + e[4].reduce((s, r) => s + (r[1] || 0), 0), 0);
    return `<div class="datechips">${dates.map(d => `<button type="button" class="${d === app.examDate ? 'on' : ''} ${d === today ? 'today' : ''}" data-exam-date="${d}">${esc(dmy(d).slice(0, 5))}<small>${esc(WD_SHORT[isoDate(d).getDay()])}</small></button>`).join('')}</div>
      <label class="search exam-search"><input type="search" data-exam-query value="${esc(app.examQuery || '')}" placeholder="Qrup, fənn, otaq və ya nəzarətçi…" autocomplete="off"></label>
      <div class="free-head"><b>${esc(dmy(app.examDate))}</b>: ${groups} imtahan${students ? ` · ${students} tələbə` : ''}${ex.unplaced ? ` · <span class="muted">yerləşməyən: ${ex.unplaced}</span>` : ''}</div>
      ${ex.sessions.map((s, si) => { const xs = items.filter(e => e[1] === si); return xs.length ? `<section class="day"><h3>${esc(s.name)} · ${esc(s.start)}–${esc(s.end)}</h3>${xs.map(e => examCard({ e }, { who: 'admin' })).join('')}</section>` : ''; }).join('') || '<div class="free-day">Uyğun imtahan yoxdur</div>'}`;
  }

  // ---------- quraşdırma (telefona proqram kimi) ----------
  const standalone = () => (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // quraşdırma təklifi gələndə yalnız banner yenilənir (açıq seçim siyahısı və ya yazılan mətn pozulmasın)
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); app.installEvt = e; const slot = document.getElementById('installSlot'); if (slot) slot.innerHTML = installBanner(); if (app.tab === 'settings') render(); });
  window.addEventListener('appinstalled', () => { app.installEvt = null; toast('✓ Tətbiq quraşdırıldı.'); render(); });
  async function doInstall() { const e = app.installEvt; if (!e) return; app.installEvt = null; try { e.prompt(); await e.userChoice; } catch (_) {} render(); }
  function installBanner() {
    if (!CFG || !CFG.dataUrl || standalone() || store.get('installHidden', false)) return '';
    if (app.installEvt) return `<div class="install"><div><b>Tətbiqi telefona quraşdırın</b><span>Ekranda ikon yaranacaq, internetsiz də açılacaq.</span></div><button type="button" class="btn small" data-install>Quraşdır</button><button type="button" class="x" data-install-hide aria-label="Bağla">×</button></div>`;
    if (isIOS()) return `<div class="install"><div><b>Tətbiqi telefona əlavə edin</b><span>Safari-də aşağıdakı <b>Paylaş</b> düyməsi <span class="ios-share">⎙</span> → <b>“Əsas ekrana əlavə et”</b>. Sonra tətbiqi ikonla açın və seçiminizi bir dəfə yenidən edin.</span></div><button type="button" class="x" data-install-hide aria-label="Bağla">×</button></div>`;
    return '';
  }

  // ---------- ayarlar ----------
  // Ayarlar → "Tətbiqi telefona quraşdır": hər kateqoriyada; brauzerə görə düymə və ya qısa təlimat
  const isSamsung = () => /SamsungBrowser/i.test(navigator.userAgent);
  const isIOSNonSafari = () => isIOS() && /CriOS|FxiOS|EdgiOS|OPiOS|YaBrowser/i.test(navigator.userAgent);
  function installSection() {
    if (!CFG || !CFG.dataUrl) return '';
    let body;
    if (standalone()) body = '<p class="ok-line">✓ Tətbiq bu cihazda quraşdırılıb və hazırda quraşdırılmış tətbiq kimi açıqdır.</p>';
    else if (app.installEvt) body = '<p>Bir toxunuşla quraşdırın: ana ekranda ikon yaranacaq, tətbiq ayrıca pəncərədə və internetsiz də açılacaq.</p><button class="btn" data-install>Tətbiqi quraşdır</button>';
    else if (isIOSNonSafari()) body = '<p>iPhone-da tətbiqi yalnız <b>Safari</b> brauzerindən quraşdırmaq olur. Bu səhifəni Safari-də açın (QR kodu kamera ilə oxudun), sonra aşağıdakı təlimatı izləyin.</p>';
    else if (isIOS()) body = '<ol class="steps"><li>Aşağıdakı <b>Paylaş</b> düyməsinə <span class="ios-share">⎙</span> basın.</li><li><b>“Əsas ekrana əlavə et”</b> (Add to Home Screen) seçin.</li><li><b>Əlavə et</b> basın.</li></ol><p class="muted">Sonra tətbiqi ana ekrandakı ikonla açın və seçiminizi (qrup/müəllim) bir dəfə yenidən edin.</p>';
    else if (isSamsung()) body = '<ol class="steps"><li>Aşağıda menyu düyməsinə <b>≡</b> basın.</li><li><b>“Səhifəni əlavə et”</b> → <b>“Əsas ekran”</b> (Add page to → Home screen) seçin.</li><li><b>Əlavə et</b> basın.</li></ol>';
    else body = '<ol class="steps"><li>Brauzerin menyusuna <b>⋮</b> basın.</li><li><b>“Tətbiqi quraşdır”</b> və ya <b>“Əsas ekrana əlavə et”</b> seçin.</li><li><b>Quraşdır</b> basın.</li></ol><p class="muted">Düymə görünmürsə, səhifəni Chrome brauzerində açın.</p>';
    return `<div class="card install-card"><h2>Tətbiqi telefona quraşdır</h2>${body}
      <p class="muted">Quraşdırılmış tətbiq hər açılışda yeni cədvəli və tətbiqin yeni versiyasını özü yoxlayır — QR kodu yenidən oxutmaq lazım deyil.</p></div>`;
  }
  function renderSettings() {
    const p = app.prefs, st = store.get('state', {});
    const mine = ROLE === 'student' ? `<p>Qrup: <b>${esc(p.group || '—')}</b>${p.subgroup ? `, ${p.subgroup}-ci yarımqrup` : ''}</p><button class="btn secondary" data-reset="group">Qrupu dəyiş</button> <button class="btn secondary" data-reset="subgroup">Yarımqrupu dəyiş</button>`
      : ROLE === 'teacher' ? `<p>Müəllim: <b>${esc(p.teacher || '—')}</b></p><button class="btn secondary" data-reset="teacher">Başqa müəllim seç</button>` : '';
    return `${installSection()}<div class="card">${mine ? `<h2>Seçimim</h2>${mine}` : ''}
      <h2>Cədvəl</h2><p>Nəşr №${esc(st.seq ?? '—')} · ${esc(app.data.publishedAt && !isNaN(new Date(app.data.publishedAt)) ? new Date(app.data.publishedAt).toLocaleString('az-AZ') : '')}<br>
        Dərs cədvəli: ${noLessons() ? 'nəşr olunmayıb' : 'var'} · İmtahan cədvəli: ${EX() ? 'var' : 'nəşr olunmayıb'}<br>
        ${CFG.dataUrl ? `Son yoxlama: ${esc(store.get('lastCheck', '') ? new Date(store.get('lastCheck', '')).toLocaleString('az-AZ') : '—')}` : `Telefona yazılıb: ${esc(st.acceptedAt ? new Date(st.acceptedAt).toLocaleString('az-AZ') : '—')}`}</p>
      ${CFG.dataUrl ? '<button class="btn" data-refresh>Yeniliyi yoxla</button><p class="muted">Tətbiq hər açılanda yeni cədvəli özü yoxlayır. İnternet olmayanda telefondakı son cədvəl göstərilir.</p>'
        : '<button class="btn" data-pick>Yeni faylı seç</button><p class="muted">Yeni cədvəl göndəriləndə faylı açmaq kifayətdir. Tətbiq faylın imzasını yoxlayır; dəyişdirilmiş, köhnə və ya başqa kateqoriyanın faylı qəbul edilmir. İnternet tələb olunmur.</p>'}
      <h2>Haqqında</h2><p class="muted">Tətbiqin versiyası: ${APP_BUILD}<br>SHM ${esc(CFG.label)} · ${esc(CFG.institution || '')}<br>Açar: ${esc(CFG.keyId)}</p></div>`;
  }

  // ---------- render ----------
  function render() {
    closeSheet();
    if (!CFG) return;
    if (!app.data) return noData();
    header();
    const html = ROLE === 'student' ? renderStudent() : ROLE === 'teacher' ? renderTeacher() : renderAdmin();
    $('#main').innerHTML = `<div id="installSlot">${installBanner()}</div>` + html;
  }
  const savePrefs = () => store.set('prefs', app.prefs);

  // ---------- hadisələr (CSP: inline hadisə yoxdur) ----------
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) { if (e.target.id === 'sheet') closeSheet(); return; }
    const ds = b.dataset;
    if ('close' in ds) return closeSheet();
    if ('refresh' in ds || (b.id === 'btnUpdate' && CFG.dataUrl)) return refreshOnline(true);
    if ('pick' in ds || b.id === 'btnUpdate') { const fp = $('#filePick'); fp.value = ''; return fp.click(); }
    if ('install' in ds) return doInstall();
    if ('installHide' in ds) { store.set('installHidden', true); return render(); }
    if (ds.examDate !== undefined) { app.examDate = ds.examDate; return render(); }
    if ('pastExams' in ds) { app.showPastExams = !app.showPastExams; return render(); }
    if (ds.tab) { app.tab = ds.tab; return render(); }
    if (ds.week !== undefined) { app.week = Number(ds.week); return render(); }
    if (ds.day !== undefined) { app.day = Number(ds.day); return render(); }
    if (ds.view) { app.prefs.view = ds.view; savePrefs(); return render(); }
    if (ds.pickGroup !== undefined) { app.prefs.group = ds.pickGroup; delete app.prefs.subgroup; app.prefs.hidden = []; savePrefs(); return render(); }
    if (ds.subgroup !== undefined) { app.prefs.subgroup = Number(ds.subgroup); savePrefs(); return render(); }
    if (ds.pickXgroup !== undefined || ds.extraGroup !== undefined) { app.extraGroup = ds.pickXgroup ?? ds.extraGroup; return render(); }
    if (ds.addExtra) { try { const x = JSON.parse(ds.addExtra); const e2 = { g: String(x.g), s: String(x.s), t: String(x.t), sg: Number(x.sg) || 0 }; app.prefs.extras = (app.prefs.extras || []).filter(y => extraKey(y) !== extraKey(e2)).concat([e2]); savePrefs(); toast(`✓ “${e2.s}” cədvəlinizə əlavə edildi.`); } catch (_) {} return render(); }
    if (ds.delExtra !== undefined) { (app.prefs.extras || []).splice(Number(ds.delExtra), 1); savePrefs(); return render(); }
    if (ds.hide) { app.prefs.hidden = [...new Set([...(app.prefs.hidden || []), ds.hide])]; savePrefs(); toast('Fənn cədvəlinizdən gizlədildi. Buradan geri qaytarmaq olar.'); return render(); }
    if (ds.unhide !== undefined) { (app.prefs.hidden || []).splice(Number(ds.unhide), 1); savePrefs(); return render(); }
    if (ds.pickTeacher !== undefined) { const name = ds.pickTeacher; openSheet(`<h2>Siz ${esc(name)}siniz?</h2><p>Tətbiq yalnız bu müəllimin dərslərini göstərəcək.</p><div class="sheet-actions"><button class="btn" data-confirm-teacher="${esc(name)}">Bəli, mənəm</button><button class="btn secondary" data-close>Xeyr</button></div>`); return; }
    if (ds.confirmTeacher !== undefined) { app.prefs.teacher = ds.confirmTeacher; savePrefs(); app.tab = 'week'; return render(); }
    if (ds.reset) { const k = ds.reset; openSheet(`<h2>Seçimi dəyişmək?</h2><div class="sheet-actions"><button class="btn" data-do-reset="${esc(k)}">Bəli</button><button class="btn secondary" data-close>Xeyr</button></div>`); return; }
    if (ds.doReset) { const k = ds.doReset; if (k === 'group') { delete app.prefs.group; delete app.prefs.subgroup; app.prefs.hidden = []; } else delete app.prefs[k]; savePrefs(); app.tab = 'week'; return render(); }
    if (ds.pickAgroup !== undefined || ds.pickAteacher !== undefined || ds.pickAroom !== undefined) { const kind = ds.pickAgroup !== undefined ? 'group' : ds.pickAteacher !== undefined ? 'teacher' : 'room'; app.adminSel[kind] = ds.pickAgroup ?? ds.pickAteacher ?? ds.pickAroom; return render(); }
    if (ds.adminClear) { app.adminSel[ds.adminClear] = null; return render(); }
    if ('freeNow' in ds) { const td = todayDayIdx(), wi = weekInfo(); Object.assign(app.free, { d: td >= 0 ? td : 0, slot: currentSlot(), w: wi ? wi.week : app.free.w }); if (td < 0) toast('Bu gün bazar günüdür — bazar ertəsi göstərilir.'); return render(); }
    if ('freeBusy' in ds) { app.free.showBusy = !app.free.showBusy; const el = document.getElementById('freeResults'); if (el) el.innerHTML = freeResults(); return; }
    const setFree = (k, v) => { app.free[k] = v; render(); const el = document.getElementById('freeResults'); if (el && k === 'slot' && el.getBoundingClientRect().top > innerHeight) el.scrollIntoView({ block: 'start', behavior: 'smooth' }); };
    if (ds.fw !== undefined) return setFree('w', Number(ds.fw));
    if (ds.fday !== undefined) return setFree('d', Number(ds.fday));
    if (ds.fslot !== undefined) return setFree('slot', Number(ds.fslot));
    if (ds.fbuild !== undefined) return setFree('building', ds.fbuild);
    if (ds.fcap !== undefined) return setFree('minCap', Number(ds.fcap));
    if (ds.ftype !== undefined) return setFree('type', ds.ftype);
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'filePick' && t.files && t.files[0]) { const f = t.files[0]; if (f.size > 20 * 1024 * 1024) return toast('Fayl çox böyükdür.'); const rd = new FileReader(); rd.onload = () => acceptText(String(rd.result || '')); rd.onerror = () => toast('Fayl oxunmadı.'); rd.readAsText(f, 'utf-8'); return; }
  });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset && 'examQuery' in t.dataset) { app.examQuery = t.value; clearTimeout(app._qt); app._qt = setTimeout(() => { render(); const i = document.querySelector('[data-exam-query]'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); return; }
    if (!t.dataset || !t.dataset.filter) return;
    const q = fold(t.value), list = document.querySelector(`[data-list="${t.dataset.filter}"]`); if (!list) return;
    list.querySelectorAll('button').forEach(b => { b.parentElement.hidden = !!q && !b.dataset.text.includes(q); });
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });

  window.SHMApp = Object.freeze({ onNativeFile, acceptText, _refresh: refreshOnline, _studentExams: studentExams, _teacherExams: teacherExams, _app: app, _freeRooms: freeRooms, _weekInfo: weekInfo, _studentLessons: studentLessons, _render: render });
  if ('serviceWorker' in navigator && window.isSecureContext && CFG && CFG.dataUrl && !/appassets\.androidplatform\.net$/.test(location.hostname)) { navigator.serviceWorker.register('sw.js').catch(() => {}); }
  boot();
})();
