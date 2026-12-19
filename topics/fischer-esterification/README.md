# Fischer 酯化：乙酸 + 乙醇 → 乙酸乙酯

酸催化下羧酸与醇缩合成酯的 7 帧分步机理（PADPED：质子化、加成、去质子、质子化、消除、去质子），12 根成对弯箭头。紫圈追踪羰基碳 C1，青圈追踪乙醇氧 O4——它留在酯里，离去的水带走原羧基上的 O3。这是本库第一个完全由 **机理引擎**（`core/`）从一份 JSON 规格生成并核验的专题。

在线阅读：<https://felixjiashengfu.github.io/Organic-Chemistry-Reaction/topics/fischer-esterification/>

## 文件

| 文件 | 内容 |
|---|---|
| `spec.json` | 机理规格：7 帧的物种（带原子映射号的 SMILES）、弯箭头、讲解、分层、术语、参考文献 |
| `index.html` | 由 `ochem page` 生成的单文件页面，离线可开 |
| `verification.json` | 由 `ochem verify` 生成的逐项核验结果 |

## 分层

| 层 | 内容 |
|---|---|
| 精确（脚本核验） | 每个物种的分子式与电子账；7 帧体系总组成恒为 C₄H₁₃O₄⁺（68 个电子）；6 次帧间变化的键级增减全部由弯箭头推出并与下一帧对上 |
| 文献 | 机理路径（PADPED）与 H₃O⁺ 作为质子来源的写法，见 Clayden 第 10 章 |
| 教学示意 | 结构的二维排布由引擎自动布局；三个氧之间的质子交换只画了通向产物的一条 |

## 核验（42 / 42）

- 18 个物种：逐原子非键电子 ≥ 0、价层不超过八隅体、形式电荷与键数自洽；
- 12 根弯箭头：出发原子确有孤对电子，出发的键确实存在；
- 6 次帧间守恒：元素、电荷、电子总数；
- 6 次弯箭头电子账：箭头推出的键级变化 = 下一帧实际画出的键级变化，每步一成一断——O2–H9 成 / O5–H9 断；C1–O4 成 / C1=O2 降为单键；O5–H6 成 / O4–H6 断；O3–H6 成 / O5–H6 断；C1–O2 升回双键 / C1–O3 断；O5–H9 成 / O2–H9 断。

## 重新生成

```bash
node skills/organic-chemistry-graph/scripts/ochem.mjs verify topics/fischer-esterification/spec.json -o topics/fischer-esterification/verification.json
node skills/organic-chemistry-graph/scripts/ochem.mjs page   topics/fischer-esterification/spec.json -o topics/fischer-esterification/index.html --home ../../index.html
```

## 参考文献

1. E. Fischer, A. Speier, Darstellung der Ester. *Ber. Dtsch. Chem. Ges.* **1895**, 28, 3252–3258.
2. J. Clayden, N. Greeves, S. Warren, *Organic Chemistry*, 2nd ed., Oxford University Press, 2012, Ch. 10.
