// Python 发行包（pyproject.toml、python/organic_chemistry_reaction/）与其余各处的版本号、打包清单保持一致。
// 构建 wheel 并装进干净虚拟环境的冒烟测试在 tools/check-python-dist.py（CI 的 python-package 工作流里运行）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(repo, rel), 'utf8').replace(/\r\n?/g, '\n');
const pyproject = read('pyproject.toml');

// 只解析本文件用到的几种 TOML 写法：key = "x" 与 "表名" 下的 key = [ "a", "b" ]（可跨行）。
function tomlString(key) {
  const m = pyproject.match(new RegExp(`^${key}\\s*=\\s*"([^"]*)"`, 'm'));
  return m && m[1];
}
function tomlList(table, key) {
  const start = pyproject.indexOf(`[${table}]`);
  assert.ok(start >= 0, `pyproject.toml 缺少 [${table}]`);
  const body = pyproject.slice(start).split(/\n\[/)[0];
  const m = body.match(new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=\\s*\\[([\\s\\S]*?)\\]`, 'm'));
  assert.ok(m, `[${table}] 里没有 ${key}`);
  return [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);
}
const glob = pattern => new RegExp('^' + pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*') + '$');
const covered = (patterns, rel) => patterns.some(p => glob(p).test(rel));

test('pyproject、Python 包、package.json、MCP、core 与 SKILL.md 的版本号一致', () => {
  const version = JSON.parse(read('package.json')).version;
  assert.equal(tomlString('version'), version, 'pyproject.toml');
  assert.equal(read('python/organic_chemistry_reaction/__init__.py').match(/^__version__ = "([^"]+)"/m)?.[1], version, '__version__');
  assert.equal(JSON.parse(read('mcp/package.json')).version, version, 'mcp/package.json');
  assert.equal(read('core/index.js').match(/VERSION = '([^']+)'/)?.[1], version, 'core/index.js');
  assert.equal(read('skills/organic-chemistry-graph/SKILL.md').match(/^\s+version: (\S+)/m)?.[1], version, 'SKILL.md');
});

test('wheel 带上 MCP 包与 skill 运行需要的每个文件', () => {
  const mcpData = tomlList('tool.setuptools.package-data', '"organic_chemistry_reaction.mcp"');
  for (const entry of JSON.parse(read('mcp/package.json')).files) {
    const dir = path.join(repo, 'mcp', entry);
    const files = entry.endsWith('/') ? fs.readdirSync(dir).filter(f => !f.startsWith('._')).map(f => entry + f) : [entry];
    for (const f of files) assert.ok(covered(mcpData, f), `pyproject.toml 的 mcp package-data 漏了 mcp/${f}`);
  }
  const skillData = tomlList('tool.setuptools.package-data', '"organic_chemistry_reaction.skill"');
  const skill = path.join(repo, 'skills/organic-chemistry-graph');
  const walk = dir => fs.readdirSync(path.join(skill, dir), { withFileTypes: true }).flatMap(e =>
    e.name.startsWith('.') ? [] : e.isDirectory() ? walk(path.posix.join(dir, e.name)) : [path.posix.join(dir, e.name)]);
  for (const f of walk('.').map(f => f.replace(/^\.\//, ''))) {
    assert.ok(covered(skillData, f), `pyproject.toml 的 skill package-data 漏了 skills/organic-chemistry-graph/${f}`);
  }
});

test('Python 命令名与 npm bin 对得上，入口函数存在', () => {
  const scripts = Object.fromEntries([...pyproject.split('[project.scripts]')[1].split(/\n\[/)[0]
    .matchAll(/^([\w-]+)\s*=\s*"([\w.]+):(\w+)"/gm)].map(m => [m[1], [m[2], m[3]]]));
  for (const bin of Object.keys(JSON.parse(read('package.json')).bin)) assert.ok(scripts[bin], `缺少命令 ${bin}`);
  assert.ok(scripts['organic-chemistry-reaction-mcp']);
  const cli = read('python/organic_chemistry_reaction/cli.py');
  for (const [mod, fn] of Object.values(scripts)) {
    assert.equal(mod, 'organic_chemistry_reaction.cli');
    assert.match(cli, new RegExp(`^def ${fn}\\(`, 'm'), `cli.py 没有 ${fn}`);
  }
});
