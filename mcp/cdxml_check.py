"""在 ChemDraw Skill 的运行环境里核对导出的 CDXML：每个片段读回的结构是否就是机理规格里的物种。

由 chemdraw.mjs 通过 `cdx.py py -I cdxml_check.py` 调用；标准输入是
{"cdxml": 路径, "expected": [{"frame": 1, "id": "acid", "smiles": "..."}]}，标准输出是 JSON。
比较 InChIKey（与原子映射号、显式 H 的写法无关）；SMILES 只用于给人看。
"""
import json
import sys

from cdxml_toolkit.mcp_runtime.report_tools import export_structures


def same_molecule(want: str | None, got: str | None) -> tuple[bool, str | None]:
    """InChIKey 三段：连接性 - 立体/同位素 - 质子化。规格没写立体时，忽略读回从二维坐标推出的 E/Z、R/S。"""
    if not want or not got:
        return False, None
    w, g = want.split("-"), got.split("-")
    if w[0] != g[0] or w[2] != g[2]:
        return False, None
    if w[1] == g[1]:
        return True, None
    if w[1].startswith("UHFFFAOY"):
        return True, "读回时按画出的几何多了立体信息（规格未指定）"
    return False, None


def main() -> int:
    job = json.load(sys.stdin)
    expected = job["expected"]
    try:
        got = export_structures(job["cdxml"])["structures"]
    except ValueError as exc:  # 某个片段读不成分子：整份文件不合格，但要报出原因而不是崩掉
        json.dump({"ok": False, "structures": 0, "expected": len(expected), "matched": 0,
                   "error": str(exc), "checks": [], "extra": []}, sys.stdout, ensure_ascii=False)
        return 0
    want = export_structures([{"smiles": e["smiles"], "label": e["id"]} for e in expected])["structures"] if expected else []
    rows, ok = [], len(got) == len(want)
    for i, e in enumerate(expected):
        w = want[i] if i < len(want) else {}
        g = got[i] if i < len(got) else None
        same, note = same_molecule(w.get("inchikey"), g.get("inchikey") if g else None)
        ok = ok and same
        rows.append({
            "frame": e["frame"], "id": e["id"], "ok": same, **({"note": note} if note else {}),
            "expected": {"smiles": w.get("smiles"), "inchikey": w.get("inchikey"), "formula": w.get("formula")},
            "readback": None if g is None else {"smiles": g.get("smiles"), "inchikey": g.get("inchikey"),
                                                "formula": g.get("formula"), "fragment_id": g.get("fragment_id")},
        })
    extra = [{"smiles": g.get("smiles"), "fragment_id": g.get("fragment_id")} for g in got[len(expected):]]
    json.dump({"ok": ok, "structures": len(got), "expected": len(expected),
               "matched": sum(r["ok"] for r in rows), "checks": rows, "extra": extra},
              sys.stdout, ensure_ascii=False)
    return 0


if __name__ == "__main__":
    sys.exit(main())
