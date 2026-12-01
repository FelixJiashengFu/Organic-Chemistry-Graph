// 生成 playground/index.html：在浏览器里输入 SMILES，现场画结构式、算分子式与电子账、查反应守恒。
// 把 core/ 的模块按依赖顺序内联成一个脚本（去掉 import / export），页面单文件、离线可开。
// 运行：node tools/build-playground.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { externalResources } from '../core/page.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const order = ['elements.js', 'smiles.js', 'chem.js', 'layout.js', 'svg.js'];
// 先把换行统一成 LF（Windows 默认的 CRLF 检出会让按 \n 匹配的 import 行原样留下），再去掉 import / export。
const lf = s => s.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const strip = s => s.replace(/^import\s+(?:[^'";]*?\s+from\s+)?['"][^'"\n]+['"][ \t]*;?[ \t]*\n/gm, '').replace(/^export (?=(?:async\s+)?function\b|const\b|class\b|let\b|var\b)/gm, '');
const lib = order.map(f => `// ── core/${f} ──\n` + strip(lf(fs.readFileSync(path.join(root, 'core', f), 'utf8')))).join('\n');
if (/^\s*(import|export)\b/m.test(lib)) throw new Error('内联后还有 import / export');

const page = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<meta name="description" content="在浏览器里输入 SMILES：现场画骨架式、算分子式 / 分子量 / 不饱和度、逐原子电子账，并检查反应式守恒。离线可用。">
<title>结构式工作台｜有机化学图解</title>
<style>
:root{--paper:#f6f5f1;--surface:#fff;--surface-2:#efede7;--ink:#1c1e22;--ink-soft:#5c6068;--rule:#dbd7cc;--accent:#c23b28;--wash:#f6e3de;--link:#2a66ad;--arrow:#e24b4a;--ok:#1f7a4d;--warn:#a5640b;--bad:#c23b28;
--p-fill:#eeedfe;--p-line:#534ab7;--t-fill:#e1f5ee;--t-line:#0f6e56;--a-fill:#fdf1d8;--a-line:#a5640b;--b-fill:#e3eefc;--b-line:#2a66ad;
--display:"Songti SC","Noto Serif CJK SC","Source Han Serif SC",Georgia,serif;--body:"PingFang SC","Microsoft YaHei","Noto Sans CJK SC",system-ui,-apple-system,"Segoe UI",sans-serif;--mono:ui-monospace,SFMono-Regular,Consolas,Menlo,monospace;color-scheme:light}
@media (prefers-color-scheme:dark){:root{--paper:#111316;--surface:#181b20;--surface-2:#1f2329;--ink:#e9e7e2;--ink-soft:#9ca1a9;--rule:#2c3138;--accent:#ff7b62;--wash:#2f1a16;--link:#6ea8ff;--arrow:#ff6b66;--ok:#5dcaa5;--warn:#f0b45a;--bad:#ff7b62;--p-fill:#3c3489;--p-line:#afa9ec;--t-fill:#085041;--t-line:#5dcaa5;--a-fill:#4a3510;--a-line:#f0b45a;--b-fill:#173459;--b-line:#6ea8ff;color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--body);font-size:15px;line-height:1.7}
.wrap{max-width:960px;margin:0 auto;padding-inline:16px}
header{padding-block:40px 24px;border-bottom:1px solid var(--rule)}
.brand{font-family:var(--mono);font-size:11.5px;letter-spacing:.16em;color:var(--accent);margin:0 0 18px}.brand a{color:inherit;text-decoration:none}
h1{font-family:var(--display);font-weight:600;font-size:clamp(26px,5vw,40px);margin:0 0 8px}
header p{color:var(--ink-soft);margin:0;max-width:66ch}
h2{font-family:var(--display);font-weight:600;font-size:20px;margin:32px 0 10px}
label{display:block;font-size:13px;color:var(--ink-soft);margin:0 0 4px}
input[type=text]{width:100%;font:15px var(--mono);padding:9px 12px;border:1px solid var(--rule);border-radius:6px;background:var(--surface);color:var(--ink)}
input[type=text]:focus{outline:2px solid var(--link);outline-offset:1px}
.row{display:grid;grid-template-columns:1fr 220px;gap:12px}
@media (max-width:640px){.row{grid-template-columns:1fr}}
.opts{display:flex;flex-wrap:wrap;gap:14px;margin:10px 0 0;font-size:13px;color:var(--ink-soft)}
.ex{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0}
.ex button{font:12px var(--body);border:1px solid var(--rule);background:var(--surface);color:var(--ink);border-radius:999px;padding:3px 11px;cursor:pointer}
.ex button:hover{background:var(--surface-2)}
.card{background:var(--surface);border:1px solid var(--rule);border-radius:8px;padding:16px;margin-top:14px}
.fig{text-align:center;overflow-x:auto;min-height:120px}
.fig svg{max-width:100%;height:auto}
.kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-top:12px}
.kv div{background:var(--surface-2);border-radius:6px;padding:8px 10px}.kv b{display:block;font-size:11px;color:var(--ink-soft);font-weight:400}.kv span{font-family:var(--mono);font-size:15px}
ul.is{list-style:none;padding:0;margin:12px 0 0;font-size:13.5px}
ul.is li{padding:3px 0 3px 22px;position:relative}ul.is li::before{position:absolute;left:4px;font-weight:700}
ul.is .error::before{content:"✗";color:var(--bad)}ul.is .warning::before{content:"!";color:var(--warn)}ul.is .info::before{content:"i";color:var(--link)}ul.is .pass::before{content:"✓";color:var(--ok)}
ul.nt{margin-top:4px;font-size:12.5px;color:var(--ink-soft)}ul.nt:empty{display:none}
.err{color:var(--bad);font-size:14px}
table{border-collapse:collapse;width:100%;font-size:13px;margin-top:12px}th,td{border:1px solid var(--rule);padding:4px 8px;text-align:left}th{background:var(--surface-2);font-weight:600}
.tw{overflow-x:auto}
code{font-family:var(--mono);font-size:.9em;background:var(--surface-2);padding:0 4px;border-radius:3px}
footer{border-top:1px solid var(--rule);margin-top:44px;padding-block:20px 44px;font-size:12px;color:var(--ink-soft)}
</style>
</head>
<body>
<header><div class="wrap">
<p class="brand"><a href="../index.html">ORGANIC CHEMISTRY GRAPH</a></p>
<h1>结构式工作台</h1>
<p>输入 SMILES，现场画出骨架式，并由同一份数据算出分子式、分子量、不饱和度（与共振式写法无关）与逐原子电子账（非键电子 = 价电子 − 形式电荷 − 键级和）。原子映射号（如 <code>[OH:3]</code>）可加彩色追踪圈。所有计算都在本页完成，离线可用。</p>
</div></header>
<main class="wrap">
<h2>分子</h2>
<div class="row">
<div><label for="smi">SMILES</label><input type="text" id="smi" value="COc1ccccc1C(=O)O" spellcheck="false" autocomplete="off" autocapitalize="off"></div>
<div><label for="hl">追踪圈（映射号:颜色）</label><input type="text" id="hl" value="" placeholder="1:purple,4:teal" spellcheck="false"></div>
</div>
<div class="opts"><label><input type="checkbox" id="lp" checked> 孤对电子</label><label><input type="checkbox" id="mp"> 显示映射号</label></div>
<div class="ex" id="ex"></div>
<div class="card"><div class="fig" id="fig"></div><div class="kv" id="kv"></div><ul class="is" id="is"></ul><ul class="is nt" id="nt"></ul>
<details><summary style="cursor:pointer;font-size:13px;color:var(--ink-soft);margin-top:10px">逐原子电子账</summary><div class="tw"><table id="tb"></table></div></details></div>

<h2>反应守恒</h2>
<label for="rx">反应 SMILES（反应物&gt;&gt;产物，或 反应物&gt;试剂&gt;产物）</label>
<input type="text" id="rx" value="CC(=O)O.OCC>>CC(=O)OCC.O" spellcheck="false" autocomplete="off">
<div class="card" id="rxo"></div>
</main>
<footer><div class="wrap">Organic Chemistry Graph 机理引擎 · 与 MCP 服务器、Agent Skill 共用同一份代码（core/）</div></footer>
<script>
${lib}
(function(){
  var $=function(id){return document.getElementById(id)};
  var EX=[['邻甲氧基苯甲酸','COc1ccccc1C(=O)O'],['环己基苯','C1CCCCC1c1ccccc1'],['硝基苯','[O-][N+](=O)c1ccccc1'],['叔丁基正离子','C[C+](C)C'],['甲基自由基','[CH3]'],['重氮甲烷','C=[N+]=[N-]'],['吡啶','c1ccncc1'],['四面体中间体','C[C:1]([OH:3])([O:2][H:9])[O+:4]([H:6])CC'],['RuO₄','O=[Ru](=O)(=O)=O']];
  EX.forEach(function(e){var b=document.createElement('button');b.type='button';b.textContent=e[0];b.onclick=function(){$('smi').value=e[1];$('hl').value=/:\\d/.test(e[1])?'1:purple,4:teal':'';run()};$('ex').appendChild(b)});
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function hl(){var o={};$('hl').value.split(',').forEach(function(p){var a=p.trim().split(':');if(a[0])o[+a[0]]=a[1]||'purple'});return o}
  function run(){
    var s=$('smi').value.trim();
    try{
      var svg=renderMolecule(s,{highlight:hl(),lonePairs:$('lp').checked?undefined:false,showMaps:$('mp').checked});
      var a=analyze(s);
      $('fig').innerHTML=svg;
      // 不饱和度与共振式写法无关；图上直接数的“环 + π 键”随画法变，只在两者不同时另列；notes 是引擎对所用约定的说明
      var kv=[['分子式',a.display],['分子量',a.molecularWeight],['单同位素质量',a.monoisotopicMass],['不饱和度',a.unsaturation]];
      if(typeof a.ringsPlusPi==='number'&&a.ringsPlusPi!==a.unsaturation)kv.push(['环 + π 键（按此画法）',a.ringsPlusPi]);
      kv.push(['电子总数',a.electrons+'（'+(a.electrons%2?'奇':'偶')+'）'],['组分',a.species.map(function(x){return x.display}).join(' + ')]);
      $('kv').innerHTML=kv.map(function(k){return '<div><b>'+esc(k[0])+'</b><span>'+esc(k[1])+'</span></div>'}).join('');
      $('is').innerHTML=a.issues.length?a.issues.map(function(x){return '<li class="'+x.level+'">'+esc(x.msg)+'</li>'}).join(''):'<li class="pass">每个原子的价层与形式电荷都自洽</li>';
      $('nt').innerHTML=(a.notes||[]).map(function(n){return '<li class="info">'+esc(n)+'</li>'}).join('');
      $('tb').innerHTML='<tr><th>#</th><th>元素</th><th>映射号</th><th>电荷</th><th>H</th><th>孤对</th><th>单电子</th><th>价层电子</th></tr>'+a.atoms.map(function(t){return '<tr><td>'+t.index+'</td><td>'+t.el+'</td><td>'+(t.map==null?'':t.map)+'</td><td>'+t.charge+'</td><td>'+t.h+'</td><td>'+(t.lonePairs==null?'—':t.lonePairs)+'</td><td>'+(t.unpaired||'')+'</td><td>'+(t.shellElectrons==null?'—':t.shellElectrons)+'</td></tr>'}).join('');
    }catch(e){$('fig').innerHTML='<p class="err">'+esc(e.message)+'</p>';$('kv').innerHTML='';$('is').innerHTML='';$('nt').innerHTML='';$('tb').innerHTML=''}
    try{history.replaceState(null,'','#'+encodeURIComponent(s))}catch(e){}
  }
  function runRx(){
    try{var r=checkReaction($('rx').value.trim());
      $('rxo').innerHTML='<ul class="is"><li class="'+(r.balanced?'pass':'error')+'">'+(r.balanced?'守恒':'不守恒')+'：左 '+esc(r.left.formula)+'（电荷 '+r.left.charge+'，电子 '+r.left.electrons+'） → 右 '+esc(r.right.formula)+'（电荷 '+r.right.charge+'，电子 '+r.right.electrons+'）</li>'+r.issues.map(function(x){return '<li class="'+x.level+'">'+esc(x.msg)+'</li>'}).join('')+'</ul>';
    }catch(e){$('rxo').innerHTML='<p class="err">'+esc(e.message)+'</p>'}
  }
  ['smi','hl'].forEach(function(id){$(id).addEventListener('input',run)});['lp','mp'].forEach(function(id){$(id).addEventListener('change',run)});
  $('rx').addEventListener('input',runRx);
  if(location.hash.length>1){try{$('smi').value=decodeURIComponent(location.hash.slice(1))}catch(e){}}
  run();runRx();
})();
</script>
</body>
</html>
`;
// 本文件自己若是 CRLF 检出，模板里的换行也会是 CRLF；输出统一成 LF，生成结果与平台无关。
const html = lf(page);
const ext = externalResources(html);
if (ext.length) throw new Error('页面引用了在线资源：' + ext.join(', '));
fs.mkdirSync(path.join(root, 'playground'), { recursive: true });
fs.writeFileSync(path.join(root, 'playground', 'index.html'), html);
console.log(JSON.stringify({ written: 'playground/index.html', bytes: Buffer.byteLength(html) }));
