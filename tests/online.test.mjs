// app/online.js：联网功能的纯逻辑（拼请求、解析回复、起草 → 核验 → 修改循环）。不发真实网络请求。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import * as L from '../core/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(root, 'app/online.js'), 'utf8'), ctx);
const O = ctx.OCGOnline;
const plain = x => JSON.parse(JSON.stringify(x));

test('数据库请求：OPSIN 与 PubChem 地址固定，SMILES 走表单并去掉映射号', () => {
  assert.equal(O.opsinRequest(' ethyl acetate ').url, 'https://www.ebi.ac.uk/opsin/ws/ethyl%20acetate.json');
  assert.match(O.pubchemNameRequest('aspirin').url, /^https:\/\/pubchem\.ncbi\.nlm\.nih\.gov\/rest\/pug\/compound\/name\/aspirin\/property\/.*\/JSON$/);
  const r = O.pubchemSmilesRequest('C[C:1](=[O:2])[OH:3]');
  assert.equal(r.method, 'POST');
  assert.equal(r.form.smiles, 'C[C](=[O])[OH]');
  assert.equal(L.analyze(r.form.smiles).formula, L.analyze('CC(=O)O').formula);
});

test('数据库回复：成功、查不到与服务出错分开处理', () => {
  assert.deepEqual(plain(O.parseOpsin({ status: 200, body: '{"status":"SUCCESS","smiles":"CCOC(C)=O","stdinchikey":"X"}' })), { source: 'OPSIN', smiles: 'CCOC(C)=O', inchiKey: 'X' });
  assert.equal(O.parseOpsin({ status: 404, body: '{"status":"FAILURE","message":"uninterpretable"}' }), null);
  assert.throws(() => O.parseOpsin({ status: 503, body: 'busy' }), /503/);
  const body = JSON.stringify({ PropertyTable: { Properties: [{ CID: 2244, MolecularFormula: 'C9H8O4', MolecularWeight: '180.16', SMILES: 'CC(=O)OC1=CC=CC=C1C(=O)O', IUPACName: '2-acetyloxybenzoic acid', TPSA: 63.6, HBondDonorCount: 1, HBondAcceptorCount: 4 }] } });
  const p = O.parsePubchem({ status: 200, body });
  assert.equal(p.cid, 2244); assert.equal(p.mw, 180.16); assert.equal(p.url, 'https://pubchem.ncbi.nlm.nih.gov/compound/2244');
  assert.equal(O.parsePubchem({ status: 404, body: '{"Fault":{"Code":"PUGREST.NotFound"}}' }), null);
  assert.throws(() => O.parsePubchem({ status: 500, body: '{"Fault":{"Code":"PUGREST.ServerError","Message":"boom"}}' }), /boom/);
});

test('名称查找：先 OPSIN，解析不了再问 PubChem', async () => {
  const seen = [];
  const fetcher = async req => {
    seen.push(req.url.split('/')[2]);
    if (req.url.includes('opsin')) return { status: 404, body: '{"status":"FAILURE"}' };
    return { status: 200, body: JSON.stringify({ PropertyTable: { Properties: [{ CID: 2244, SMILES: 'CC(=O)OC1=CC=CC=C1C(=O)O' }] } }) };
  };
  const r = await O.nameToStructure('aspirin', fetcher);
  assert.equal(r.source, 'PubChem');
  assert.deepEqual(seen, ['www.ebi.ac.uk', 'pubchem.ncbi.nlm.nih.gov']);
});

test('分子式比对只看元素计数，忽略末尾电荷', () => {
  assert.ok(O.sameFormula('C2H3O2-', 'C2H3O2'));
  assert.ok(O.sameFormula('C2O4-2', 'C2O4'));
  assert.ok(O.sameFormula('C9H8O4', 'C9H8O4'));
  assert.ok(!O.sameFormula('C9H8O4', 'C9H10O4'));
  assert.ok(!O.sameFormula('', ''));
});

test('接口地址：只收 https 或本机 http，去掉结尾斜杠', () => {
  assert.equal(O.validBaseURL('https://api.deepseek.com/v1/'), 'https://api.deepseek.com/v1');
  assert.equal(O.validBaseURL('http://localhost:11434/v1'), 'http://localhost:11434/v1');
  assert.equal(O.validBaseURL(''), '');
  for (const bad of ['http://example.com/v1', 'ftp://x', 'https://user@host', 'https://h/v1?x=1', 'api.openai.com']) assert.equal(O.validBaseURL(bad), null, bad);
  assert.ok(O.isLocalURL('http://127.0.0.1:8080')); assert.ok(!O.isLocalURL('http://10.0.0.2'));
});

test('Claude 请求：自适应思考 + effort，不带采样参数；后备只在官方地址的支持型号上开', () => {
  const o = { system: 'S', user: 'U', effort: 'high', maxTokens: 32000 };
  const a = O.chatRequest('anthropic', { baseURL: 'https://api.anthropic.com', model: 'claude-opus-5-5' }, o);
  assert.equal(a.beta, 'server-side-fallback-2026-07-01');
  assert.equal(a.body.fallbacks, 'default');
  assert.equal(a.body.stream, true);
  assert.deepEqual(plain(a.body.thinking), { type: 'adaptive', display: 'summarized' });
  assert.deepEqual(plain(a.body.output_config), { effort: 'high' });
  assert.deepEqual(plain(a.body.system[0].cache_control), { type: 'ephemeral' });
  for (const k of ['temperature', 'top_p', 'top_k']) assert.ok(!(k in a.body), k);
  assert.deepEqual(plain(a.body.messages), [{ role: 'user', content: 'U' }]);
  // Haiku 5.5 没有服务器端后备；代理地址也不加
  const h = O.chatRequest('anthropic', { baseURL: 'https://api.anthropic.com', model: 'claude-haiku-5-5' }, o);
  assert.equal(h.beta, ''); assert.ok(!('fallbacks' in h.body)); assert.ok(h.body.thinking);
  const proxy = O.chatRequest('anthropic', { baseURL: 'https://proxy.example.com', model: 'claude-opus-5-5' }, o);
  assert.equal(proxy.beta, ''); assert.ok(!('fallbacks' in proxy.body));
  // 旧型号不带 thinking / effort
  const old = O.chatRequest('anthropic', { baseURL: 'https://api.anthropic.com', model: 'claude-haiku-4-5' }, o);
  assert.ok(!('thinking' in old.body)); assert.ok(!('output_config' in old.body));
});

test('OpenAI 兼容请求：system + user，上限字段按服务调整', () => {
  const o = { system: 'S', user: 'U', maxTokens: 32000 };
  const d = O.chatRequest('openai', { baseURL: 'https://api.deepseek.com/v1', model: 'deepseek-chat' }, o);
  assert.deepEqual(plain(d.body.messages), [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }]);
  assert.equal(d.body.max_tokens, 8192);
  const oa = O.chatRequest('openai', { baseURL: 'https://api.openai.com/v1', model: 'gpt-x' }, o);
  assert.equal(oa.body.max_completion_tokens, 32000); assert.ok(!('max_tokens' in oa.body));
  const nl = O.chatRequest('openai', { baseURL: 'https://api.deepseek.com/v1', model: 'm' }, Object.assign({ noLimit: true }, o));
  assert.ok(!('max_tokens' in nl.body) && !('max_completion_tokens' in nl.body));
});

test('流式解析：Claude 的思考摘要、正文、停止原因与用量；拒答与截断', () => {
  const p = O.streamParser('anthropic');
  const ev = (o) => p.push('data: ' + JSON.stringify(o));
  p.push('event: message_start');
  ev({ type: 'message_start', message: { model: 'claude-opus-5-5', usage: { input_tokens: 10, cache_read_input_tokens: 900 } } });
  ev({ type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '' } });
  assert.equal(ev({ type: 'content_block_delta', index: 0, delta: { type: 'thinking_delta', thinking: '先看羰基' } }), 'thinking');
  ev({ type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } });
  assert.equal(ev({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: '```json\n{' } }), 'text');
  ev({ type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: '}\n```' } });
  ev({ type: 'ping' });
  ev({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 42 } });
  p.push('data: [DONE]');
  const st = p.finish();
  assert.equal(st.text, '```json\n{}\n```'); assert.equal(st.thinking, '先看羰基');
  assert.equal(st.stop, 'ok'); assert.equal(st.model, 'claude-opus-5-5');
  assert.equal(st.usage.output_tokens, 42); assert.equal(st.usage.cache_read_input_tokens, 900);

  const r = O.streamParser('anthropic');
  r.push('data: ' + JSON.stringify({ type: 'message_delta', delta: { stop_reason: 'refusal', stop_details: { category: 'bio' } } }));
  const rs = r.finish();
  assert.equal(rs.stop, 'refusal'); assert.match(O.refusalText(rs), /bio/);

  const e = O.streamParser('anthropic');
  e.push('data: ' + JSON.stringify({ type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }));
  assert.equal(e.finish().error.type, 'overloaded_error');

  const f = O.streamParser('anthropic');
  assert.equal(f.push('data: ' + JSON.stringify({ type: 'content_block_start', index: 0, content_block: { type: 'fallback' } })), 'fallback');
  assert.ok(f.finish().fallback);
});

test('流式解析：OpenAI 兼容格式（含 reasoning_content 与截断）', () => {
  const p = O.streamParser('openai');
  const ch = (delta, fin) => p.push('data: ' + JSON.stringify({ model: 'deepseek-chat', choices: [{ index: 0, delta, finish_reason: fin || null }] }));
  ch({ reasoning_content: '想一想' }); ch({ content: '你' }); ch({ content: '好' }, 'length');
  p.push('data: [DONE]');
  const st = p.finish();
  assert.equal(st.text, '你好'); assert.equal(st.thinking, '想一想'); assert.equal(st.stop, 'length'); assert.equal(st.model, 'deepseek-chat');
});

test('HTTP 错误说人话', () => {
  assert.match(O.httpError(401, '{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}'), /^HTTP 401 · 密钥无效.*invalid x-api-key/);
  assert.match(O.httpError(404, '<html><body>Not Found</body></html>'), /接口地址或模型名不对：Not Found/);
  assert.deepEqual(plain(O.modelList('anthropic', { body: '{"data":[{"id":"claude-opus-5-5"},{"id":"claude-haiku-5-5"}]}' })), ['claude-opus-5-5', 'claude-haiku-5-5']);
  assert.deepEqual(plain(O.modelList('openai', { body: '{"object":"list","data":[{"id":"qwen2.5:7b"}]}' })), ['qwen2.5:7b']);
});

test('从回复里取规格：代码块优先，退回到花括号；没有 frames 就报错', () => {
  const spec = { id: 'x', title: 'X', frames: [] };
  assert.deepEqual(plain(O.extractSpec('说明\n```json\n' + JSON.stringify(spec) + '\n```\n').spec), spec);
  assert.deepEqual(plain(O.extractSpec('好的：' + JSON.stringify(spec)).spec), spec);
  assert.throws(() => O.extractSpec('```json\n{"a":1}\n```'), /frames/);
  assert.throws(() => O.extractSpec('没有 JSON'), /JSON/);
});

const demos = {
  reversed: { id: 'reversed-arrow-demo', title: '箭头画反', highlight: { 1: 'purple', 2: 'teal', 3: 'amber' }, frames: [
    { title: '箭头从碳指向氧', layer: 'literature', caption: '反了', species: [{ id: 'oh', smiles: '[OH-:1]' }, { id: 'mebr', smiles: '[CH3:2][Br:3]' }], arrows: [{ from: ['mebr:2', 'mebr:3'], to: 'oh:1' }] },
    { title: '产物', layer: 'exact', caption: '', species: [{ id: 'meoh', smiles: '[CH3:2][OH:1]' }, { id: 'br', smiles: '[Br-:3]' }] },
  ] },
  sn2: { id: 'sn2-demo', title: 'SN2', highlight: { 1: 'purple', 2: 'teal', 3: 'amber' }, frames: [
    { title: '背面进攻', layer: 'literature', caption: 'HO⁻ 进攻 C2', species: [{ id: 'oh', smiles: '[OH-:1]' }, { id: 'mebr', smiles: '[CH3:2][Br:3]' }], arrows: [{ from: 'oh:1', to: 'mebr:2' }, { from: ['mebr:2', 'mebr:3'], to: 'mebr:3' }] },
    { title: '产物', layer: 'exact', caption: '构型翻转', species: [{ id: 'meoh', smiles: '[CH3:2][OH:1]' }, { id: 'br', smiles: '[Br-:3]' }] },
  ] },
};
const verify = spec => L.verifyMechanism(spec, { includeScene: true });

test('起草循环：第一版核验不过，把错误交回去，第二版通过', async () => {
  const prompts = [], events = [];
  const replies = ['```json\n' + JSON.stringify(demos.reversed) + '\n```', '```json\n' + JSON.stringify(demos.sn2) + '\n```'];
  const res = await O.draftLoop({ task: 'HO⁻ 与溴甲烷的 SN2', verify, onEvent: e => events.push(e.type), ask: async (user) => { prompts.push(user); return { text: replies[prompts.length - 1], stop: 'ok' }; } });
  assert.ok(res.ok); assert.equal(res.round, 2); assert.equal(res.spec.id, 'sn2-demo');
  assert.match(prompts[0], /HO⁻ 与溴甲烷的 SN2/);
  assert.match(prompts[1], /没有通过核验/); assert.match(prompts[1], /帧 1/); assert.match(prompts[1], /reversed-arrow-demo/);
  assert.deepEqual(events, ['round', 'verified', 'round', 'verified']);
});

test('起草循环：解析失败会重试；轮数用完返回最后一版；拒答直接抛出', async () => {
  let n = 0;
  const res = await O.draftLoop({ task: 't', verify, rounds: 2, ask: async (user) => (++n === 1 ? { text: '{"oops":', stop: 'length' } : (assert.match(user, /截断/), { text: JSON.stringify(demos.reversed), stop: 'ok' })) });
  assert.equal(res.ok, false); assert.equal(res.round, 2); assert.ok(res.report.summary.errors > 0);
  await assert.rejects(O.draftLoop({ task: 't', verify, ask: async () => ({ text: '', stop: 'refusal', refusal: '模型拒绝了这个请求' }) }), /拒绝/);
  const bad = await O.draftLoop({ task: 't', verify, rounds: 1, ask: async () => ({ text: JSON.stringify({ id: 'x', frames: [{}] }), stop: 'ok' }) });
  assert.equal(bad.ok, false); assert.ok(bad.report.checks.some(c => !c.ok));
});

test('系统提示带上格式说明与示例；讲解请求列出本帧箭头与下一帧', () => {
  const sys = O.draftSystem('GUIDE-TEXT', [demos.sn2]);
  assert.match(sys, /GUIDE-TEXT/); assert.match(sys, /"sn2-demo"/); assert.match(sys, /只输出一个 ```json 代码块/);
  const u = O.explainUser(demos.sn2, verify(demos.sn2), 0);
  assert.match(u, /第 1 \/ 2 帧/); assert.match(u, /oh:1 → mebr:2/); assert.match(u, /\[mebr:2, mebr:3\]（键） → mebr:3/); assert.match(u, /下一帧体系/);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  assert.equal(O.miniMarkdown('**亲核**进攻 `C1`\n\n<script>', esc), '<p><b>亲核</b>进攻 <code>C1</code></p><p>&lt;script&gt;</p>');
});
