# Organic Chemistry Graph｜有机化学图解

有机化学反应机理与合成路线的交互图解。结构式、形式电荷、单电子和弯箭头都由页内脚本手绘成 SVG；页面画出的每一个结构都由脚本重新读取，逐原子检查价键、补齐隐含氢算分子式、核对每一步的元素与电荷守恒。

在线阅读：<https://felixjiashengfu.github.io/Organic-Chemistry-Graph/>

## 专题

| 专题 | 内容 | 关键词 |
|---|---|---|
| [`birch-anisic-acid-steps`](./topics/birch-anisic-acid-steps/) | 邻甲氧基苯甲酸 → 2-丁基环己-2-烯酮：11 帧分步机理、原子记账、常见错误 | Birch 还原–烷基化、烯醇醚水解、β-酮酸脱羧、互变异构 |
| [`birch-anisic-acid-animation`](./topics/birch-anisic-acid-animation/) | 同一路线的 13 幕 2D 机理动画，每个原子全程可追踪 | 关键帧插值、弯箭头逐笔画出、逐幕守恒核验 |
| [`ruo4-phenyl-to-cooh`](./topics/ruo4-phenyl-to-cooh/) | 环己基苯 → 环己甲酸（RuCl₃ / NaIO₄）：11 帧分步机理 + 9 幕 3D 球棍动画，Ru 价态与 28 个电子记账 | RuO₄ 催化氧化、[3+2] 环加成、钌酸酯碎裂、芳环降解、氧化脱羧、Sharpless 条件 |
| [`fischer-esterification`](./topics/fischer-esterification/) | 乙酸 + 乙醇 → 乙酸乙酯：7 帧 PADPED 机理，12 根弯箭头的键级变化逐帧与结构对照；首个由机理引擎从 JSON 规格生成的专题 | 酸催化酯化、四面体中间体、质子转移、原子映射追踪 |
| [`aldol-condensation`](./topics/aldol-condensation/) | 乙醛 → 巴豆醛：6 帧碱催化羟醛加成–E1cb 脱水机理，14 根弯箭头，核验 39/39 | 烯醇负离子、C–C 成键、E1cb 消除、共轭烯醛 |
| [`eas-bromination`](./topics/eas-bromination/) | 苯 + Br₂ / FeBr₃ → 溴苯：4 帧亲电芳香取代机理，5 根弯箭头，核验 21/21 | Lewis 酸活化、Wheland σ-络合物、芳构化恢复、凯库勒式 |
| [`diels-alder`](./topics/diels-alder/) | 1,3-丁二烯 + 丙烯醛 → 环己-3-烯甲醛：3 帧协同 [4+2] 环加成，核验 11/11 | s-trans / s-cis 构象、协同闭环、Woodward–Hoffmann、FMO |
| [`alkene-hbr-addition`](./topics/alkene-hbr-addition/) | 丙烯 + HBr → 2-溴丙烷：3 帧亲电加成机理，3 根弯箭头，核验 12/12 | Markovnikov 区域选择性、仲碳正离子、超共轭 |

## 机理引擎 · Agent Skill · MCP 服务器

本库的绘图与核验规则抽成了一个零依赖引擎 [`core/`](./core/)（Node ≥ 18 / Deno / 浏览器通用），并以三种形式提供：

| 形式 | 位置 | 用途 |
|---|---|---|
| 结构式工作台 | [`playground/`](./playground/)（[在线](https://felixjiashengfu.github.io/Organic-Chemistry-Graph/playground/)） | 浏览器里输入 SMILES：画骨架式、导出 SVG、算分子式/分子量/不饱和度/Ertl TPSA/官能团/IR 与 pKa 参考、查反应守恒、双分子相似度对比、在线核验与导出机理页 |
| Agent Skill | [`skills/organic-chemistry-graph/`](./skills/organic-chemistry-graph/) | 给 Claude Code、Codex 等支持 `SKILL.md` 的智能体：命令行 `ochem`（含 `groups` / `compare`）+ 绘图规则 + 规格格式 |
| MCP 服务器 | [`mcp/`](./mcp/)（[专页](https://felixjiashengfu.github.io/Organic-Chemistry-Graph/mcp/)） | 给几乎所有支持 MCP 的 AI 客户端（stdio / Streamable HTTP / SSE）：共 16 个工具，新增官能团/IR/pKa/TPSA、Morgan 对比与免 Key 开源 OPSIN / PubChem 检索；接入方法见 [`docs/platforms.md`](./docs/platforms.md) |

引擎能做的事：

- **分析分子与开源化学信息学描述符**：SMILES（含电荷、映射号、同位素标记 `[13C]` / `[2H]`、芳香小写自动凯库勒化）→ 分子式、分子量、单同位素质量、不饱和度、电子总数；逐原子算非键电子（价电子 − 形式电荷 − 键级和），抓出超八隅体、负的非键电子、未声明的自由基；**`core/descriptors.js` 新增** Hückel 芳香环检测、30+ 有机官能团无歧义识别、Ertl TPSA、Lipinski 规则、逐原子杂化、潜在立体中心、教学参考 IR 吸收峰与参考 pKa 区间、Morgan 圆形指纹 Tanimoto 相似度与结构对比。**不饱和度与共振式写法无关**：同一个分子换一种共振式、把形式电荷画在别的原子上，结果不变（DMSO 写成 `CS(C)=O` 或 `C[S+](C)[O-]` 都是 0）；对普通的中性分子它就是 环数 + π 键数；有扩展价层的高价原子（S、P 等）时，再减去超出八隅体的电子对数（所以 DMSO 是 0、SF₆ 是 −2）。离子、自由基、同位素等用到特殊约定时，结果的 `notes` 会写明；图上直接数的 环 + π 键另在 `ringsPlusPi`（随画法变）；
- **开源公共化学服务（MCP 内置）**：免 Key 接入 EMBL-EBI OPSIN（系统 IUPAC 名 → SMILES）与 NCBI PubChem PUG REST / PUG View（物化属性、XLogP、GHS 安全象形图与 H/P 语句、2D 相似结构检索），并经本地引擎复算核验；
- **画结构式**：本库画风的骨架式 SVG（⊕ / ⊖、成对小点孤对、单点自由基、紫 / 青追踪圈），颜色跟随浅色 / 深色主题；
- **核验机理**：一份 JSON 规格（每帧的物种 + 弯箭头）→ 逐帧电子账、箭头出发点是否真有电子、相邻帧元素 / 电荷 / 电子守恒，并 **按弯箭头推算下一帧每个映射原子的键级增减和非键电子增减（每对电子最后落在哪个原子上），与实际画出的结构逐一对照**——异裂箭头指反、成对箭头画出两个自由基、没画箭头的 H 迁移都会被抓出；结论只由箭头的 `from` / `to` 决定，与版面无关；
- **生成页面**：核验通过后输出单文件、离线可开的交互机理页（遵守下面的本库规则）。

```bash
node skills/organic-chemistry-graph/scripts/ochem.mjs analyze "COc1ccccc1C(=O)O"
node skills/organic-chemistry-graph/scripts/ochem.mjs groups  "CC(=O)Oc1ccccc1C(=O)O"
node skills/organic-chemistry-graph/scripts/ochem.mjs compare "CCO" "COC"
node skills/organic-chemistry-graph/scripts/ochem.mjs check   "CC(=O)O.OCC>>CC(=O)OCC.O"
node skills/organic-chemistry-graph/scripts/ochem.mjs page    topics/fischer-esterification/spec.json -o /tmp/fischer.html
node mcp/server.mjs            # MCP（stdio）
node mcp/server.mjs --http     # MCP（http://127.0.0.1:8848/mcp，SSE：/sse）
node tools/install.mjs         # 安装 skill，并打印各平台的 MCP 配置（先加 --dry-run 看会做什么）
npm run build:topics           # 核验并生成全部 spec 驱动专题
npm test                       # 引擎、描述符、机理、渲染、MCP、工具脚本的测试
```

改了 `core/` 之后运行 `node tools/sync.mjs`，把引擎复制进 `mcp/lib/` 与 `skills/…/scripts/lib/`（两者都要能单独分发），并重新生成专题目录 `catalog.json`；`npm test` 会检查是否同步。`.gitattributes` 把源文件固定为 LF；在 Windows 上即使检出成了 CRLF，`sync.mjs` 与 `build-playground.mjs` 也按统一换行后的内容比较与生成。

## 课程资料

| 目录 | 内容 |
|---|---|
| [`courses/chmb42`](./courses/chmb42/) | UTSC CHMB42 有机化学 II：大纲（2026 夏、2015 冬）、CHMB41 复习清单、第 4 讲红外光谱、2010/2018/2019/2022 夏季期末与答案、FSG 练习、实验 4 资料、报告模板与本人报告、研究信息图。在线目录：[`courses/chmb42/index.html`](https://felixjiashengfu.github.io/Organic-Chemistry-Graph/courses/chmb42/) |

## 结构

```
Organic-Chemistry-Graph/
├── index.html                                   目录页（浅色／深色自适应）
├── README.md
├── .nojekyll
├── package.json                                 npm test / sync / build 脚本（零运行时依赖）
├── .gitattributes                               源文件一律 LF
├── core/                                        机理引擎：elements smiles chem layout svg descriptors mechanism page
├── playground/index.html                        结构式工作台（由 tools/build-playground.mjs 生成）
├── skills/organic-chemistry-graph/              Agent Skill：SKILL.md、scripts/ochem.mjs、references/、assets/
├── mcp/                                         MCP 服务器：server.mjs、index.html、lib/（引擎副本）、docs/、catalog.json
├── docs/platforms.md                            各家 AI 平台的接入方法
├── tools/                                       sync.mjs、build-playground.mjs、pack-skill.mjs、install.mjs
├── tests/                                       node --test：引擎（含反例）、描述符、机理核验、渲染、MCP（stdio / HTTP / SSE）、tools/ 与 ochem 命令行
├── courses/
│   └── chmb42/                                  课程原始文件：index.html 目录页 + README.md + course-info/ lectures/ exams/ study-groups/ labs/
└── topics/
    ├── birch-anisic-acid-steps/
    │   ├── index.html                           单文件专题页，可离线打开（由 source/build.mjs 生成）
    │   ├── README.md                            内容、分层、来源与核验
    │   ├── preview.png / preview-mobile.png
    │   ├── verification.json                    source/verify.mjs 的结构与守恒核验
    │   ├── qa-browser.json                      source/qa-browser.mjs 的浏览器验收
    │   ├── package.json                         构建 / 核验脚本依赖（playwright-core）
    │   └── source/
    │       ├── problem.png                      用户原图（题目截图）
    │       ├── page.html                        页面模板（样式与正文）
    │       ├── mech.js                          结构式绘制引擎 + 11 帧数据，页面与核验脚本共用
    │       ├── app.js                           翻页交互
    │       ├── build.mjs                        合成 index.html，拒绝任何在线资源
    │       ├── verify.mjs                       读取每帧画出的结构：价键、分子式、守恒、结构判断
    │       └── qa-browser.mjs                   真实浏览器里逐帧核对
    ├── birch-anisic-acid-animation/
    │   ├── （同上）
    │   └── source/
    │       ├── problem.png
    │       ├── page.html
    │       ├── anim.js                          13 幕关键帧数据 + 插值渲染，页面与核验脚本共用
    │       ├── app.js                           播放控制
    │       ├── build.mjs
    │       ├── verify.mjs                       39 个关键帧的价键、守恒、原子去向；全程逐帧渲染
    │       └── qa-browser.mjs
    ├── fischer-esterification/                  spec.json → index.html + verification.json（引擎生成）
    ├── aldol-condensation/                      spec.json → index.html + verification.json（引擎生成）
    ├── eas-bromination/                         spec.json → index.html + verification.json（引擎生成）
    ├── diels-alder/                             spec.json → index.html + verification.json（引擎生成）
    ├── alkene-hbr-addition/                     spec.json → index.html + verification.json（引擎生成）
    └── ruo4-phenyl-to-cooh/
        ├── index.html                           2D 分步机理 + 3D 动画在同一页
        ├── verification.json / verification-3d.json
        ├── （其余同上）
        └── source/
            ├── problem.png
            ├── page.html
            ├── mech.js                          2D 结构式引擎 + 11 帧数据
            ├── app.js                           2D 翻页交互
            ├── mech3d.js                        3D 关键帧：只写拓扑，坐标由位置松弛算出
            ├── render3d.js                      3D 时间轴、插值与 SVG 渲染
            ├── app3d.js                         3D 播放器
            ├── build.mjs
            ├── verify.mjs                       2D：价键、守恒、Ru 氧化态、逐步电子数
            ├── verify3d.mjs                     3D：显式氢价键、与 2D 分子式对照、进出场原子、几何质量
            └── qa-browser.mjs
```

## 本库规则

1. **页面不得依赖在线资源**：不引用 CDN、在线字体或第三方库（中文使用本地字体栈）。结构式用页内脚本画成 SVG，不贴位图。单个 `index.html` 下载后即可离线阅读；参考文献外链除外。`build.mjs` 发现外链资源会拒绝构建。
2. **结构与守恒必须可复算**：页面上画出的每个结构都要由 `verify.mjs` 从同一份数据重新读取——逐原子检查价键与形式电荷、按电子数奇偶核对自由基、补齐隐含氢算分子式；每一步的元素与电荷必须守恒（未画出的副产物在脚本里声明）；页面上的结构判断（共轭与否、区域选择性、原子去向等）也要有对应检查。
3. **弯箭头约定**：红色弯箭头 = 一对电子的流向，从电子对（孤对电子、负电荷或键）出发，指向接受电子的原子或新键位置。从键 `[A, B]` 出发、去与别的原子 X 成键时，必须写明是哪一端成键：`to: [B, X]`（先写源键里与 X 成新键的那一端；如丙烯 π 键的 C1 进攻 HBr 的 H：`from: [C1, C2]`、`to: [C1, H]`）；写成 `to: X` 看不出谁与 X 成键，核验直接报错。核验同时对照键级变化和每对电子的去向，细则见 [`conventions.md`](./skills/organic-chemistry-graph/references/conventions.md) §3。单个电子用红色 e⁻ 小球表示，不画鱼钩箭头；被追踪的原子用紫 / 青圈。
4. **分层标注**：分清 用户原图 / 精确（脚本核验）/ 文献 / 教学示意（理想化几何、所选共振式、动画插值路径与时长等），不把示意写成实测。
5. **术语中英对照**：名词与动词都标注，页末汇总为术语表。
6. 只有 `main` 分支，每次提交直接推送到 `main`。

## 本地构建与核验

本机只需 [Deno](https://deno.com) 2（或 Node ≥ 18）：

```bash
cd topics/birch-anisic-acid-steps        # 或 birch-anisic-acid-animation、ruo4-phenyl-to-cooh（后者另有 verify3d.mjs）
deno install
deno run -A source/verify.mjs      # 结构与守恒核验 → verification.json
deno run -A source/build.mjs       # 生成 index.html
deno run -A source/qa-browser.mjs  # 浏览器验收 → qa-browser.json、preview*.png（需本机 Chromium / Chrome / Edge）
```

## 许可证

代码、文档、专题页面与 Agent Skill 按 [MIT 许可证](LICENSE) 发布。`courses/` 下的课程资料（教学大纲、讲义、往年试题等）版权归原作者与学校，不在 MIT 许可范围内。
