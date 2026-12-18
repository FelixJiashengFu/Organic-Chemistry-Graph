// Organic Chemistry Graph — 独立 App 的界面逻辑。引擎函数来自上面内联的 core/（OCGLib），数据来自 #ocg-data。
(function () {
  'use strict';
  const L = window.OCGLib;
  const DATA = JSON.parse(document.getElementById('ocg-data').textContent);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAC = document.documentElement.classList.contains('mac');
  const bridge = MAC && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ocg;
  const IS_APPLE = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const I = DATA.icons;
  const main = $('#main');

  if (!IS_APPLE) {
    $$('.mod-k').forEach(k => { k.textContent = 'Ctrl K'; });
    $$('.mod-enter').forEach(k => { k.textContent = 'Ctrl ↩'; });
  }

  // ── 小工具 ──
  function toast(msg, kind) {
    const t = document.createElement('div');
    t.className = 'toast' + (kind === 'bad' ? ' bad' : '');
    t.innerHTML = (kind === 'bad' ? '' : I.check) + '<span>' + esc(msg) + '</span>';
    $('#toasts').appendChild(t);
    setTimeout(() => { t.style.transition = 'opacity .3s'; t.style.opacity = '0'; }, 2200);
    setTimeout(() => t.remove(), 2600);
  }
  function download(name, mime, text) {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    if (!bridge) toast('已下载 ' + name);
  }
  async function copy(text, what) {
    try { await navigator.clipboard.writeText(text); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) { /* 剪贴板不可用 */ }
      ta.remove();
    }
    toast('已拷贝' + (what ? ' ' + what : ''));
  }
  function openExternal(url) {
    if (bridge) bridge.postMessage({ type: 'open', url });
    else window.open(url, '_blank', 'noopener');
  }
  const safeName = s => (String(s || 'mechanism').replace(/[^\w一-鿿.-]+/g, '-').replace(/^-+|-+$/g, '') || 'mechanism');
  function errMsg(e) { return (e && e.message) || String(e); }

  document.addEventListener('click', e => {
    const a = e.target.closest && e.target.closest('a[href^="http"]');
    if (a) { e.preventDefault(); openExternal(a.href); return; }
    const c = e.target.closest && e.target.closest('[data-copy]');
    if (c) { const code = c.parentElement.querySelector('code'); if (code) copy(code.textContent, '命令'); return; }
    const cmd = e.target.closest && e.target.closest('[data-cmd="palette"]');
    if (cmd) openPalette();
  });

  // ── 路由 ──
  const TITLES = { home: ['概览', ''], library: ['机理专题', DATA.topics.length + ' 个专题'], topic: ['专题', ''], molecule: ['分子工作台', 'SMILES · 电子账 · 描述符'], reaction: ['反应与对比', '守恒 · 相似度'], studio: ['机理工作室', '核验 · 导出'], about: ['关于与许可', 'v' + DATA.version] };
  const onShow = {};
  let current = null;
  function go(h) { if (location.hash.slice(1) === h) route(); else location.hash = h; }
  function route() {
    let h = location.hash.slice(1);
    try { h = decodeURIComponent(h); } catch (e) { /* 保持原样 */ }
    const i = h.indexOf('/');
    let view = i < 0 ? h : h.slice(0, i);
    const arg = i < 0 ? '' : h.slice(i + 1);
    if (!TITLES[view]) view = 'home';
    const changed = view !== current;
    current = view;
    $$('.view').forEach(v => v.classList.toggle('on', v.id === 'view-' + view));
    const navView = view === 'topic' ? 'library' : view;
    $$('.nav a').forEach(a => { a.classList.toggle('on', a.dataset.view === navView); if (a.dataset.view === navView) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('#tb-title').textContent = TITLES[view][0];
    $('#tb-sub').textContent = TITLES[view][1];
    if (changed) main.scrollTop = 0;
    document.title = (view === 'home' ? '' : TITLES[view][0] + ' · ') + '有机化学图解';
    if (onShow[view]) onShow[view](arg);
  }
  window.addEventListener('hashchange', route);
  main.addEventListener('scroll', () => $('#titlebar').classList.toggle('scrolled', main.scrollTop > 4), { passive: true });

  // ── 专题数据与卡片 ──
  const CATS = DATA.cats;
  const byId = Object.fromEntries(DATA.topics.map(t => [t.id, t]));
  $('#nav-count').textContent = DATA.topics.length;
  function card(t) {
    const badges = '<span class="badge ok">' + I.check + '核验 ' + esc(t.checks) + '</span>' +
      (t.cdxml ? '<span class="badge neutral">.cdxml</span>' : '') +
      (t.spec ? '<span class="badge neutral">规格</span>' : '');
    return '<a class="tcard" href="#topic/' + esc(t.id) + '" data-id="' + esc(t.id) + '">' +
      '<div class="cover"><span class="cat">' + esc(CATS[t.cat]) + '</span>' + t.cover + '</div>' +
      '<div class="body"><span class="tag">' + esc(t.kind) + '</span><h3>' + esc(t.title) + '</h3><p>' + esc(t.subtitle) + '</p><div class="meta">' + badges + '</div></div></a>';
  }

  // ── 概览 ──
  const totalChecks = DATA.topics.reduce((n, t) => n + t.checks.split(/\s*·\s*/).reduce((m, p) => m + (+p.split('/')[0] || 0), 0), 0);
  $('#stats').innerHTML = [
    [DATA.topics.length, '', '个逐帧核验的机理专题'],
    [totalChecks, '', '项结构与弯箭头核验'],
    [18, '', '个 MCP 工具，共用同一引擎'],
    [0, '', '个网络请求：完全离线'],
  ].map(s => '<div class="stat"><b>' + s[0] + '<small>' + s[1] + '</small></b><span>' + s[2] + '</span></div>').join('');
  $('#featured').innerHTML = DATA.featured.map(id => card(byId[id])).join('');
  $('#quick').addEventListener('submit', e => {
    e.preventDefault();
    $('#m-smi').value = $('#quick-smi').value.trim();
    $('#m-hl').value = '';
    go('molecule');
  });

  let stage = null;
  function buildStage() {
    const t = byId[DATA.stageTopic];
    if (!t || !t.spec) return;
    let rep;
    try { rep = L.verifyMechanism(t.spec); } catch (e) { return; }
    const frames = rep.frames.filter(f => f.svg && !f.error);
    if (!frames.length) return;
    $('#stage-tag').textContent = t.short + ' · ' + frames.length + ' 帧 · 核验 ' + rep.summary.passed + '/' + rep.summary.total;
    $('#stage-fig').innerHTML = frames.map(f => '<div>' + f.svg + '</div>').join('');
    $('#stage-dots').innerHTML = frames.map((_, i) => '<button type="button" aria-label="第 ' + (i + 1) + ' 帧"></button>').join('');
    stage = { frames, caps: t.spec.frames.map(f => f.caption || ''), i: -1, timer: null };
    $$('#stage-dots button').forEach((b, i) => b.addEventListener('click', () => { showStage(i); restartStage(); }));
    $('#stage').addEventListener('click', e => { if (!e.target.closest('button')) go('topic/' + t.id); });
    $('#stage').style.cursor = 'pointer';
    showStage(0); restartStage();
  }
  function showStage(i) {
    if (!stage) return;
    stage.i = (i + stage.frames.length) % stage.frames.length;
    $$('#stage-fig > div').forEach((d, k) => d.classList.toggle('on', k === stage.i));
    $$('#stage-dots button').forEach((d, k) => d.classList.toggle('on', k === stage.i));
    $('#stage-title').textContent = (stage.i + 1) + '. ' + stage.frames[stage.i].title;
    $('#stage-cap').textContent = stage.caps[stage.i];
  }
  function restartStage() {
    if (!stage) return;
    clearInterval(stage.timer);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    stage.timer = setInterval(() => { if (current === 'home' && !document.hidden) showStage(stage.i + 1); }, 4200);
  }

  // ── 专题库 ──
  let libCat = 'all';
  $('#lib-cats').innerHTML = [['all', '全部']].concat(Object.entries(CATS)).map(c => '<button type="button" class="chip' + (c[0] === 'all' ? ' on' : '') + '" data-cat="' + c[0] + '">' + esc(c[1]) + '</button>').join('');
  $('#lib-cards').innerHTML = DATA.topics.map(card).join('');
  function filterLib() {
    const q = $('#lib-q').value.trim().toLowerCase();
    let n = 0;
    $$('#lib-cards .tcard').forEach(el => {
      const t = byId[el.dataset.id];
      const hay = (t.title + ' ' + t.subtitle + ' ' + t.kind + ' ' + t.keywords + ' ' + CATS[t.cat]).toLowerCase();
      const ok = (libCat === 'all' || t.cat === libCat) && (!q || q.split(/\s+/).every(w => hay.includes(w)));
      el.hidden = !ok; if (ok) n++;
    });
    $('#lib-empty').hidden = n > 0;
  }
  $('#lib-q').addEventListener('input', filterLib);
  $('#lib-cats').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    libCat = b.dataset.cat;
    $$('#lib-cats .chip').forEach(c => c.classList.toggle('on', c === b));
    filterLib();
  });

  // ── 专题阅读 ──
  let reading = null;
  onShow.topic = id => {
    const t = byId[id];
    if (!t) { go('library'); return; }
    $('#tb-title').textContent = t.short;
    $('#tb-sub').textContent = t.kind;
    document.title = t.short + ' · 有机化学图解';
    if (reading === id) return;
    reading = id;
    $('#rd-title').textContent = t.title;
    $('#rd-meta').textContent = t.subtitle + ' · 核验 ' + t.checks;
    $('#rd-cdxml').hidden = !t.cdxml;
    $('#rd-studio').hidden = !t.spec;
    $('#rd-frame').srcdoc = t.html;
  };
  $('#rd-frame').addEventListener('load', () => {
    let doc;
    try { doc = $('#rd-frame').contentDocument; } catch (e) { return; }
    if (!doc) return;
    doc.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (href.startsWith('#') || a.hasAttribute('download') || /^(data|blob|javascript):/i.test(href)) return;
      e.preventDefault();
      if (/^https?:/i.test(href)) { openExternal(a.href); return; }
      const m = href.match(/([\w-]+)\/index\.html$/);
      go(m && byId[m[1]] ? 'topic/' + m[1] : 'library');
    }, true);
  });
  $('#rd-html').addEventListener('click', () => { const t = byId[reading]; if (t) download(t.id + '.html', 'text/html;charset=utf-8', t.html); });
  $('#rd-cdxml').addEventListener('click', () => { const t = byId[reading]; if (t && t.cdxml) download(t.id + '.cdxml', 'chemical/x-cdxml', t.cdxml); });
  $('#rd-studio').addEventListener('click', () => go('studio/' + reading));
  function stepTopic(d) {
    const ids = DATA.topics.map(t => t.id);
    const i = ids.indexOf(reading);
    go('topic/' + ids[(i + d + ids.length) % ids.length]);
  }
  $('#rd-prev').addEventListener('click', () => stepTopic(-1));
  $('#rd-next').addEventListener('click', () => stepTopic(1));

  // ── 分子工作台 ──
  const MEX = [['邻甲氧基苯甲酸', 'COc1ccccc1C(=O)O'], ['阿司匹林', 'CC(=O)Oc1ccccc1C(=O)O'], ['咖啡因', 'Cn1cnc2c1c(=O)n(C)c(=O)n2C'], ['巴豆醛', 'CC=CC=O'], ['硝基苯', '[O-][N+](=O)c1ccccc1'], ['乳酸', 'CC(O)C(=O)O'], ['叔丁基正离子', 'C[C+](C)C'], ['甲基自由基', '[CH3]'], ['吡啶', 'c1ccncc1'], ['四面体中间体', 'C[C:1]([OH:3])([O:2][H:9])[O+:4]([H:6])CC'], ['RuO₄', 'O=[Ru](=O)(=O)=O']];
  $('#m-ex').innerHTML = MEX.map((e, i) => '<button type="button" class="chip" data-i="' + i + '">' + esc(e[0]) + '</button>').join('');
  $('#m-ex').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const ex = MEX[+b.dataset.i];
    $('#m-smi').value = ex[1];
    $('#m-hl').value = /:\d/.test(ex[1]) ? '1:purple,4:teal' : '';
    runMol();
  });
  let mol = { svg: '', smi: '', a: null, d: null, tab: 'ir' };
  function highlights() {
    const o = {};
    $('#m-hl').value.split(',').forEach(p => { const a = p.trim().split(':'); if (a[0] && /^\d+$/.test(a[0])) o[+a[0]] = (a[1] || 'purple').trim(); });
    return o;
  }
  function runMol() {
    const s = $('#m-smi').value.trim();
    mol.smi = s;
    const st = $('#m-status');
    if (!s) { $('#m-svgbox').innerHTML = '<p class="err">输入一个 SMILES，例如 CCO。</p>'; st.className = 'status'; st.innerHTML = ''; $('#m-tiles').innerHTML = ''; $('#m-groups').innerHTML = ''; $('#m-tabbody').innerHTML = ''; mol.a = mol.d = null; mol.svg = ''; return; }
    try {
      const svg = L.renderMolecule(s, { bondLength: 38, highlight: highlights(), lonePairs: $('#m-lp').checked ? undefined : false, showMaps: $('#m-maps').checked });
      const a = L.analyze(s), d = L.descriptors(s);
      mol = Object.assign(mol, { svg: L.standaloneSVG(svg), a, d });
      $('#m-svgbox').innerHTML = svg;
      const errs = a.issues.filter(x => x.level === 'error');
      st.className = 'status ' + (errs.length ? 'bad' : 'ok');
      st.innerHTML = (errs.length ? I.x : I.check) + '<span>' + (errs.length ? esc(errs.map(x => x.msg).join('；')) : '每个原子的价层与形式电荷都自洽') + '</span>';
      const tiles = [['分子式', a.display], ['分子量', a.molecularWeight], ['单同位素质量', a.monoisotopicMass], ['不饱和度', a.unsaturation]];
      if (typeof a.ringsPlusPi === 'number' && a.ringsPlusPi !== a.unsaturation) tiles.push(['环 + π（按此画法）', a.ringsPlusPi]);
      tiles.push(['电子总数', a.electrons + (a.electrons % 2 ? ' · 奇' : ' · 偶')], ['Ertl TPSA', d.tpsa + ' Å²'], ['HBD / HBA', d.hbd + ' / ' + d.hba], ['Fsp³', d.fsp3], ['环 / 芳香环', d.ringCount + ' / ' + d.aromaticRingCount]);
      $('#m-tiles').innerHTML = tiles.map(t => '<div class="tile"><b>' + esc(t[0]) + '</b><span>' + esc(t[1]) + '</span></div>').join('') +
        (a.species.length > 1 ? '<div class="tile" style="grid-column:1/-1"><b>组分</b><span class="sm">' + esc(a.species.map(x => x.display).join(' + ')) + '</span></div>' : '');
      $('#m-groups').innerHTML = d.functionalGroups.length
        ? d.functionalGroups.map(g => '<span class="group" title="' + esc(g.en) + '"><b>' + esc(g.zh) + '</b><i>×' + g.count + '</i>' + (g.notes && g.notes.length ? '<i>' + esc(g.notes.join(' / ')) + '</i>' : '') + '</span>').join('')
        : '<span class="tiny">未检出含杂原子或多重键的官能团（饱和烃）。</span>';
      renderTab();
    } catch (e) {
      mol.svg = ''; mol.a = mol.d = null;
      $('#m-svgbox').innerHTML = '<p class="err">' + esc(errMsg(e)) + '</p>';
      st.className = 'status bad'; st.innerHTML = I.x + '<span>SMILES 无法解析</span>';
      $('#m-tiles').innerHTML = ''; $('#m-groups').innerHTML = ''; $('#m-tabbody').innerHTML = '';
    }
  }
  function renderTab() {
    const a = mol.a, d = mol.d, box = $('#m-tabbody'), note = $('#m-tabnote');
    $$('#m-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === mol.tab));
    if (!a || !d) { box.innerHTML = ''; note.textContent = ''; return; }
    note.textContent = '';
    if (mol.tab === 'ir') {
      note.textContent = d.irNote || '';
      box.innerHTML = d.irBands.length ? '<table class="data"><tr><th>波数 / cm⁻¹</th><th>归属</th><th>官能团</th><th>峰形与备注</th></tr>' + d.irBands.map(b => '<tr><td><code>' + esc(b.range) + '</code></td><td>' + esc(b.mode) + '</td><td>' + esc(b.group) + '</td><td>' + esc(b.shape + (b.note ? '（' + b.note + '）' : '')) + '</td></tr>').join('') + '</table>' : '<p class="empty">仅有饱和 C–H / C–C 骨架吸收（约 2850–2960 cm⁻¹）。</p>';
    } else if (mol.tab === 'pka') {
      note.textContent = d.pkaNote || '';
      box.innerHTML = d.pkaSites.length ? '<table class="data"><tr><th>类型</th><th>位点</th><th>水相参考 pKa</th><th>DMSO / 说明</th></tr>' + d.pkaSites.map(p => '<tr><td>' + (p.role === 'acid' ? '酸' : '碱') + '</td><td>' + esc(p.group) + '</td><td><code>' + esc(p.pkaWater || '—') + '</code></td><td>' + esc((p.pkaDmso ? p.pkaDmso + ' · ' : '') + (p.note || '')) + '</td></tr>').join('') + '</table>' : '<p class="empty">没有典型的弱酸或弱碱位点。</p>';
    } else if (mol.tab === 'atoms') {
      const hyb = d.hybridization || [];
      box.innerHTML = '<table class="data"><tr><th>#</th><th>元素</th><th>杂化</th><th>映射号</th><th>电荷</th><th>H</th><th>孤对</th><th>单电子</th><th>价层电子</th></tr>' + a.atoms.map((t, i) => '<tr><td>' + t.index + '</td><td><b>' + esc(t.el) + '</b></td><td>' + esc((hyb[i] && hyb[i].hybridization) || '—') + '</td><td>' + (t.map == null ? '' : t.map) + '</td><td>' + t.charge + '</td><td>' + t.h + '</td><td>' + (t.lonePairs == null ? '—' : t.lonePairs) + '</td><td>' + (t.unpaired || '') + '</td><td>' + (t.shellElectrons == null ? '—' : t.shellElectrons) + '</td></tr>').join('') + '</table>';
    } else {
      const sc = d.stereocenters || { chiralCandidates: [], ezCandidates: [] };
      const lip = d.lipinski || {};
      const lipTxt = typeof lip.violations === 'number' ? (lip.violations ? lip.violations + ' 项不符合' : '全部符合') : (lip.pass === false ? '不符合' : '符合');
      const rows = [['重原子数', d.heavyAtoms], ['可旋转键', d.rotatableBonds], ['sp³ 碳 / 碳总数', d.sp3Carbons + ' / ' + d.carbonCount], ['Lipinski 五规则', lipTxt], ['潜在手性碳', sc.chiralCandidates.length ? '#' + sc.chiralCandidates.join('、#') : '无'], ['潜在 E/Z 双键', sc.ezCandidates.length ? sc.ezCandidates.length + ' 处' : '无'], ['电子奇偶', a.electronParity || (a.electrons % 2 ? '奇' : '偶')]];
      box.innerHTML = '<table class="data">' + rows.map(r => '<tr><td style="width:220px;color:var(--ink-2)">' + esc(r[0]) + '</td><td><code>' + esc(r[1]) + '</code></td></tr>').join('') + '</table>' + ((a.notes || []).length ? '<ul class="issues" style="margin-top:14px">' + a.notes.map(n => '<li class="info">' + esc(n) + '</li>').join('') + '</ul>' : '');
    }
  }
  $('#m-tabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { mol.tab = b.dataset.tab; renderTab(); } });
  ['#m-smi', '#m-hl'].forEach(s => $(s).addEventListener('input', runMol));
  ['#m-lp', '#m-maps'].forEach(s => $(s).addEventListener('change', runMol));
  $('#m-svg').addEventListener('click', () => { if (mol.svg) download('structure.svg', 'image/svg+xml;charset=utf-8', mol.svg); });
  $('#m-copy').addEventListener('click', () => { if (mol.smi) copy(mol.smi, 'SMILES'); });
  $('#m-cdxml').addEventListener('click', () => {
    try { download(safeName(mol.a ? mol.a.formula : 'structure') + '.cdxml', 'chemical/x-cdxml', L.moleculeToCDXML(mol.smi, { lonePairs: $('#m-lp').checked ? undefined : false })); }
    catch (e) { toast(errMsg(e), 'bad'); }
  });
  let molDirty = true;
  onShow.molecule = () => { if (molDirty || mol.smi !== $('#m-smi').value.trim()) { molDirty = false; runMol(); } };

  // ── 反应与对比 ──
  const RX = [['Fischer 酯化', 'CC(=O)O.OCC>>CC(=O)OCC.O'], ['¹⁸O 示踪酯化', 'CC(=O)[18OH].OCC>>CC(=O)OCC.[18OH2]'], ['羟醛缩合', 'CC=O.CC=O>>CC=CC=O.O'], ['Diels–Alder', 'C=CC=C.C=CC=O>>O=CC1CC=CCC1'], ['烯烃 + HBr', 'C=CC.Br>>CC(Br)C'], ['苯溴代', 'c1ccccc1.BrBr>>Brc1ccccc1.Br'], ['漏写水（不守恒）', 'CC(=O)O.OCC>>CC(=O)OCC']];
  $('#r-ex').innerHTML = RX.map((e, i) => '<button type="button" class="chip" data-i="' + i + '">' + esc(e[0]) + '</button>').join('');
  $('#r-ex').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('#r-rx').value = RX[+b.dataset.i][1]; runRx(); } });
  function runRx() {
    const out = $('#r-out');
    const raw = $('#r-rx').value.trim();
    try {
      const r = L.checkReaction(raw);
      let vis = '';
      try {
        const p = L.parseReaction(raw);
        if (p.left && p.right) vis = '<div class="eq"><div>' + L.renderMolecule(p.left, { bondLength: 34 }) + '</div><div class="arr">' + I.longArrow + '</div><div>' + L.renderMolecule(p.right, { bondLength: 34 }) + '</div></div>';
      } catch (e2) { /* 只画能解析的 */ }
      const side = (h, s) => '<div class="side-' + h + '"><h4>' + (h === 'l' ? '反应物' : '产物') + '</h4><dl><dt>分子式</dt><dd>' + esc(s.formula) + '</dd><dt>电荷</dt><dd>' + esc(s.charge) + '</dd><dt>电子总数</dt><dd>' + esc(s.electrons) + '</dd></dl></div>';
      out.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:6px"><span class="badge ' + (r.balanced ? 'ok' : 'bad') + '">' + (r.balanced ? I.check + '守恒' : I.x + '不守恒') + '</span><span class="tiny">元素 · 同位素 · 电荷 · 电子 · 映射号</span></div>' + vis +
        '<div class="ledger" style="margin-top:10px">' + side('l', r.left) + '<div class="eqs">' + (r.balanced ? '=' : '≠') + '</div>' + side('r', r.right) + '</div>' +
        (r.issues.length ? '<ul class="issues" style="margin-top:14px">' + r.issues.map(x => '<li class="' + esc(x.level) + '">' + esc(x.msg) + '</li>').join('') + '</ul>' : '');
    } catch (e) { out.innerHTML = '<p class="err" style="color:var(--bad);margin:0">' + esc(errMsg(e)) + '</p>'; }
  }
  $('#r-rx').addEventListener('input', runRx);

  const CX = [['阿司匹林 vs 水杨酸', 'CC(=O)Oc1ccccc1C(=O)O', 'Oc1ccccc1C(=O)O'], ['乙醇 vs 甲醚', 'CCO', 'COC'], ['乙醇 vs 丙醇', 'CCO', 'CCCO'], ['吡啶两种写法', 'c1ccncc1', 'C1=CC=NC=C1']];
  $('#c-ex').innerHTML = CX.map((e, i) => '<button type="button" class="chip" data-i="' + i + '">' + esc(e[0]) + '</button>').join('');
  $('#c-ex').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { const x = CX[+b.dataset.i]; $('#c-a').value = x[1]; $('#c-b').value = x[2]; runCmp(); } });
  function gauge(v) {
    const r = 42, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, v));
    return '<svg viewBox="0 0 104 104" aria-hidden="true"><circle cx="52" cy="52" r="' + r + '" fill="none" stroke="var(--sunk)" stroke-width="10"/><circle cx="52" cy="52" r="' + r + '" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" stroke-dasharray="' + (c * f).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 52 52)"/></svg>';
  }
  function runCmp() {
    const A = $('#c-a').value.trim(), B = $('#c-b').value.trim(), out = $('#c-out');
    const fig = (el, s) => { try { el.innerHTML = L.renderMolecule(s, { bondLength: 34 }); } catch (e) { el.innerHTML = '<p class="err">' + esc(errMsg(e)) + '</p>'; } };
    fig($('#c-fa'), A); fig($('#c-fb'), B);
    try {
      const c = L.compareMolecules(A, B);
      const sign = v => (v >= 0 ? '+' : '') + v;
      const add = c.delta.addedGroups.map(g => '+' + g.zh + (g.delta > 1 ? '×' + g.delta : '')).join('、') || '无';
      const rem = c.delta.removedGroups.map(g => '−' + g.zh + (Math.abs(g.delta) > 1 ? '×' + Math.abs(g.delta) : '')).join('、') || '无';
      out.innerHTML = '<div style="display:grid;grid-template-columns:auto 1fr;gap:28px;align-items:center"><div class="gauge">' + gauge(c.tanimoto) + '<div><span class="tag">Tanimoto</span><div class="v">' + c.tanimoto + '</div><span class="badge neutral">' + esc(c.relationship) + '</span></div></div>' +
        '<div class="tiles"><div class="tile"><b>Δ 分子式</b><span>' + esc(c.delta.formulaDiff) + '</span></div><div class="tile"><b>Δ 分子量</b><span>' + sign(c.delta.mwDiff) + '</span></div><div class="tile"><b>Δ TPSA</b><span>' + sign(c.delta.tpsaDiff) + ' Å²</span></div><div class="tile"><b>Δ 不饱和度</b><span>' + sign(c.delta.unsaturationDiff) + '</span></div></div></div>' +
        '<ul class="issues" style="margin-top:16px"><li class="info">A（' + esc(c.a.display) + '）：' + esc(c.a.functionalGroups.join('、') || '无官能团') + '</li><li class="info">B（' + esc(c.b.display) + '）：' + esc(c.b.functionalGroups.join('、') || '无官能团') + '</li><li class="info">官能团变化：新增 ' + esc(add) + '；减少 ' + esc(rem) + '</li></ul>';
    } catch (e) { out.innerHTML = '<p style="color:var(--bad);margin:0">' + esc(errMsg(e)) + '</p>'; }
  }
  $('#c-a').addEventListener('input', runCmp);
  $('#c-b').addEventListener('input', runCmp);
  let rxDone = false;
  onShow.reaction = () => { if (!rxDone) { rxDone = true; runRx(); runCmp(); } };

  // ── 机理工作室 ──
  const samples = DATA.topics.filter(t => t.spec).map(t => ({ key: t.id, label: '专题 · ' + t.short, spec: t.spec })).concat(DATA.demos.map(d => ({ key: d.id, label: '示例 · ' + d.label, spec: d.spec })));
  $('#s-sample').innerHTML = '<option value="" disabled>载入示例…</option>' + samples.map(s => '<option value="' + esc(s.key) + '">' + esc(s.label) + '</option>').join('');
  const studio = { spec: null, report: null, i: 0, name: 'spec.json', loaded: false };
  function loadSpec(spec, name) {
    $('#s-spec').value = typeof spec === 'string' ? spec : JSON.stringify(spec, null, 2);
    studio.name = name || 'spec.json'; studio.i = 0;
    $('#s-pos').textContent = studio.name;
    runStudio();
  }
  $('#s-sample').addEventListener('change', e => { const s = samples.find(x => x.key === e.target.value); if (s) loadSpec(s.spec, s.key + '.json'); });
  $('#s-file').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => { $('#s-sample').value = ''; loadSpec(String(r.result), f.name); };
    r.readAsText(f); e.target.value = '';
  });
  function ring(ok, frac) {
    const r = 23, c = 2 * Math.PI * r;
    const col = ok ? 'var(--ok)' : 'var(--bad)';
    return '<svg class="ring" viewBox="0 0 56 56" aria-hidden="true"><circle cx="28" cy="28" r="' + r + '" fill="none" stroke="var(--sunk)" stroke-width="6"/><circle cx="28" cy="28" r="' + r + '" fill="none" stroke="' + col + '" stroke-width="6" stroke-linecap="round" stroke-dasharray="' + (c * frac).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 28 28)"/><text x="28" y="33" text-anchor="middle" font-size="15" font-weight="700" fill="' + col + '">' + (ok ? '✓' : '✕') + '</text></svg>';
  }
  function runStudio() {
    const v = $('#s-verdict');
    let spec;
    try { spec = JSON.parse($('#s-spec').value); }
    catch (e) {
      studio.spec = studio.report = null;
      v.innerHTML = ring(false, 0) + '<div><b>JSON 无法解析</b><span>' + esc(errMsg(e)) + '</span></div>';
      $('#s-strip').innerHTML = ''; $('#s-fig').innerHTML = '<p class="err">修正 JSON 后再核验。</p>'; $('#s-cap').textContent = ''; $('#s-species').innerHTML = ''; $('#s-checks').innerHTML = ''; $('#s-count').textContent = '';
      return;
    }
    let rep;
    try { rep = L.verifyMechanism(spec, { includeScene: true }); }
    catch (e) { rep = { ok: false, frames: [], checks: [{ ok: false, level: 'error', name: '规格错误', detail: errMsg(e), frame: null }], summary: { total: 1, passed: 0, errors: 1, warnings: 0 } }; }
    studio.spec = spec; studio.report = rep;
    const s = rep.summary;
    const can = rep.ok && rep.frames.length > 0;
    v.innerHTML = ring(rep.ok, s.total ? s.passed / s.total : 0) +
      '<div><b>' + (rep.ok ? '核验通过' : '核验未通过') + '</b><span>' + esc((spec.title || spec.id || '未命名机理')) + ' · ' + s.passed + '/' + s.total + ' 项 · ' + s.errors + ' 错误 · ' + s.warnings + ' 提醒</span></div>' +
      '<div class="acts"><button class="btn" type="button" id="s-dl-html"' + (can ? '' : ' disabled') + '>' + I.down + '离线页面</button><button class="btn" type="button" id="s-dl-cdx"' + (can ? '' : ' disabled') + '>' + I.down + 'ChemDraw</button><button class="btn" type="button" id="s-dl-svg"' + (rep.frames.length ? '' : ' disabled') + '>' + I.down + '本帧 SVG</button></div>';
    $('#s-dl-html').onclick = exportHtml;
    $('#s-dl-cdx').onclick = exportCdxml;
    $('#s-dl-svg').onclick = exportFrameSvg;
    studio.i = Math.min(studio.i, Math.max(0, rep.frames.length - 1));
    $('#s-strip').innerHTML = rep.frames.map((f, i) => {
      const bad = rep.checks.some(c => c.frame === i && !c.ok);
      return '<button type="button" role="tab" data-i="' + i + '" class="' + (bad ? 'bad' : '') + '" title="' + esc(f.title) + '"><i>' + (i + 1) + '</i><span>' + esc(f.title) + '</span></button>';
    }).join('');
    showFrame();
  }
  function showFrame() {
    const rep = studio.report;
    if (!rep) return;
    const n = rep.frames.length;
    $$('#s-strip button').forEach((b, i) => { b.classList.toggle('on', i === studio.i); b.setAttribute('aria-selected', i === studio.i); });
    const general = rep.checks.filter(c => c.frame == null && !c.ok);
    if (!n) {
      $('#s-fig').innerHTML = '<p class="err">没有可显示的帧。</p>'; $('#s-cap').textContent = ''; $('#s-species').innerHTML = '';
      $('#s-checks').innerHTML = general.map(c => '<li class="' + esc(c.level) + '"><span><b>' + esc(c.name) + '</b>：' + esc(c.detail) + '</span></li>').join('');
      $('#s-count').textContent = '';
      return;
    }
    const f = rep.frames[studio.i];
    $('#s-fig').innerHTML = f.svg && !f.error ? f.svg : '<p class="err">' + esc(f.error || '未绘制') + '</p>';
    $('#s-cap').textContent = ((studio.spec.frames && studio.spec.frames[studio.i]) || {}).caption || '';
    $('#s-species').innerHTML = (f.species || []).map(sp => '<span title="' + esc(sp.label) + '">' + esc(sp.id) + ' · ' + esc(sp.display) + '</span>').join('') + (f.hidden || []).map(h => '<span title="未画出，参与守恒">（' + esc(h.label || '未画出') + '）' + esc(h.display) + '</span>').join('');
    const mine = rep.checks.filter(c => c.frame === studio.i);
    const bad = mine.filter(c => !c.ok).concat(studio.i === 0 ? general : []);
    const shown = bad.length ? bad : mine.slice(0, 8);
    $('#s-count').textContent = mine.filter(c => c.ok).length + '/' + mine.length + ' 通过 · 帧 ' + (studio.i + 1) + ' / ' + n;
    $('#s-checks').innerHTML = shown.length ? shown.map(c => '<li class="' + (c.ok ? 'pass' : esc(c.level)) + '"><span><b>' + esc(c.name) + '</b>：' + esc(c.detail) + '</span></li>').join('') + (!bad.length && mine.length > shown.length ? '<li class="pass"><span>另有 ' + (mine.length - shown.length) + ' 项通过</span></li>' : '') : '<li class="info"><span>本帧没有单独的核验项。</span></li>';
  }
  $('#s-strip').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { studio.i = +b.dataset.i; showFrame(); } });
  function exportHtml() {
    const { spec, report } = studio;
    if (!spec || !report || !report.ok) return;
    let cdxml;
    try { cdxml = L.mechanismToCDXML(spec, { report }).cdxml; } catch (e) { cdxml = undefined; }
    try { download(safeName(spec.id) + '.html', 'text/html;charset=utf-8', L.buildPage(spec, { report, cdxml })); }
    catch (e) { toast(errMsg(e), 'bad'); }
  }
  function exportCdxml() {
    const { spec, report } = studio;
    if (!spec || !report) return;
    try { download(safeName(spec.id) + '.cdxml', 'chemical/x-cdxml', L.mechanismToCDXML(spec, { report }).cdxml); }
    catch (e) { toast(errMsg(e), 'bad'); }
  }
  function exportFrameSvg() {
    const f = studio.report && studio.report.frames[studio.i];
    if (f && f.svg) download(safeName(studio.spec.id) + '-frame-' + (studio.i + 1) + '.svg', 'image/svg+xml;charset=utf-8', L.standaloneSVG(f.svg));
  }
  $('#s-run').addEventListener('click', runStudio);
  let typing = null;
  $('#s-spec').addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(runStudio, 450); });
  $('#s-spec').addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); runStudio(); return; }
    if (e.key === 'Tab' && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      const ta = e.target, s = ta.selectionStart;
      ta.setRangeText('  ', s, ta.selectionEnd, 'end');
    }
  });
  onShow.studio = arg => {
    if (arg && byId[arg] && byId[arg].spec) { $('#s-sample').value = arg; loadSpec(byId[arg].spec, arg + '.json'); return; }
    if (!studio.loaded) { studio.loaded = true; $('#s-sample').value = DATA.stageTopic; loadSpec(byId[DATA.stageTopic].spec, DATA.stageTopic + '.json'); }
  };

  // ── 命令面板 ──
  const PAL = [].concat(
    [['home', '概览', I.home], ['library', '机理专题', I.hex], ['molecule', '分子工作台', I.atom], ['reaction', '反应与对比', I.rxn], ['studio', '机理工作室', I.arrow], ['about', '关于与许可', I.info]].map(v => ({ group: '前往', label: v[1], icon: v[2], kw: v[0], run: () => go(v[0]) })),
    DATA.topics.map(t => ({ group: '专题', label: t.title, hint: t.short, icon: I.hex, kw: t.subtitle + ' ' + t.keywords + ' ' + t.kind, run: () => go('topic/' + t.id) })),
    MEX.map(e => ({ group: '示例分子', label: e[0], hint: e[1], icon: I.atom, kw: e[1], run: () => { $('#m-smi').value = e[1]; $('#m-hl').value = /:\d/.test(e[1]) ? '1:purple,4:teal' : ''; molDirty = true; go('molecule'); } })),
    samples.map(s => ({ group: '在工作室打开', label: s.label, icon: I.arrow, kw: s.key, run: () => { go('studio'); $('#s-sample').value = s.key; loadSpec(s.spec, s.key + '.json'); } }))
  );
  let palSel = 0, palItems = [];
  function openPalette() {
    $('#palette').hidden = false;
    $('#pal-q').value = '';
    renderPalette();
    setTimeout(() => $('#pal-q').focus(), 0);
  }
  function closePalette() { $('#palette').hidden = true; }
  function renderPalette() {
    const q = $('#pal-q').value.trim().toLowerCase();
    palItems = PAL.filter(p => !q || q.split(/\s+/).every(w => (p.label + ' ' + (p.hint || '') + ' ' + (p.kw || '') + ' ' + p.group).toLowerCase().includes(w))).slice(0, 40);
    palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
    if (!q) palSel = 0;
    let html = '', last = '';
    palItems.forEach((p, i) => {
      if (p.group !== last) { html += '<div class="pal-h">' + esc(p.group) + '</div>'; last = p.group; }
      html += '<button type="button" class="pal-item' + (i === palSel ? ' on' : '') + '" data-i="' + i + '" role="option" aria-selected="' + (i === palSel) + '">' + p.icon + '<span>' + esc(p.label) + '</span>' + (p.hint ? '<small>' + esc(p.hint) + '</small>' : '') + '</button>';
    });
    $('#pal-list').innerHTML = html || '<p class="empty">没有结果</p>';
    const on = $('#pal-list .on'); if (on) on.scrollIntoView({ block: 'nearest' });
  }
  $('#pal-q').addEventListener('input', () => { palSel = 0; renderPalette(); });
  $('#pal-q').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); palSel = (palSel + (e.key === 'ArrowDown' ? 1 : -1) + palItems.length) % Math.max(1, palItems.length); renderPalette(); }
    else if (e.key === 'Enter') { e.preventDefault(); const p = palItems[palSel]; if (p) { closePalette(); p.run(); } }
    else if (e.key === 'Escape') closePalette();
  });
  $('#pal-list').addEventListener('click', e => { const b = e.target.closest('.pal-item'); if (b) { closePalette(); palItems[+b.dataset.i].run(); } });
  $('#palette').addEventListener('mousedown', e => { if (e.target.id === 'palette') closePalette(); });

  document.addEventListener('keydown', e => {
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if ($('#palette').hidden) openPalette(); else closePalette(); return; }
    if (e.key === 'Escape' && !$('#palette').hidden) { closePalette(); return; }
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (current === 'studio' && studio.report && studio.report.frames.length && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      studio.i = (studio.i + (e.key === 'ArrowRight' ? 1 : -1) + studio.report.frames.length) % studio.report.frames.length;
      showFrame();
    }
  });

  // ── 给 macOS 外壳调用 ──
  window.OCG = {
    go,
    palette: openPalette,
    toast,
    openSpec(text, name) { go('studio'); studio.loaded = true; $('#s-sample').value = ''; loadSpec(text, name); },
    saved(name) { toast('已保存 ' + name); },
  };

  route();
  const idle = window.requestIdleCallback || (f => setTimeout(f, 60));
  idle(buildStage);
})();
