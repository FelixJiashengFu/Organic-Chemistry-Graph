#!/usr/bin/env node
// 安装 Agent Skill，并打印本机绝对路径的 MCP 配置。只复制 skill，不改任何 MCP 配置文件。
//
//   node tools/install.mjs                 装到 ~/.claude/skills 与 ~/.agents/skills
//   node tools/install.mjs --all           另外装到本机已安装的其他平台（按其配置目录是否存在判断）
//   node tools/install.mjs --target trae,qoder
//   node tools/install.mjs --dry-run       只显示会做什么（新装 / 替换已有安装 / 跳过），不改任何文件
//   node tools/install.mjs --mcp-only      只打印 MCP 配置
//   node tools/install.mjs --with-chemdraw 另外安装合并进来的 ChemDraw Skill（chemdraw/）及其 Python 运行环境
//   node tools/install.mjs --output-dir /path   打印的 MCP 配置里 OCG_OUTPUT_DIR 用这个目录（相对路径按当前目录解析成绝对路径）
//   node tools/install.mjs --shell powershell   打印的命令行按 PowerShell 加引号（Windows 上默认如此；其他系统默认 posix）
//
// 所有参数先整体检查一遍（未知选项、缺值、空值、重复、平台名），有错就只报错退出，不装任何东西、不打印配置。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const H = os.homedir();
const SKILL = 'organic-chemistry-graph';
const WIN = process.platform === 'win32';

// 平台 → [skills 目录, 判断已安装的目录, 说明]
const TARGETS = {
  claude: ['.claude/skills', '.claude', 'Claude Code（也被 Cursor、Cline 读取）'],
  agents: ['.agents/skills', null, '通用目录：Codex、Gemini CLI、Zed、Kimi Code、Trae 项目级'],
  gemini: ['.gemini/skills', '.gemini', 'Gemini CLI'],
  copilot: ['.copilot/skills', '.copilot', 'GitHub Copilot'],
  windsurf: ['.codeium/windsurf/skills', '.codeium/windsurf', 'Windsurf'],
  cline: ['.cline/skills', '.cline', 'Cline'],
  trae: ['.trae/skills', '.trae', 'Trae 国际版'],
  'trae-cn': ['.trae-cn/skills', '.trae-cn', 'Trae 国内版'],
  lingma: ['.lingma/skills', '.lingma', '通义灵码'],
  qoder: ['.qoder/skills', '.qoder', 'Qoder'],
  codebuddy: ['.codebuddy/skills', '.codebuddy', 'CodeBuddy'],
  kimi: ['.kimi-code/skills', '.kimi-code', 'Kimi Code CLI'],
};

const USAGE = `用法：node tools/install.mjs [选项]
  （不带选项）               把 skill 装到 ~/.claude/skills 与 ~/.agents/skills，并打印各平台的 MCP 配置
  --all                      另外装到本机已安装的其他平台（按其配置目录是否存在判断）
  --target 平台[,平台…]      只装到这些平台：${Object.keys(TARGETS).join(', ')}
  --dry-run                  只显示会做什么（新装 / 替换 / 跳过），不改任何文件
  --mcp-only                 不装 skill，只打印 MCP 配置
  --with-chemdraw            另外用 chemdraw/scripts/install.py 安装 ChemDraw Skill（chemdraw、chemdraw-figures）与其 Python 运行环境
  --output-dir 目录          打印的配置里 OCG_OUTPUT_DIR 用这个目录（相对路径、~/… 都换成绝对路径）
  --shell posix|powershell   打印的命令行按哪种 shell 加引号（默认：Windows 上 powershell，其他系统 posix）
  -h, --help                 显示本说明
带值的选项也可以写成 --output-dir=目录。`;

// ───────── 参数：先全部检查完，再做任何事 ─────────
const FLAGS = ['--all', '--dry-run', '--mcp-only', '--with-chemdraw'];
const VALUED = ['--target', '--output-dir', '--shell'];
const SHELLS = { posix: 'posix', sh: 'posix', bash: 'posix', zsh: 'posix', powershell: 'powershell', pwsh: 'powershell' };

function parseArgs(argv) {
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { opt.help = true; continue; }
    const eq = a.startsWith('--') ? a.indexOf('=') : -1;
    const k = eq > 0 ? a.slice(0, eq) : a;
    if (FLAGS.includes(k)) {
      if (eq > 0) throw new Error(`${k} 不带值`);
      if (opt[k]) throw new Error(`${k} 写了两次`);
      opt[k] = true;
    } else if (VALUED.includes(k)) {
      let v;
      if (eq > 0) v = a.slice(eq + 1);
      else {
        v = argv[i + 1];
        if (v == null || v.startsWith('--')) throw new Error(`${k} 后面要写一个值`);
        i++;
      }
      if (!v.trim()) throw new Error(`${k} 的值不能为空`);
      if (Object.hasOwn(opt, k)) throw new Error(`${k} 写了两次`);
      opt[k] = v;
    } else throw new Error(a.startsWith('-') ? `未知选项 ${a}` : `多余的参数 ${a}（选项都以 -- 开头）`);
  }
  if (opt.help) return opt;
  let names = ['claude', 'agents'];
  if (opt['--target'] != null) {
    if (opt['--all']) throw new Error('--all 与 --target 只能用一个');
    names = [...new Set(opt['--target'].split(',').map(s => s.trim()).filter(Boolean))];
    if (!names.length) throw new Error('--target 后面要写至少一个平台名');
    const bad = names.filter(n => !Object.hasOwn(TARGETS, n));
    if (bad.length) throw new Error(`未知平台 ${bad.join(', ')}；可选：${Object.keys(TARGETS).join(', ')}`);
  } else if (opt['--all']) names = Object.keys(TARGETS).filter(n => n === 'claude' || n === 'agents' || fs.existsSync(path.join(H, TARGETS[n][1])));
  const sk = opt['--shell'] == null ? null : opt['--shell'].trim().toLowerCase();
  const shell = sk == null ? (WIN ? 'powershell' : 'posix') : Object.hasOwn(SHELLS, sk) ? SHELLS[sk] : null;
  if (!shell) throw new Error(`--shell 只能是 posix 或 powershell，收到 ${opt['--shell']}`);
  return { ...opt, names, shell };
}

let opt;
try { opt = parseArgs(process.argv.slice(2)); }
catch (e) { console.error(`${e.message}\n运行 node tools/install.mjs --help 查看用法`); process.exit(1); }
if (opt.help) { console.log(USAGE); process.exit(0); }
const { names, shell } = opt;
const expandHome = p => (p === '~' ? H : /^~[\\/]/.test(p) ? path.join(H, p.slice(2)) : p);
// MCP 客户端启动服务器时的工作目录不确定（桌面客户端常是 /），所以这里一律解析成绝对路径。
const out = path.resolve(expandHome(opt['--output-dir'] || process.env.OCG_OUTPUT_DIR || path.join(H, 'OrganicChemistryGraph')));

const dryRun = !!opt['--dry-run'], mcpOnly = !!opt['--mcp-only'];
const src = path.join(root, 'skills', SKILL);

// ───────── 引擎副本是否同步 ─────────
// 装 skill 时必须同步（否则装进去的是旧引擎）；只打印 MCP 配置时只提醒，不拦。
let syncProblem = null;
try { execFileSync(process.execPath, [path.join(root, 'tools/sync.mjs'), '--check'], { stdio: 'pipe' }); }
catch (e) { syncProblem = String(e.stderr || e.message).trim(); }
if (syncProblem) {
  const msg = `skill / MCP 里的引擎副本没有同步：先运行 node tools/sync.mjs\n${syncProblem}`;
  if (!mcpOnly && !dryRun) { console.error(msg); process.exit(1); }
  console.error(dryRun ? `[dry-run] ${msg}\n[dry-run] 真正运行时会因此停止，不会安装。` : `警告：${msg}`);
}

// ───────── 路径工具 ─────────
const lexists = p => { try { fs.lstatSync(p); return true; } catch { return false; } };
// 解析符号链接后的真实路径；路径本身还不存在时，解析最近的已存在上级再拼回剩下的部分。
function realish(p) {
  const rest = [];
  let cur = path.resolve(p);
  for (;;) {
    try { return path.join(fs.realpathSync.native(cur), ...rest); }
    catch {
      const up = path.dirname(cur);
      if (up === cur) return path.resolve(p);
      rest.unshift(path.basename(cur));
      cur = up;
    }
  }
}
// macOS / Windows 的默认文件系统不区分大小写，比较路径时统一小写。
const fold = p => (process.platform === 'darwin' || WIN ? p.toLowerCase() : p);
const inside = (child, parent) => { const r = path.relative(fold(parent), fold(child)); return r !== '' && !r.startsWith('..') && !path.isAbsolute(r); };
const sameFile = (a, b) => { try { const x = fs.statSync(a), y = fs.statSync(b); return x.dev === y.dev && x.ino === y.ino; } catch { return false; } };
const isOurSkill = dir => {
  const marker = path.join(dir, 'SKILL.md');
  try { return /^name:\s*organic-chemistry-graph\s*$/m.test(fs.readFileSync(marker, 'utf8')); } catch { return false; }
};

// 先判断每个目标会发生什么；--dry-run 打印这份计划，真正运行按同一份计划执行。
const srcReal = realish(src);
function plan(dest) {
  const destReal = realish(dest);
  if (fold(destReal) === fold(srcReal) || sameFile(dest, src)) return { action: 'same', why: '解析符号链接后就是源目录本身（已经链接到仓库），不复制也不删除' };
  if (inside(destReal, srcReal)) return { action: 'refuse', why: `目标在源目录里面（${destReal}），复制会无限递归` };
  if (inside(srcReal, destReal)) return { action: 'refuse', why: `源目录在目标里面（${srcReal}），替换会删掉仓库` };
  if (!lexists(dest)) return { action: 'new' };
  if (!fs.existsSync(dest)) return { action: 'skip', why: '是一个指向不存在位置的符号链接，未改动' };
  if (!fs.statSync(dest).isDirectory() || !isOurSkill(dest)) return { action: 'skip', why: '目录已存在但不是本 skill，未覆盖' };
  return { action: 'replace' };
}

function copyDir(a, b) {
  fs.mkdirSync(b, { recursive: true });
  for (const e of fs.readdirSync(a, { withFileTypes: true })) {
    if (e.name.startsWith('._') || e.name === '.DS_Store') continue; // 外接盘上的 AppleDouble 文件
    const p = path.join(a, e.name), q = path.join(b, e.name);
    if (e.isDirectory()) copyDir(p, q); else fs.copyFileSync(p, q);
  }
}
// 先完整复制到同级临时目录，再换上去：复制中途失败时，原有安装原封不动，不会留下空目录。
function install(dest, replace) {
  const parent = path.dirname(dest);
  fs.mkdirSync(parent, { recursive: true });
  const tmp = path.join(parent, `.${SKILL}.installing-${process.pid}`);
  const old = path.join(parent, `.${SKILL}.old-${process.pid}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  try {
    copyDir(src, tmp);
    if (!isOurSkill(tmp)) throw new Error('复制结果里没有本 skill 的 SKILL.md');
    if (replace) fs.renameSync(dest, old);
    try { fs.renameSync(tmp, dest); }
    catch (e) { if (replace) fs.renameSync(old, dest); throw e; }
  } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
  // 旧版删不掉（比如 Windows 上有文件被占用）不算安装失败：新版已经就位，只提示手动清理。
  if (replace) try { fs.rmSync(old, { recursive: true, force: true }); } catch (e) { console.error(`  提示：旧版没删干净，可手动删除 ${old}（${e.code || e.message}）`); }
}

if (!mcpOnly) {
  console.log(`${dryRun ? '[dry-run] ' : ''}安装 skill：${src}`);
  for (const n of names) {
    const dest = path.join(H, TARGETS[n][0], SKILL);
    const note = TARGETS[n][2];
    const p = plan(dest);
    if (dryRun) {
      const what = { new: '新装', replace: '替换已有安装（其中的本地改动会丢失）', same: `跳过：${p.why}`, skip: `跳过：${p.why}`, refuse: `拒绝：${p.why}` }[p.action];
      console.log(`  [dry-run] ${what} → ${dest}（${note}）`);
      continue;
    }
    if (p.action === 'same' || p.action === 'skip') { console.log(`  跳过 ${dest}：${p.why}`); continue; }
    if (p.action === 'refuse') { console.error(`  拒绝 ${dest}：${p.why}`); process.exitCode = 1; continue; }
    try { install(dest, p.action === 'replace'); }
    catch (e) { console.error(`  ✗ ${dest}：${e.message}`); process.exitCode = 1; continue; }
    console.log(`  ✓ ${dest}（${note}${p.action === 'replace' ? '，已替换旧版' : ''}）`);
  }
  if (!opt['--all'] && opt['--target'] == null) console.log('  需要装到 Trae、通义灵码、Qoder、CodeBuddy、Windsurf、Copilot 等：加 --all');
}

// ───────── ChemDraw Skill（chemdraw/，由它自己的安装器负责 skill 与运行环境）─────────
if (opt['--with-chemdraw'] && !mcpOnly) {
  const agents = names.filter(n => n === 'claude' || n === 'agents');
  const cmd = [path.join(root, 'chemdraw/scripts/install.py'), '--agent', ...(agents.length ? agents : ['claude']), '--runtime', ...(dryRun ? [] : ['--apply'])];
  const py = process.env.OCG_CHEMDRAW_PYTHON || (WIN ? 'python' : 'python3');
  console.log(`${dryRun ? '[dry-run] ' : ''}安装 ChemDraw Skill：${py} ${cmd.join(' ')}`);
  try { execFileSync(py, cmd, { stdio: 'inherit' }); }
  catch (e) { console.error(`  ✗ ChemDraw Skill 安装失败：${e.message}`); process.exitCode = 1; }
}

// ───────── MCP 配置 ─────────
const server = path.join(root, 'mcp', 'server.mjs');
const std = { command: 'node', args: [server], env: { OCG_OUTPUT_DIR: out } };
const PS = shell === 'powershell';
// 命令行里的路径与取值一律加单引号。POSIX shell：单引号内没有任何特殊字符，内部的 ' 写成 '\''。
// PowerShell：内部的 ' 写成 ''；PowerShell 把弯引号 ‘ ’ ‚ ‛ 也当单引号，同样要双写。（cmd.exe 不认单引号，见 docs/platforms.md。）
const q = s => (PS ? `'${s.replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&')}'` : `'${s.replace(/'/g, `'\\''`)}'`);
// npm 全局安装的 claude / codex 在 Windows 上是 .ps1 脚本：PowerShell 调用脚本时把裸的 -- 当成自己的“参数结束”记号吞掉，
// claude 就收不到 --（报 missing required argument 'commandOrUrl'）。加了引号的 '--' 是普通字符串，会原样传过去。
const dd = PS ? "'--'" : '--';
// TOML 基本字符串与 JSON 字符串的转义几乎相同；JSON 不转义 DEL（U+007F），TOML 不允许它裸露。
const toml = s => JSON.stringify(s).replace(/\x7f/g, '\\u007f');
const env = q(`OCG_OUTPUT_DIR=${out}`);
console.log(`
MCP 服务器：${server}
（以下配置可直接粘贴；各平台细节见 docs/platforms.md）

── 通用 JSON（Claude Desktop、Cursor、Windsurf、Gemini CLI、Cline、Trae、通义灵码、Qoder、Kimi Code、Cherry Studio、LM Studio）──
${JSON.stringify({ mcpServers: { [SKILL]: std } }, null, 2)}

── VS Code（.vscode/mcp.json）──
${JSON.stringify({ servers: { [SKILL]: { type: 'stdio', ...std } } }, null, 2)}

── Claude Code ──（名字必须写在 --env 前面：--env 可以跟多个值，会把后面的名字也吞掉）${PS ? "\n（PowerShell：-- 要写成带引号的 '--'，否则 npm 装的 claude.ps1 收不到它；下面已经写好）" : ''}
claude mcp add --scope user ${SKILL} --env ${env} ${dd} node ${q(server)}

── Gemini CLI ──（-e 是数组参数，同样会吞掉后面的词，所以放在最后）
gemini mcp add --scope user ${SKILL} node ${q(server)} --env ${env}

── Codex ──
codex mcp add ${SKILL} --env ${env} ${dd} node ${q(server)}
# 或写进 ~/.codex/config.toml：
[mcp_servers.${SKILL}]
command = "node"
args = [${toml(server)}]

[mcp_servers.${SKILL}.env]
OCG_OUTPUT_DIR = ${toml(out)}

── Zed（settings.json）──
${JSON.stringify({ context_servers: { [SKILL]: std } }, null, 2)}

── 远程（Dify、扣子、claude.ai、ChatGPT、百炼……）──
node ${q(server)} --http --port 8848     # 然后见 docs/platforms.md 第 4 节`);
