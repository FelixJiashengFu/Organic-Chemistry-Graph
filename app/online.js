// 联网功能（默认关闭）：化学数据库查询（OPSIN、PubChem）与模型 API（Claude / OpenAI 兼容接口）。
// 这里只放与界面无关、能在 Node 里测试的部分：拼请求、解析回复、起草 → 核验 → 修改的循环。
// 真正发请求的是 app.js 传进来的 transport：macOS App 走原生代码（密钥在钥匙串里，页面拿不到），网页版只能查数据库。
(function (root) {
  'use strict';

  // 给用户和模型看的文字按界面语言取：setLang('en') 之后用英文版（默认中文）
  let LANG = 'zh';
  const pick = (zh, en) => (LANG === 'en' ? en : zh);
  function setLang(l) { LANG = l === 'en' ? 'en' : 'zh'; }

  const OPSIN = 'https://www.ebi.ac.uk/opsin/ws';
  const PUBCHEM = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug';
  const FIELDS = 'IUPACName,MolecularFormula,MolecularWeight,SMILES,ConnectivitySMILES,InChIKey,XLogP,TPSA,HBondDonorCount,HBondAcceptorCount';

  // ── 化学数据库 ──
  function opsinRequest(name) {
    return { url: OPSIN + '/' + encodeURIComponent(String(name).trim()) + '.json', method: 'GET' };
  }
  function pubchemNameRequest(name) {
    return { url: PUBCHEM + '/compound/name/' + encodeURIComponent(String(name).trim()) + '/property/' + FIELDS + '/JSON', method: 'GET' };
  }
  // SMILES 走表单 POST：SMILES 里的 / # + 放进 URL 路径会出错；这种“简单请求”也不触发 CORS 预检
  function pubchemSmilesRequest(smiles) {
    return { url: PUBCHEM + '/compound/smiles/property/' + FIELDS + '/JSON', method: 'POST', form: { smiles: stripMaps(smiles) } };
  }
  // [C:1] → [C]：方括号原子本来就写明了氢数，去掉映射号不改分子
  function stripMaps(smiles) { return String(smiles).trim().replace(/:\d+\]/g, ']'); }

  function json(body) { try { return JSON.parse(body); } catch (e) { return null; } }

  function parseOpsin(res) {
    const j = json(res.body);
    if (res.status === 200 && j && j.status === 'SUCCESS' && (j.smiles || j.stdSMILES)) {
      return { source: 'OPSIN', smiles: j.stdSMILES || j.smiles, inchiKey: j.stdinchikey || '' };
    }
    if (res.status === 404 || (j && j.status === 'FAILURE')) return null;
    throw new Error(pick('OPSIN 返回 HTTP ', 'OPSIN returned HTTP ') + res.status);
  }
  function parsePubchem(res) {
    const j = json(res.body);
    if (res.status === 404 || (j && j.Fault && /NotFound/.test(j.Fault.Code || ''))) return null;
    const p = res.status === 200 && j && j.PropertyTable && j.PropertyTable.Properties && j.PropertyTable.Properties[0];
    if (!p) throw new Error(pick('PubChem 返回 HTTP ', 'PubChem returned HTTP ') + res.status + (j && j.Fault ? pick('：', ': ') + (j.Fault.Message || j.Fault.Code) : ''));
    return {
      source: 'PubChem', cid: p.CID, url: 'https://pubchem.ncbi.nlm.nih.gov/compound/' + p.CID,
      smiles: p.IsomericSMILES || p.SMILES || p.ConnectivitySMILES || p.CanonicalSMILES || '',
      name: p.IUPACName || '', formula: p.MolecularFormula || '', mw: p.MolecularWeight != null ? +p.MolecularWeight : null,
      inchiKey: p.InChIKey || '', xlogp: p.XLogP != null ? p.XLogP : null, tpsa: p.TPSA != null ? p.TPSA : null,
      hbd: p.HBondDonorCount != null ? p.HBondDonorCount : null, hba: p.HBondAcceptorCount != null ? p.HBondAcceptorCount : null,
    };
  }

  // 名称 → 结构：系统命名先问 OPSIN（离线规则解析，最准），解析不了再查 PubChem 的同义词
  async function nameToStructure(name, fetcher) {
    const o = parseOpsin(await fetcher(opsinRequest(name)));
    if (o) return o;
    return parsePubchem(await fetcher(pubchemNameRequest(name)));
  }

  // 分子式比对：只比元素计数，忽略 PubChem 写在末尾的电荷（C2H3O2-、C2O4-2）
  function formulaCounts(f) {
    const out = {};
    String(f || '').replace(/[+\-−]\d*$/, '').replace(/([A-Z][a-z]?)(\d*)/g, (m, el, n) => { out[el] = (out[el] || 0) + (n ? +n : 1); return m; });
    return out;
  }
  function sameFormula(a, b) {
    const x = formulaCounts(a), y = formulaCounts(b);
    const keys = new Set(Object.keys(x).concat(Object.keys(y)));
    if (!keys.size) return false;
    for (const k of keys) if ((x[k] || 0) !== (y[k] || 0)) return false;
    return true;
  }

  // ── 模型 API ──
  const PROVIDERS = {
    anthropic: { label: 'Claude', baseURL: 'https://api.anthropic.com', model: 'claude-opus-5-5' },
    openai: { label: 'OpenAI 兼容接口', labelEn: 'OpenAI-compatible API', baseURL: '', model: '' },
  };
  const CLAUDE_MODELS = ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'];
  const PRESETS = [
    { label: 'DeepSeek', baseURL: 'https://api.deepseek.com/v1' },
    { label: '通义千问', labelEn: 'Qwen', baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
    { label: 'Kimi', baseURL: 'https://api.moonshot.cn/v1' },
    { label: '豆包', labelEn: 'Doubao', baseURL: 'https://ark.cn-beijing.volces.com/api/v3' },
    { label: '智谱 GLM', labelEn: 'Zhipu GLM', baseURL: 'https://open.bigmodel.cn/api/paas/v4' },
    { label: 'OpenAI', baseURL: 'https://api.openai.com/v1' },
    { label: 'Ollama（本机）', labelEn: 'Ollama (local)', baseURL: 'http://localhost:11434/v1' },
  ];
  const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

  function hostOf(u) { const m = /^[a-z]+:\/\/([^/?#]+)/i.exec(String(u || '')); return m ? m[1].toLowerCase() : ''; }
  function isLocalURL(u) { return /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(String(u || '')); }
  // 接口地址：https，或只在本机用的 http；不带查询串与账号
  function validBaseURL(u) {
    const s = String(u || '').trim();
    if (!s) return '';
    if (!/^https:\/\/[^/?#@\s]+(\/[^?#\s]*)?$/i.test(s) && !isLocalURL(s)) return null;
    if (/[?#@\s]/.test(s.replace(/^[a-z]+:\/\//i, '').replace(/^\[::1\]/, ''))) return null;
    return s.replace(/\/+$/, '');
  }

  // 新一代 Claude（4.6 起）用自适应思考 + effort；更早的型号不带这两个字段
  function claudeModern(model) { return /^claude-(fable|mythos|opus|sonnet|haiku)-5|^claude-(opus|sonnet)-4-[6-9]/.test(model); }
  // 服务器端后备（拒答时换模型重跑）：只有这几个型号、只在官方地址上有
  function claudeFallback(model, baseURL) { return /^claude-(opus-5|opus-5-5|sonnet-5-5|fable-5-[12]|mythos-5-[12])$/.test(model) && hostOf(baseURL) === 'api.anthropic.com'; }

  // 拼一次对话请求（单轮：system + 一条 user）。密钥、鉴权头与地址由原生代码加，这里不碰
  function chatRequest(provider, cfg, o) {
    const model = cfg.model, maxTokens = o.maxTokens || 16000;
    if (provider === 'anthropic') {
      const body = {
        model, max_tokens: maxTokens, stream: true,
        system: [{ type: 'text', text: o.system, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: o.user }],
      };
      if (claudeModern(model)) {
        body.thinking = { type: 'adaptive', display: 'summarized' };
        if (o.effort) body.output_config = { effort: o.effort };
      }
      let beta = '';
      if (claudeFallback(model, cfg.baseURL)) { body.fallbacks = 'default'; beta = FALLBACK_BETA; }
      return { body, beta };
    }
    const body = { model, stream: true, messages: [{ role: 'system', content: o.system }, { role: 'user', content: o.user }] };
    if (o.noLimit) { /* 有的服务不认上限字段，去掉重试 */ }
    else if (hostOf(cfg.baseURL) === 'api.openai.com') body.max_completion_tokens = maxTokens;
    else body.max_tokens = Math.min(maxTokens, 8192);
    return { body, beta: '' };
  }

  // 流式回复逐行解析（SSE 的 data: 行）；两种格式各自累积正文、思考摘要、停止原因与用量
  function streamParser(provider) {
    const st = { text: '', thinking: '', stop: '', stopRaw: '', stopDetails: null, usage: {}, model: '', error: null, fallback: null };
    function anthropic(j) {
      switch (j.type) {
        case 'message_start':
          if (j.message) { st.model = j.message.model || st.model; Object.assign(st.usage, j.message.usage || {}); }
          return 'start';
        case 'content_block_start': {
          const b = j.content_block || {};
          if (b.type === 'fallback') { st.fallback = b; return 'fallback'; }
          if (b.type === 'text' && b.text) { st.text += b.text; return 'text'; }
          return null;
        }
        case 'content_block_delta': {
          const d = j.delta || {};
          if (d.type === 'text_delta') { st.text += d.text; return 'text'; }
          if (d.type === 'thinking_delta') { st.thinking += d.thinking; return 'thinking'; }
          return null;
        }
        case 'message_delta':
          if (j.delta && j.delta.stop_reason) { st.stopRaw = j.delta.stop_reason; st.stopDetails = j.delta.stop_details || j.stop_details || null; }
          Object.assign(st.usage, j.usage || {});
          return 'stop';
        case 'error': st.error = j.error || { message: pick('未知错误', 'unknown error') }; return 'error';
        default: return null;
      }
    }
    function openai(j) {
      if (j.error) { st.error = typeof j.error === 'string' ? { message: j.error } : j.error; return 'error'; }
      if (j.model) st.model = j.model;
      if (j.usage) st.usage = j.usage;
      const c = j.choices && j.choices[0];
      if (!c) return null;
      const d = c.delta || c.message || {};
      let kind = null;
      const think = d.reasoning_content || d.reasoning;
      if (typeof think === 'string' && think) { st.thinking += think; kind = 'thinking'; }
      if (typeof d.content === 'string' && d.content) { st.text += d.content; kind = 'text'; }
      if (c.finish_reason) { st.stopRaw = c.finish_reason; kind = kind || 'stop'; }
      return kind;
    }
    return {
      state: st,
      push(line) {
        const s = String(line);
        if (!s.startsWith('data:')) return null;
        const d = s.slice(5).trim();
        if (!d || d === '[DONE]') return null;
        const j = json(d);
        if (!j) return null;
        return provider === 'anthropic' ? anthropic(j) : openai(j);
      },
      finish() {
        const r = st.stopRaw;
        st.stop = r === 'refusal' || r === 'content_filter' ? 'refusal' : r === 'max_tokens' || r === 'length' ? 'length' : r ? 'ok' : (st.text ? 'ok' : 'empty');
        return st;
      },
    };
  }

  function httpError(status, body) {
    const j = json(body);
    let msg = j && j.error ? (typeof j.error === 'string' ? j.error : j.error.message || j.error.type || '') : (j && j.message) || '';
    if (!msg && body && !j) msg = String(body).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    const hint = (LANG === 'en'
      ? { 400: 'request rejected', 401: 'invalid or expired key', 402: 'insufficient balance', 403: 'no permission (key, organization or region)', 404: 'wrong base URL or model name', 408: 'request timed out', 413: 'request too large', 429: 'too many requests, or quota used up', 500: 'server error', 502: 'bad gateway', 503: 'service unavailable', 504: 'gateway timeout', 529: 'overloaded; try again shortly' }
      : { 400: '请求被拒绝', 401: '密钥无效或已失效', 402: '账户余额不足', 403: '没有权限（密钥、组织或地区限制）', 404: '接口地址或模型名不对', 408: '请求超时', 413: '请求太大', 429: '请求太频繁或额度用完', 500: '服务端出错', 502: '网关出错', 503: '服务暂不可用', 504: '网关超时', 529: '服务暂时过载，稍后再试' })[status];
    return 'HTTP ' + status + (hint ? ' · ' + hint : '') + (msg ? pick('：', ': ') + msg : '');
  }
  function refusalText(st) {
    const cat = st.stopDetails && st.stopDetails.category;
    return pick('模型拒绝了这个请求' + (cat ? '（类别：' + cat + '）' : '') + '。换个说法，或换一个模型再试。',
      'The model declined this request' + (cat ? ' (category: ' + cat + ')' : '') + '. Rephrase it, or try another model.');
  }
  function modelList(provider, res) {
    const j = json(res.body);
    const arr = (j && (j.data || j.models)) || [];
    return arr.map(m => (typeof m === 'string' ? m : m.id || m.name)).filter(Boolean);
  }

  // ── 起草机理规格 ──
  function draftSystem(guide, examples) {
    if (LANG === 'en') {
      return [
        'You write reaction-mechanism spec JSON for Organic Chemistry Graph. A deterministic checker verifies the spec frame by frame: the valence and formal charge of every species; conservation of elements, charge and total electrons between adjacent frames; and that the bond-order and non-bonding-electron changes implied by each curved arrow equal the actual changes in the next frame.',
        '',
        'Output rules:',
        '- Output a single ```json code block containing the complete spec; no text outside the block and no comments inside the JSON.',
        '- Use atom-mapped SMILES. Number every atom that forms or breaks a bond, including transferred H (written as explicit [H:n]); map numbers stay fixed across the whole mechanism.',
        "- Write out the whole system in every frame (catalyst, water, counter-ions) so conservation balances frame by frame; put anything you don't want drawn in hidden.",
        '- Draw curved arrows in the frame where the change is about to happen; the last frame is the product and has no arrows.',
        '- Write title, caption and label in English; each caption says where the electrons go in this step and why.',
        '- id uses lowercase letters, digits and hyphens. layer is usually "literature"; use "exact" for the final product frame.',
        '- Fewer frames is fine, as long as every frame passes.',
        '',
        'The spec format and checking conventions follow. They are written in Chinese; the field names and rules apply exactly as written.',
        '',
        guide,
        '',
        'Two specs that pass the checker follow as examples.',
        ...examples.map(e => '\n```json\n' + JSON.stringify(e) + '\n```'),
      ].join('\n');
    }
    return [
      '你为「有机化学图解」写反应机理规格（spec）JSON。规格交给一个确定性的核验器逐帧检查：每个物种的价键与形式电荷；相邻两帧元素、电荷、电子总数守恒；每根弯箭头推出的键级与非键电子变化，必须等于下一帧的实际变化。',
      '',
      '输出要求：',
      '- 只输出一个 ```json 代码块，里面是完整规格；代码块外不写别的文字，JSON 里不写注释。',
      '- 用带原子映射号的 SMILES。所有成键、断键的原子都编号，包括转移的 H（写成显式 [H:n]）；映射号在整条机理里保持不变。',
      '- 每帧写全体系（催化剂、水、抗衡离子），让守恒逐帧算平；不想画的写进 hidden。',
      '- 弯箭头画在“将要发生变化”的那一帧；最后一帧是产物，没有箭头。',
      '- title、caption、label 用中文；caption 讲清这一步电子从哪里到哪里、为什么。',
      '- id 用小写字母、数字和连字符。layer 一般写 "literature"，最后一帧产物写 "exact"。',
      '- 宁可少几帧，也要每一帧都核验得过。',
      '',
      '下面是规格格式与核验约定。',
      '',
      guide,
      '',
      '下面是核验通过的示例规格。',
      ...examples.map(e => '\n```json\n' + JSON.stringify(e) + '\n```'),
    ].join('\n');
  }
  function draftUser(task) {
    return pick('请为下面这个反应写机理规格：\n\n', 'Write a mechanism spec for this reaction:\n\n') + String(task).trim() + pick('\n\n只输出一个 json 代码块。', '\n\nOutput a single json code block only.');
  }
  function problemsOf(report, max) {
    const fmt = c => '- ' + (c.frame == null ? pick('整体', 'Overall') : pick('帧 ', 'Frame ') + (c.frame + 1)) + ' · ' + c.name + pick('：', ': ') + c.detail;
    const errs = report.checks.filter(c => !c.ok && c.level === 'error');
    const warns = report.checks.filter(c => !c.ok && c.level === 'warning');
    const out = errs.slice(0, max || 40).map(fmt);
    if (errs.length > (max || 40)) out.push(pick('- ……另有 ' + (errs.length - (max || 40)) + ' 处错误', '- …and ' + (errs.length - (max || 40)) + ' more errors'));
    if (warns.length) out.push('', pick('提醒（不阻止通过，能修就修）：', "Warnings (they don't block a pass; fix them if you can):"), ...warns.slice(0, 10).map(fmt));
    return out.join('\n');
  }
  function fixUser(task, prev, problem) {
    const head = pick('任务：', 'Task: ') + String(task).trim() + '\n\n';
    if (problem.parse) {
      if (LANG === 'en') {
        return head + 'The previous reply had no parsable spec JSON (' + problem.parse + ').' + (problem.truncated ? ' The reply was cut off: use fewer frames and shorter captions.' : '') +
          '\n\nOutput the complete spec again, as a single json code block only.' + (prev ? '\n\nEnd of the previous reply:\n' + prev.slice(-3000) : '');
      }
      return head + '上一版回复解析不出规格 JSON（' + problem.parse + '）。' + (problem.truncated ? '回复被截断了：请减少帧数、缩短 caption。' : '') +
        '\n\n请重新输出完整规格，只输出一个 json 代码块。' + (prev ? '\n\n上一版回复的结尾：\n' + prev.slice(-3000) : '');
    }
    if (LANG === 'en') {
      return head + "The previous spec failed the checker. Below are the spec and the problems the checker reported (frames numbered from 1; the checker's messages are in Chinese). Fix every one and output the complete new spec, as a single json code block only.\n\nPrevious spec:\n```json\n" + prev + '\n```\n\nProblems:\n' + problemsOf(problem.report);
    }
    return head + '上一版规格没有通过核验。下面是规格和核验器报告的问题（帧号从 1 开始）。请逐条修正，输出完整的新规格，只输出一个 json 代码块。\n\n上一版：\n```json\n' + prev + '\n```\n\n核验问题：\n' + problemsOf(problem.report);
  }

  // 从回复里取规格：优先最后一个 ```json 代码块，再退回第一个 { 到最后一个 }
  function extractSpec(text) {
    const s = String(text || '');
    const cands = [...s.matchAll(/```(?:json|jsonc|JSON)?[ \t]*\r?\n([\s\S]*?)```/g)].map(m => m[1]).reverse();
    const i = s.indexOf('{'), k = s.lastIndexOf('}');
    if (i >= 0 && k > i) cands.push(s.slice(i, k + 1));
    let err = null;
    for (const c of cands) {
      try {
        const o = JSON.parse(c);
        if (o && typeof o === 'object' && Array.isArray(o.frames)) return { spec: o, text: JSON.stringify(o, null, 2) };
        err = new Error(pick('JSON 里没有 frames 数组', 'The JSON has no frames array'));
      } catch (e) { err = err || e; }
    }
    throw err || new Error(pick('回复里没有 JSON', 'No JSON in the reply'));
  }

  function safeVerify(verify, spec) {
    try { return verify(spec); }
    catch (e) { return { ok: false, frames: [], checks: [{ ok: false, level: 'error', name: pick('规格错误', 'Spec error'), detail: e && e.message ? e.message : String(e), frame: null }], summary: { total: 1, passed: 0, errors: 1, warnings: 0 } }; }
  }

  // 起草 → 核验 → 把失败项交回模型修改。每轮都是新的单轮请求（任务 + 上一版 + 问题），不回放思考块。
  // ask(user, round) → { text, stop, ... }；verify(spec) → 核验报告；onEvent 给界面画进度
  async function draftLoop(o) {
    const rounds = o.rounds || 3, on = o.onEvent || (() => {});
    let prev = '', problem = null, last = null;
    for (let r = 1; r <= rounds; r++) {
      if (o.signal && o.signal.aborted) break;
      on({ type: 'round', round: r, fixing: r > 1 });
      const res = await o.ask(r === 1 ? draftUser(o.task) : fixUser(o.task, prev, problem), r);
      if (res.stop === 'refusal') { const e = new Error(res.refusal || pick('模型拒绝了这个请求', 'The model declined this request')); e.refusal = true; throw e; }
      let got;
      try { got = extractSpec(res.text); }
      catch (e) {
        problem = { parse: e.message, truncated: res.stop === 'length' };
        prev = res.text || '';
        on({ type: 'parse-error', round: r, error: e.message, truncated: res.stop === 'length' });
        continue;
      }
      const report = safeVerify(o.verify, got.spec);
      last = { spec: got.spec, text: got.text, report, round: r };
      on({ type: 'verified', round: r, spec: got.spec, text: got.text, report });
      if (report.ok) return Object.assign({ ok: true }, last);
      prev = got.text; problem = { report };
    }
    return Object.assign({ ok: false }, last || {});
  }

  // ── 讲解当前一帧 ──
  const EXPLAIN_SYSTEM = '你是有机化学助教，给本科生讲解反应机理中的一步。用中文写 4 到 6 句话，不要标题和列表：先说每根弯箭头的电子从哪里到哪里、生成或断开哪根键、哪个原子的电荷怎样变；再说这一步为什么会发生（亲核/亲电、酸碱、离去基团、共振稳定等）；最后提醒一个学生常犯的错误。称呼原子用元素加映射号（如 O2、C1）。可以用 **粗体** 标出一两个关键词。';
  const EXPLAIN_SYSTEM_EN = "You are an organic chemistry tutor explaining one step of a reaction mechanism to an undergraduate. Write 4 to 6 sentences in English, with no headings or lists: first say where the electrons of each curved arrow go, which bond forms or breaks, and how each atom's charge changes; then explain why this step happens (nucleophile and electrophile, acid–base, leaving group, resonance stabilisation and so on); finally, point out one mistake students often make. Refer to atoms by element plus map number (such as O2 or C1). You may mark one or two key terms in **bold**.";
  function explainSystem() { return pick(EXPLAIN_SYSTEM, EXPLAIN_SYSTEM_EN); }
  function refText(r) { return Array.isArray(r) ? '[' + r.join(', ') + ']' + pick('（键）', ' (bond)') : String(r); }
  function explainUser(spec, report, i) {
    const f = spec.frames[i] || {}, next = spec.frames[i + 1];
    if (LANG === 'en') return explainUserEn(spec, report, i, f, next);
    const sp = list => (list || []).map(s => '- ' + (s.id ? s.id + '：' : '') + s.smiles + (s.label ? '（' + s.label + '）' : '')).join('\n');
    const frameChecks = report ? report.checks.filter(c => c.frame === i) : [];
    const bad = frameChecks.filter(c => !c.ok);
    return [
      '机理：' + (spec.title || spec.id || '未命名'),
      '第 ' + (i + 1) + ' / ' + spec.frames.length + ' 帧：' + (f.title || ''),
      f.caption ? '规格里的说明：' + f.caption : '',
      '', '本帧体系（SMILES 带原子映射号）：', sp(f.species),
      (f.hidden || []).length ? '未画出、参与守恒：' + f.hidden.map(h => h.smiles + (h.label ? '（' + h.label + '）' : '')).join('、') : '',
      '', (f.arrows || []).length ? '弯箭头（from → to；原子 = 孤对或成为孤对，[A, B] = 键）：\n' + f.arrows.map(a => '- ' + refText(a.from) + ' → ' + refText(a.to) + (a.kind === 'single' ? '（单电子）' : '')).join('\n') : '本帧没有弯箭头。',
      '', next ? '下一帧体系：\n' + sp(next.species) : '这是最后一帧。',
      '', frameChecks.length ? '核验：本帧 ' + (frameChecks.length - bad.length) + '/' + frameChecks.length + ' 项通过' + (bad.length ? '；未通过：' + bad.map(c => c.name + '（' + c.detail + '）').join('；') : '') : '',
    ].filter(x => x !== '').join('\n');
  }

  function explainUserEn(spec, report, i, f, next) {
    const sp = list => (list || []).map(s => '- ' + (s.id ? s.id + ': ' : '') + s.smiles + (s.label ? ' (' + s.label + ')' : '')).join('\n');
    const frameChecks = report ? report.checks.filter(c => c.frame === i) : [];
    const bad = frameChecks.filter(c => !c.ok);
    return [
      'Mechanism: ' + (spec.title || spec.id || 'untitled'),
      'Frame ' + (i + 1) + ' of ' + spec.frames.length + ': ' + (f.title || ''),
      f.caption ? 'Caption in the spec: ' + f.caption : '',
      '', 'System in this frame (atom-mapped SMILES):', sp(f.species),
      (f.hidden || []).length ? 'Not drawn, but counted for conservation: ' + f.hidden.map(h => h.smiles + (h.label ? ' (' + h.label + ')' : '')).join(', ') : '',
      '', (f.arrows || []).length ? 'Curved arrows (from → to; atom = a lone pair, or becomes one; [A, B] = a bond):\n' + f.arrows.map(a => '- ' + refText(a.from) + ' → ' + refText(a.to) + (a.kind === 'single' ? ' (single electron)' : '')).join('\n') : 'No curved arrows in this frame.',
      '', next ? 'System in the next frame:\n' + sp(next.species) : 'This is the last frame.',
      '', frameChecks.length ? 'Checks: ' + (frameChecks.length - bad.length) + '/' + frameChecks.length + ' passed in this frame' + (bad.length ? '; failed: ' + bad.map(c => c.name + ' (' + c.detail + ')').join('; ') : '') : '',
    ].filter(x => x !== '').join('\n');
  }

  // 模型回复里的一点点 Markdown → 安全的 HTML（先转义再加粗体和代码）
  function miniMarkdown(text, esc) {
    return String(text || '').trim().split(/\n{2,}/).map(p => '<p>' + esc(p)
      .replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>')
      .replace(/`([^`\n]+)`/g, '<code>$1</code>')
      .replace(/\n/g, '<br>') + '</p>').join('');
  }

  root.OCGOnline = {
    setLang, get lang() { return LANG; },
    opsinRequest, pubchemNameRequest, pubchemSmilesRequest, stripMaps, parseOpsin, parsePubchem, nameToStructure, formulaCounts, sameFormula,
    PROVIDERS, CLAUDE_MODELS, PRESETS, FALLBACK_BETA, hostOf, isLocalURL, validBaseURL, claudeModern, claudeFallback,
    chatRequest, streamParser, httpError, refusalText, modelList,
    draftSystem, draftUser, fixUser, problemsOf, extractSpec, draftLoop,
    EXPLAIN_SYSTEM, explainSystem, explainUser, miniMarkdown,
  };
})(typeof window !== 'undefined' ? window : globalThis);
