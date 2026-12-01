// 把 skill 打成 dist/organic-chemistry-graph.zip（claude.ai「上传技能」、Coze / 其他平台导入用）。
// 依赖系统的 zip 命令（macOS / Linux 自带；Windows 用 PowerShell Compress-Archive 手动打包同一目录）。
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try { execFileSync(process.execPath, [path.join(root, 'tools/sync.mjs'), '--check'], { stdio: 'inherit' }); }
catch { process.exit(1); } // sync.mjs 已经把没同步的文件列出来了
const out = path.join(root, 'dist', 'organic-chemistry-graph.zip');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.rmSync(out, { force: true });
try { execFileSync('zip', ['-r', '-X', '-q', out, 'organic-chemistry-graph', '-x', '*/._*', '*/.DS_Store', '._*'], { cwd: path.join(root, 'skills'), stdio: 'inherit' }); }
catch (e) {
  if (e.code !== 'ENOENT') throw e;
  console.error('找不到 zip 命令。Windows 上请在仓库根目录的 PowerShell 里运行：\n  Compress-Archive -Path skills\\organic-chemistry-graph -DestinationPath dist\\organic-chemistry-graph.zip -Force');
  process.exit(1);
}
console.log(JSON.stringify({ written: path.relative(root, out), bytes: fs.statSync(out).size }));
