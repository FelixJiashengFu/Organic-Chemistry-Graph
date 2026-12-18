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
  const TITLES = { home: ['概览', ''], library: ['机理专题', DATA.topics.length + ' 个专题'], topic: ['专题', ''], molecule: ['分子工作台', 'SMILES · 电子账 · 描述符'], reaction: ['反应与对比', '守恒 · 相似度'], studio: ['机理工作室', '核验 · 导出'], settings: ['联网与模型', '默认离线 · 手动开启'], about: ['关于与许可', 'v' + DATA.version] };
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
  ].map((s, i) => '<div class="stat"' + (i === 3 ? ' id="stat-net"' : '') + '><b>' + s[0] + '<small>' + s[1] + '</small></b><span>' + s[2] + '</span></div>').join('');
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
      renderPc();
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
    syncExplain();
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

  // ── 联网与模型（默认关闭）──
  // 网页版：只有化学数据库查询，直接 fetch。macOS App：一律经原生通道 ocgNet（地址白名单、钥匙串里的密钥）。
  const O = window.OCGOnline;
  const NET = MAC && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ocgNet;
  const native = (op, args) => NET.postMessage(Object.assign({ op }, args || {}));
  const net = {
    cfg: { lookups: false, ai: false, provider: 'anthropic', anthropic: { baseURL: O.PROVIDERS.anthropic.baseURL, model: O.PROVIDERS.anthropic.model }, openai: { baseURL: '', model: '' } },
    keys: { anthropic: { saved: false, ok: false, host: '' }, openai: { saved: false, ok: false, host: '' } },
    models: { anthropic: O.CLAUDE_MODELS.slice(), openai: [] },
    count: 0,
  };
  const cur = () => net.cfg[net.cfg.provider];
  const netOn = () => net.cfg.lookups || !!(NET && net.cfg.ai);
  function aiReady() {
    if (!NET || !net.cfg.ai) return false;
    const c = cur();
    if (!c.baseURL || !c.model) return false;
    return !!net.keys[net.cfg.provider].ok || (net.cfg.provider === 'openai' && O.isLocalURL(c.baseURL));
  }
  function aiMissing() {
    if (!NET) return '只有 macOS App 提供';
    if (!net.cfg.ai) return '开关没有打开';
    const c = cur();
    if (!c.baseURL) return '缺接口地址';
    if (!c.model) return '缺模型名';
    return '缺密钥';
  }
  function applyState(st) {
    if (!st) return;
    net.cfg = { lookups: !!st.lookups, ai: !!st.ai, provider: st.provider === 'openai' ? 'openai' : 'anthropic', anthropic: Object.assign({}, st.anthropic), openai: Object.assign({}, st.openai) };
    if (st.keys) net.keys = st.keys;
  }
  async function loadNet() {
    if (NET) { try { applyState(await native('config.get')); } catch (e) { toast('读取联网设置失败：' + errMsg(e), 'bad'); } }
    else { try { net.cfg.lookups = !!JSON.parse(localStorage.getItem('ocg.online') || '{}').lookups; } catch (e) { /* 本地存储不可用 */ } }
    renderNet();
  }
  async function saveNet() {
    try {
      if (NET) applyState(await native('config.set', { config: net.cfg }));
      else localStorage.setItem('ocg.online', JSON.stringify({ lookups: net.cfg.lookups }));
    } catch (e) {
      toast(errMsg(e), 'bad');
      if (NET) { try { applyState(await native('config.get')); } catch (e2) { /* 保持界面状态 */ } }
    }
    renderNet();
  }
  function netErr(e) {
    const m = errMsg(e);
    return /Failed to fetch|NetworkError|Load failed/i.test(m) ? '网络不通，或请求被浏览器拦截' : m;
  }
  function renderNetStat() {
    const el = $('#stat-net');
    if (el) el.innerHTML = '<b>' + net.count + '<small></small></b><span>' + (netOn() ? '个网络请求：本次会话（联网功能已打开）' : '个网络请求：完全离线') + '</span>';
  }
  function fillModels() {
    const list = net.models[net.cfg.provider] || [];
    $('#set-models').innerHTML = list.map(m => '<option value="' + esc(m) + '"></option>').join('');
  }
  function renderNet() {
    const c = net.cfg, aiOn = !!(NET && c.ai), ep = cur();
    $('#set-lk').checked = c.lookups; $('#set-lk-card').classList.toggle('on', c.lookups);
    $('#set-ai').checked = aiOn; $('#set-ai').disabled = !NET; $('#set-ai-card').classList.toggle('on', aiOn);
    $('#set-ai-body').hidden = !NET; $('#set-ai-web').hidden = !!NET;
    $$('#set-prov button').forEach(b => { const on = b.dataset.p === c.provider; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); });
    $('#set-presets').hidden = c.provider !== 'openai';
    $$('#set-presets button').forEach(b => b.classList.toggle('on', O.PRESETS[+b.dataset.i].baseURL === ep.baseURL));
    if (document.activeElement !== $('#set-base')) $('#set-base').value = ep.baseURL || '';
    if (document.activeElement !== $('#set-model')) $('#set-model').value = ep.model || '';
    $('#set-base').placeholder = c.provider === 'openai' ? 'https://api.example.com/v1（或点上面的服务商）' : 'https://api.anthropic.com';
    $('#set-model').placeholder = c.provider === 'openai' ? '点「测试连接」列出可用模型' : 'claude-opus-5-5';
    fillModels();
    const k = net.keys[c.provider] || {}, local = c.provider === 'openai' && O.isLocalURL(ep.baseURL), st = $('#set-key-st');
    if (k.ok) { st.className = 'key-st ok'; st.textContent = '密钥在钥匙串里 · 绑定 ' + k.host; }
    else if (k.saved) { st.className = 'key-st warn'; st.textContent = '钥匙串里的密钥绑定的是 ' + k.host + '，与当前地址不同，请重新保存'; }
    else if (local) { st.className = 'key-st ok'; st.textContent = '本机服务，可以不填密钥'; }
    else { st.className = 'key-st'; st.textContent = '还没有保存密钥'; }
    $('#set-key-del').disabled = !k.saved;
    // 打开后才出现的入口
    $('#m-lk').hidden = !c.lookups; $('#m-pc').hidden = !c.lookups;
    const ready = aiReady();
    $('#s-ai').hidden = !ready;
    $('#s-ai-model').textContent = ready ? ep.model : '';
    if (!ready && !draft.busy) $('#s-ai-run').hidden = true;
    syncExplain();
    $('#nav-net').hidden = !netOn();
    $('#foot-pulse').classList.toggle('online', netOn());
    $('#foot-txt').textContent = netOn() ? '联网功能已打开' : '离线运行';
    renderNetStat();
  }

  async function netFetch(req) {
    net.count++; renderNetStat();
    if (NET) return native('fetch', req);
    const r = await fetch(req.url, req.method === 'POST' ? { method: 'POST', body: new URLSearchParams(req.form) } : {});
    return { status: r.status, body: await r.text() };
  }
  // 模型请求：原生代码把流式回复按行送回（OCGOnline._chunk），结束时 postMessage 的回复里带上最后一批
  let aiSeq = 0;
  const aiStreams = new Map();
  O._chunk = (id, lines) => { const f = aiStreams.get(id); if (f) lines.forEach(f); };
  async function aiCall(kind, req, onLine, ctl) {
    const id = 'a' + (++aiSeq) + Date.now().toString(36);
    if (ctl) ctl.id = id;
    const sink = onLine || (() => {});
    aiStreams.set(id, sink);
    net.count++; renderNetStat();
    try {
      const r = await native('ai', { id, kind, body: req ? JSON.stringify(req.body) : '', beta: (req && req.beta) || '' });
      (r.lines || []).forEach(sink);
      return r;
    } finally { aiStreams.delete(id); }
  }
  function sumUsage(acc, u) {
    if (!u) return acc;
    acc.in += (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.prompt_tokens || 0);
    acc.cached += u.cache_read_input_tokens || 0;
    acc.out += (u.output_tokens || 0) + (u.completion_tokens || 0);
    return acc;
  }
  // 一次单轮对话，流式读完。ctl.onDelta(kind, state) 给界面看进度；ctl.id 用来停止
  async function chat(o, ctl) {
    const p = net.cfg.provider, cfg = Object.assign({}, cur());
    let req = O.chatRequest(p, cfg, o);
    for (let attempt = 0; ; attempt++) {
      const parser = O.streamParser(p);
      const r = await aiCall('chat', req, line => { const k = parser.push(line); if (k && ctl.onDelta) ctl.onDelta(k, parser.state); }, ctl);
      if (r.cancelled || ctl.stopped) { const e = new Error('已停止'); e.cancelled = true; throw e; }
      if (r.status !== 200) {
        // 有的兼容服务不认 max_tokens：去掉上限再试一次
        if (attempt === 0 && p === 'openai' && r.status === 400 && /max_(completion_)?tokens/i.test(r.body || '')) { req = O.chatRequest(p, cfg, Object.assign({}, o, { noLimit: true })); continue; }
        throw new Error(O.httpError(r.status, r.body));
      }
      const st = parser.finish();
      if (st.error) throw new Error('模型服务报错：' + (st.error.message || st.error.type || '未知错误'));
      if (st.stop === 'refusal') st.refusal = O.refusalText(st);
      if (st.stop === 'empty') throw new Error('模型没有返回内容');
      return st;
    }
  }

  // 设置页
  $('#set-presets').innerHTML = O.PRESETS.map((p, i) => '<button type="button" class="chip" data-i="' + i + '">' + esc(p.label) + '</button>').join('');
  $('#set-lk').addEventListener('change', e => { net.cfg.lookups = e.target.checked; saveNet(); });
  $('#set-ai').addEventListener('change', e => { net.cfg.ai = e.target.checked; saveNet(); });
  $('#set-prov').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.dataset.p === net.cfg.provider) return;
    net.cfg.provider = b.dataset.p; $('#set-test-st').textContent = ''; $('#set-key').value = '';
    saveNet();
  });
  $('#set-presets').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const p = O.PRESETS[+b.dataset.i];
    if (net.cfg.openai.baseURL !== p.baseURL) { net.cfg.openai = { baseURL: p.baseURL, model: '' }; net.models.openai = []; }
    $('#set-test-st').textContent = O.isLocalURL(p.baseURL) ? '本机服务：先在终端里运行它，再点「测试连接」' : '填好密钥后点「测试连接」，会列出可用模型';
    $('#set-test-st').className = 'tiny';
    saveNet();
  });
  // 地址与模型：离开输入框时校验并保存
  async function flushFields() {
    const base = O.validBaseURL($('#set-base').value), model = $('#set-model').value.trim(), ep = cur();
    if (base === null) { throw new Error('接口地址要用 https；只有本机（localhost）可以用 http'); }
    if (base === ep.baseURL && model === ep.model) return;
    ep.baseURL = base; ep.model = model;
    if (NET) applyState(await native('config.set', { config: net.cfg }));
    renderNet();
  }
  ['#set-base', '#set-model'].forEach(s => $(s).addEventListener('change', () => { flushFields().catch(e => { toast(errMsg(e), 'bad'); renderNet(); }); }));
  $('#set-key-save').addEventListener('click', async () => {
    const k = $('#set-key').value.trim();
    if (!k) { $('#set-key').focus(); return; }
    try {
      await flushFields();
      applyState(await native('key.set', { provider: net.cfg.provider, key: k }));
      $('#set-key').value = '';
      toast('密钥已存入钥匙串');
    } catch (e) { toast(errMsg(e), 'bad'); }
    renderNet();
  });
  $('#set-key').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('#set-key-save').click(); } });
  $('#set-key-del').addEventListener('click', async () => {
    if (!confirm('从钥匙串删除这个密钥？')) return;
    try { applyState(await native('key.delete', { provider: net.cfg.provider })); toast('已删除密钥'); } catch (e) { toast(errMsg(e), 'bad'); }
    renderNet();
  });
  $('#set-test').addEventListener('click', async () => {
    const out = $('#set-test-st'), btn = $('#set-test');
    out.className = 'tiny'; out.textContent = '连接中…'; btn.disabled = true;
    try {
      await flushFields();
      if (!net.cfg.ai) throw new Error('先打开上面的「模型 API」开关');
      if (!cur().baseURL) throw new Error('先填接口地址');
      const p = net.cfg.provider, r = await aiCall('models', null);
      if (r.status === 200) {
        const ids = O.modelList(p, r);
        if (ids.length) net.models[p] = p === 'anthropic' ? Array.from(new Set(O.CLAUDE_MODELS.concat(ids))) : ids;
        if (!cur().model && ids.length) { cur().model = ids.includes(O.PROVIDERS.anthropic.model) ? O.PROVIDERS.anthropic.model : ids[0]; await saveNet(); }
        out.className = 'tiny ok'; out.textContent = '连接成功' + (ids.length ? ' · ' + ids.length + ' 个可用模型' : '');
      } else if ((r.status === 404 || r.status === 405) && cur().model) {
        // 没有“列模型”接口：发一条极短的对话试试
        const st = await chat({ system: '只回复 OK。', user: 'ping', effort: 'low', maxTokens: 64 }, {});
        out.className = 'tiny ok'; out.textContent = '连接成功 · ' + (st.model || cur().model);
      } else throw new Error(O.httpError(r.status, r.body));
      fillModels();
    } catch (e) { out.className = 'tiny bad'; out.textContent = errMsg(e); }
    finally { btn.disabled = false; renderNet(); }
  });
  onShow.settings = () => renderNet();

  // 分子工作台：按名称查结构、PubChem 核对
  let pc = { smi: '', data: undefined };
  function renderPc() {
    const box = $('#m-pc-body');
    if (!box || pc.data === undefined || pc.smi !== mol.smi || !mol.a) { if (box) box.innerHTML = '<p class="tiny" style="margin:8px 0 0">用 PubChem 的记录核对本地算出的分子式、分子量与描述符。</p>'; return; }
    const d = pc.data, a = mol.a, ds = mol.d;
    if (!d) { box.innerHTML = '<p class="tiny" style="margin:10px 0 0">PubChem 里没有这个结构（离子、反应中间体或新化合物常查不到）。</p>'; return; }
    const tag = (ok, t) => '<span class="m ' + (ok == null ? 'neutral' : ok ? 'ok' : 'bad') + '">' + esc(t) + '</span>';
    const fOk = O.sameFormula(d.formula, a.formula);
    const dmw = d.mw != null ? Math.abs(d.mw - a.molecularWeight) : null;
    const rows = [
      ['分子式', '<code>' + esc(d.formula) + '</code>' + tag(fOk, fOk ? '一致' : '本地 ' + a.formula)],
      ['分子量', '<code>' + esc(d.mw) + '</code>' + (dmw == null ? '' : tag(dmw < 0.05, dmw < 0.05 ? '一致' : 'Δ ' + dmw.toFixed(2)))],
      ['TPSA', '<code>' + esc(d.tpsa == null ? '—' : d.tpsa + ' Å²') + '</code>' + tag(null, '本地 ' + ds.tpsa)],
      ['HBD / HBA', '<code>' + esc(d.hbd + ' / ' + d.hba) + '</code>' + tag(null, '本地 ' + ds.hbd + ' / ' + ds.hba)],
      ['XLogP', '<code>' + esc(d.xlogp == null ? '—' : d.xlogp) + '</code>'],
      ['InChIKey', '<code>' + esc(d.inchiKey) + '</code>'],
    ];
    box.innerHTML = '<p class="pc-name"><a href="' + esc(d.url) + '">CID ' + esc(d.cid) + '</a> · ' + esc(d.name || '没有 IUPAC 名') + '</p><table>' + rows.map(r => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('') + '</table><p class="tiny" style="margin:8px 0 0">TPSA 与氢键计数的算法不同，数值略有出入属正常。</p>';
  }
  $('#m-pc-go').addEventListener('click', async () => {
    if (!mol.smi || !mol.a) { toast('先输入一个能解析的 SMILES', 'bad'); return; }
    const btn = $('#m-pc-go'), s = mol.smi;
    btn.disabled = true; $('#m-pc-body').innerHTML = '<p class="tiny" style="margin:10px 0 0">正在查询 PubChem…</p>';
    try { const d = O.parsePubchem(await netFetch(O.pubchemSmilesRequest(s))); pc = { smi: s, data: d }; renderPc(); }
    catch (e) { $('#m-pc-body').innerHTML = '<p class="tiny bad" style="margin:10px 0 0">' + esc(netErr(e)) + '</p>'; }
    finally { btn.disabled = false; }
  });
  $('#m-lk').addEventListener('submit', async e => {
    e.preventDefault();
    const name = $('#m-name').value.trim(), btn = $('#m-name-go');
    if (!name) { $('#m-name').focus(); return; }
    btn.disabled = true; btn.textContent = '查找中…';
    try {
      const r = await O.nameToStructure(name, netFetch);
      if (!r || !r.smiles) { toast('没找到「' + name + '」，试试英文名或 IUPAC 名', 'bad'); return; }
      $('#m-smi').value = r.smiles; $('#m-hl').value = '';
      if (r.source === 'PubChem') pc = { smi: r.smiles, data: r };
      runMol();
      toast(r.source + ' 找到了：' + r.smiles);
    } catch (err) { toast(netErr(err), 'bad'); }
    finally { btn.disabled = false; btn.textContent = '查找'; }
  });

  // 机理工作室：AI 起草（起草 → 引擎核验 → 把失败项交回模型修改）
  const draft = { busy: false, ctl: null };
  const fmtK = n => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);
  const fmtT = ms => { const s = Math.round(ms / 1000); return s >= 60 ? Math.floor(s / 60) + ' 分 ' + (s % 60) + ' 秒' : s + ' 秒'; };
  function logRow(cls, html, li) {
    li = li || $('#s-ai-log').appendChild(document.createElement('li'));
    li.className = cls;
    li.innerHTML = (cls === 'meta' ? '' : '<i>' + (cls === 'ok' ? '✓' : cls === 'bad' ? '✕' : cls === 'warn' ? '!' : '') + '</i>') + html;
    return li;
  }
  function setDraftBusy(on) {
    draft.busy = on;
    $('#s-ai-go').hidden = on; $('#s-ai-stop').hidden = !on; $('#s-ai-task').disabled = on;
  }
  $('#s-ai').addEventListener('submit', async e => {
    e.preventDefault();
    const task = $('#s-ai-task').value.trim();
    if (draft.busy) return;
    if (!task) { $('#s-ai-task').focus(); return; }
    if (!aiReady()) { toast('模型 API 还没设置好：' + aiMissing(), 'bad'); go('settings'); return; }
    const ctl = draft.ctl = { id: null, stopped: false };
    setDraftBusy(true);
    $('#s-ai-log').innerHTML = ''; $('#s-ai-think').textContent = ''; $('#s-ai-run').hidden = false;
    const t0 = Date.now(), usage = { in: 0, out: 0, cached: 0 }, models = new Set();
    const system = O.draftSystem(DATA.aiGuide, [DATA.demos[0].spec].concat(byId['fischer-esterification'] && byId['fischer-esterification'].spec ? [byId['fischer-esterification'].spec] : []));
    let row = null, fellBack = false;
    const head = r => '<b>第 ' + r + ' 轮</b>';
    try {
      const res = await O.draftLoop({
        task, rounds: 3,
        verify: spec => L.verifyMechanism(spec, { includeScene: true }),
        ask: async (user, r) => {
          ctl.onDelta = (k, st) => {
            if (k === 'thinking') $('#s-ai-think').textContent = st.thinking.slice(-280).replace(/\s+/g, ' ');
            else if (k === 'text' && row) logRow('run', head(r) + '<span>正在写规格 · ' + fmtK(st.text.length) + ' 字</span>', row);
            else if (k === 'fallback') fellBack = true;
          };
          const st = await chat({ system, user, effort: 'high', maxTokens: 32000 }, ctl);
          sumUsage(usage, st.usage); if (st.model) models.add(st.model); if (st.fallback) fellBack = true;
          $('#s-ai-think').textContent = '';
          return st;
        },
        onEvent: ev => {
          if (ev.type === 'round') row = logRow('run', head(ev.round) + '<span>' + (ev.fixing ? '把核验报告交回模型修改…' : '起草规格…') + '</span>');
          else if (ev.type === 'parse-error') logRow('warn', head(ev.round) + '<span>' + (ev.truncated ? '回复被截断，' : '') + '没解析出规格 JSON（' + esc(ev.error) + '）</span>', row);
          else if (ev.type === 'verified') {
            const s = ev.report.summary;
            logRow(ev.report.ok ? 'ok' : 'bad', head(ev.round) + '<span>核验 ' + s.passed + '/' + s.total + (ev.report.ok ? ' · 全部通过' : ' · ' + s.errors + ' 处错误') + '</span>', row);
            $('#s-sample').value = ''; studio.loaded = true;
            loadSpec(ev.text, safeName(ev.spec.id || 'ai-draft') + '.json');
          }
        },
      });
      if (res.ok) { logRow('ok', '<b>完成</b><span>规格核验通过，已载入编辑器，可以直接导出。</span>'); toast('AI 起草的规格核验通过'); }
      else if (res.spec) logRow('warn', '<b>还差一点</b><span>三轮后仍有 ' + res.report.summary.errors + ' 处错误。可以手动改，或把描述写得更具体后再试。</span>');
      else logRow('bad', '<b>失败</b><span>没拿到可用的规格。</span>');
    } catch (err) {
      const msg = err.cancelled ? '已停止' : errMsg(err);
      if (row && row.className === 'run') logRow(err.cancelled ? 'warn' : 'bad', '<b>' + (err.cancelled ? '已停止' : '出错') + '</b><span>' + esc(msg) + '</span>', row);
      else logRow(err.cancelled ? 'warn' : 'bad', '<b>' + (err.cancelled ? '已停止' : '出错') + '</b><span>' + esc(msg) + '</span>');
    } finally {
      setDraftBusy(false);
      $('#s-ai-think').textContent = '';
      const tokens = usage.in || usage.out ? ' · 输入 ' + fmtK(usage.in) + (usage.cached ? '（缓存 ' + fmtK(usage.cached) + '）' : '') + ' / 输出 ' + fmtK(usage.out) + ' tokens' : '';
      logRow('meta', esc('用时 ' + fmtT(Date.now() - t0) + tokens + ' · ' + (Array.from(models).join('、') || cur().model) + (fellBack ? ' · 部分由后备模型完成' : '')));
    }
  });
  $('#s-ai-stop').addEventListener('click', () => {
    const c = draft.ctl; if (!c) return;
    c.stopped = true;
    if (c.id) native('ai.cancel', { id: c.id }).catch(() => {});
  });

  // 机理工作室：讲解当前这一步
  const explain = { busy: false, cache: new Map() };
  function explainKey() {
    const f = studio.spec && studio.spec.frames;
    return f ? JSON.stringify([studio.spec.title, f[studio.i], f[studio.i + 1] || null, net.cfg.provider, cur().model]) : '';
  }
  function syncExplain() {
    const ok = aiReady() && studio.report && studio.report.frames.length > 0;
    $('#s-ex').hidden = !ok;
    if (!ok || explain.busy) return;
    const hit = explain.cache.get(explainKey()), box = $('#s-ex-body');
    box.hidden = !hit; box.innerHTML = hit || '';
  }
  $('#s-ex-go').addEventListener('click', async () => {
    if (explain.busy || !studio.spec || !studio.report) return;
    const key = explainKey(), i = studio.i, spec = studio.spec, rep = studio.report, btn = $('#s-ex-go'), box = $('#s-ex-body');
    explain.busy = true; btn.disabled = true;
    box.hidden = false; box.innerHTML = '<p class="tiny" style="margin:0">正在请模型讲解第 ' + (i + 1) + ' 帧…</p>';
    try {
      const st = await chat({ system: O.EXPLAIN_SYSTEM, user: O.explainUser(spec, rep, i), effort: 'medium', maxTokens: 8000 }, {
        onDelta: (k, s) => { if (k === 'text' && explainKey() === key) box.innerHTML = O.miniMarkdown(s.text, esc); },
      });
      if (st.refusal) throw new Error(st.refusal);
      const html = O.miniMarkdown(st.text, esc) + '<span class="tiny">' + esc((st.model || cur().model) + ' · 模型生成，仅供参考' + (st.stop === 'length' ? ' · 回复被截断' : '')) + '</span>';
      explain.cache.set(key, html);
      if (explainKey() === key) box.innerHTML = html;
    } catch (e) {
      if (explainKey() === key) box.innerHTML = '<p style="margin:0;color:var(--bad)">' + esc(errMsg(e)) + '</p>';
    } finally { explain.busy = false; btn.disabled = false; }
  });

  // ── 命令面板 ──
  const PAL = [].concat(
    [['home', '概览', I.home], ['library', '机理专题', I.hex], ['molecule', '分子工作台', I.atom], ['reaction', '反应与对比', I.rxn], ['studio', '机理工作室', I.arrow], ['settings', '联网与模型', I.globe], ['about', '关于与许可', I.info]].map(v => ({ group: '前往', label: v[1], icon: v[2], kw: v[0], run: () => go(v[0]) })),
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

  renderNet();
  loadNet();
  route();
  const idle = window.requestIdleCallback || (f => setTimeout(f, 60));
  idle(buildStage);
})();
