# 亲电芳香取代（EAS）：苯的 FeBr₃ 催化溴代

苯在 Lewis 酸催化剂 **FeBr₃** 存在下与 Br₂ 发生亲电芳香取代生成溴苯与 HBr 的 4 帧分步机理，5 根成对弯箭头。苯环全程采用凯库勒式以逐键追踪 π 键开裂、**Wheland σ-络合物** 形成与去质子芳构化恢复过程。紫圈追踪发生取代的 C1，青圈追踪亲电溴 Br7，琥珀圈追踪离去的质子 H10。

在线阅读：<https://felixjiashengfu.github.io/Organic-Chemistry-Reaction/topics/eas-bromination/>

## 文件

| 文件 | 内容 |
|---|---|
| `spec.json` | 机理规格：4 帧的物种（凯库勒苯环 + 显式映射 H）、弯箭头、讲解、分层、术语、参考文献 |
| `index.html` | 由 `ochem page` 生成的单文件页面，离线可开 |
| `verification.json` | 由 `ochem verify` 生成的逐项核验结果 |

## 分层

| 层 | 内容 |
|---|---|
| 精确（脚本核验） | 每个物种的分子式与电子账；4 帧体系总组成恒为 C₆H₆Br₅Fe；3 步键级增减全部由弯箭头推出并与下一帧对照通过 |
| 文献 | Lewis 酸活化 Br₂ 与 Wheland 中间体，见 Clayden 第 21 章与 Wheland (1942) |
| 教学示意 | σ-络合物只画出 C2⁺ 一个共振式；Fe 作为过渡金属仅检查配位键数而不强制八隅体 |

## 核验（21 / 21）

- 10 个物种：主族原子价层与形式电荷自洽；
- 5 根弯箭头：出发电子与去向均无歧义；
- 3 次帧间守恒与弯箭头电子账：0 错误、0 提醒。

## 参考文献

1. J. Clayden, N. Greeves, S. Warren, *Organic Chemistry*, 2nd ed., Oxford University Press, 2012, Ch. 21.
2. G. W. Wheland, A quantum mechanical investigation of the orientation of substituents in aromatic molecules. *J. Am. Chem. Soc.* **1942**, 64, 900–908.
