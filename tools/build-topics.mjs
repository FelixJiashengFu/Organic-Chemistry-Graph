// 跨平台构建由 spec 驱动的专题。仅 page 需要可选的 NVKChem，核验报告始终由 OCG 生成。
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const cli = 'skills/organic-chemistry-graph/scripts/ochem.mjs';
const topics = ['fischer-esterification', 'aldol-condensation', 'eas-bromination', 'diels-alder', 'alkene-hbr-addition'];
const flags = process.argv.slice(2);
if (flags.length > 1 || (flags.length && flags[0] !== '--nvkchem')) {
  console.error('用法：node tools/build-topics.mjs [--nvkchem]');
  process.exit(1);
}

function ochem(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

if (!flags.length) console.warn('本次仅生成 OCG 视图。发布带 NVKChem 的双视图请运行 npm run build:topics:nvkchem。');

for (const id of topics) {
  const dir = `topics/${id}`;
  ochem('page', `${dir}/spec.json`, '-o', `${dir}/index.html`, '--home', '../../index.html', ...flags);
  ochem('verify', `${dir}/spec.json`, '-o', `${dir}/verification.json`);
}
