#!/usr/bin/env node
// Organic Chemistry Graph 命令行：分析分子、画结构式、查反应守恒、核验机理、生成单文件机理页。
// 默认零依赖；Node ≥ 18 或 Deno（deno run -A ochem.mjs …）。--nvkchem 另需 Python 与 NVKChem。
//
// 退出码一律用 process.exitCode 设置、不调用 process.exit()：macOS 上 stdout 接管道时是异步写，
// 写完立刻 exit 会把超过管道缓冲（64 KiB）的输出截断，智能体拿到的 JSON 就解析不了。
import fs from 'node:fs';
import path from 'node:path';
import { analyze, renderMolecule, standaloneSVG, checkReaction, verifyMechanism, buildPage, externalResources, descriptors, compareMolecules, VERSION } from './lib/index.js';

const HELP = `ochem ${VERSION} — Organic Chemistry Graph

用法:
  ochem analyze <SMILES>                     分子式、分子量、不饱和度、逐原子电子账
  ochem groups  <SMILES>                     官能团、Ertl TPSA、Lipinski、杂化、IR 与 pKa 参考
  ochem compare <SMILES_A> <SMILES_B>        Morgan 指纹 Tanimoto 相似度与结构对比
  ochem render  <SMILES> [-o a.svg] [--hl 1:purple,4:teal] [--maps] [--no-lp] [--nvkchem]
  ochem check   <反应 SMILES>                元素 / 电荷 / 电子 / 映射号守恒；写成 "反应物>>产物" 或 "反应物>试剂>产物"
                                             例：ochem check "CC(=O)O.OCC>>CC(=O)OCC.O"
  ochem verify  <spec.json> [-o report.json] 逐帧核验机理规格
  ochem frame   <spec.json> --frame N [-o step.svg] [--nvkchem]  核验整条机理并导出第 N 帧（从 1 开始）
  ochem page    <spec.json> [-o out.html] [--home URL] [--nvkchem | --force]  生成单文件离线机理页

  --nvkchem 使用 NVKChem 绘制 SVG，page 会内嵌两套可切换的图。需要 Python ≥ 3.10 与 nvkchem==1.0.6。
  核验失败时 frame 和 page 不输出文件。仅原生 page 支持 --force 强制输出。

  未给 -o 时：page 写到 $OCG_OUTPUT_DIR（或当前目录）/<spec.id>.html；-o 的上级目录不存在时自动创建。
  所有命令输出 JSON（render、frame 不带 -o 时输出 SVG 文本）。
  退出码：0 成功；1 用法或输入错误；2 核验未通过 / 反应不守恒。`;

class UsageError extends Error {}

const argv = process.argv.slice(2);
const cmd = argv[0];
const has = (name) => argv.includes(name);
const nvk = has('--nvkchem');
// 取选项的值；选项写了但后面没有值（或紧跟另一个选项）时报错，而不是把 true 当成路径。
const flag = (name) => {
  const i = argv.indexOf(name);
  if (i < 0) return null;
  const v = argv[i + 1];
  if (v == null || (v.startsWith('-') && v.length > 1)) throw new UsageError(`${name} 后面要写一个值`);
  return v;
};
const out = (o) => process.stdout.write(typeof o === 'string' ? o + '\n' : JSON.stringify(o, null, 2) + '\n');
const readSpec = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const hl = (s) => (s ? Object.fromEntries(String(s).split(',').map(x => x.split(':')).map(([k, v]) => [+k, v || 'purple'])) : undefined);
const need = (arg, what) => { if (arg == null || arg === '') throw new UsageError(`${cmd} 需要 ${what}`); return arg; };
// 写文件前先建好上级目录（与 page 的行为一致），返回绝对路径与实际写入的字节数。
function writeOut(p, content) {
  const abs = path.resolve(p);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content);
  return { written: abs, bytes: Buffer.byteLength(content) };
}

function outputSVG(svg) {
  const o = flag('-o');
  if (o) out(writeOut(o, nvk ? svg : standaloneSVG(svg))); else out(svg);
  return 0;
}

function checkDrawingOptions() {
  const options = {
    render: ['--hl', '--maps', '--no-lp'],
    frame: ['--frame'],
    page: ['--force', '--home'],
  };
  if (!Object.hasOwn(options, cmd)) {
    if (nvk || has('--frame')) throw new UsageError(`${cmd} 不支持 ${nvk ? '--nvkchem' : '--frame'}`);
    return;
  }
  if (nvk && has('--force')) throw new UsageError('--nvkchem 不能与 --force 同时使用');
  const allowed = new Set(['-o', '--nvkchem', ...options[cmd]]);
  if (argv[1]?.startsWith('--') || argv[1] === '-o') throw new UsageError(`${cmd} 需要先写${cmd === 'render' ? ' SMILES' : ' spec.json 路径'}`);
  for (let i = 2; i < argv.length; i++) {
    const name = argv[i];
    if (!allowed.delete(name)) throw new UsageError(`${cmd} 的参数无效或重复：${name}`);
    if (['-o', '--hl', '--frame', '--home'].includes(name)) { flag(name); i++; }
  }
}

async function main() {
  if (!cmd || cmd === '-h' || cmd === '--help') { out(HELP); return 0; }
  if (cmd === '--version') { out(VERSION); return 0; }
  checkDrawingOptions();
  const backend = nvk ? await import('./nvkchem.mjs') : null;
  const arg = argv[1];
  if (cmd === 'analyze') { out(analyze(need(arg, 'SMILES'))); return 0; }
  if (cmd === 'groups' || cmd === 'describe') { out(descriptors(need(arg, 'SMILES'))); return 0; }
  if (cmd === 'compare') { out(compareMolecules(need(arg, '第一个 SMILES'), need(argv[2], '第二个 SMILES'))); return 0; }
  if (cmd === 'render') {
    const render = nvk ? backend.renderNVKMolecule : renderMolecule;
    return outputSVG(render(need(arg, 'SMILES'), { highlight: hl(flag('--hl')), showMaps: has('--maps'), lonePairs: has('--no-lp') ? false : undefined }));
  }
  if (cmd === 'check') { const r = checkReaction(need(arg, '反应 SMILES')); out(r); return r.balanced ? 0 : 2; }
  if (cmd === 'verify') {
    const r = verifyMechanism(readSpec(need(arg, 'spec.json 路径')));
    const slim = { ok: r.ok, summary: r.summary, checks: r.checks, frames: r.frames.map(f => ({ title: f.title, species: f.species.map(s => ({ id: s.id, display: s.display })), error: f.error })) };
    const o = flag('-o');
    if (o) { const w = writeOut(o, JSON.stringify(slim, null, 2) + '\n'); out({ ...w, ok: r.ok, summary: r.summary }); } else out(slim);
    return r.ok ? 0 : 2;
  }
  if (cmd === 'page' || cmd === 'frame') {
    const spec = readSpec(need(arg, 'spec.json 路径')), report = verifyMechanism(spec, { includeScene: nvk });
    if (!report.ok && !has('--force')) {
      out({ ok: false, summary: report.summary, errors: report.checks.filter(c => !c.ok && c.level === 'error') });
      return 2;
    }
    if (cmd === 'frame') {
      const num = need(flag('--frame'), '--frame N');
      if (!/^[1-9]\d*$/.test(num) || +num > report.frames.length) throw new UsageError(`--frame 应为 1 到 ${report.frames.length} 之间的整数`);
      const i = Number(num) - 1;
      return outputSVG(nvk ? backend.renderNVKFrames(spec, report, [i])[0] : report.frames[i].svg);
    }
    const nvkchem = backend?.renderNVKFrames(spec, report);
    const nvkchemWarnings = nvk ? report.frames.map(f => f.nvkchemWarning || '') : undefined;
    const html = buildPage(spec, { report, nvkchem, nvkchemWarnings, homeUrl: flag('--home') || undefined });
    const ext = externalResources(html);
    if (ext.length) throw new Error('页面引用了在线资源：' + ext.join(', '));
    const o = flag('-o') || path.join(process.env.OCG_OUTPUT_DIR || process.cwd(), (spec.id || 'mechanism') + '.html');
    out({ ...writeOut(o, html), ok: report.ok, summary: report.summary });
    return 0;
  }
  process.stderr.write(`未知命令：${cmd}\n\n`);
  out(HELP);
  return 1;
}

try {
  process.exitCode = await main();
} catch (e) {
  process.stderr.write((e.name === 'ChemError' ? '化学错误：' : e instanceof UsageError ? '用法错误：' : '错误：') + e.message + '\n');
  process.exitCode = 1;
}
