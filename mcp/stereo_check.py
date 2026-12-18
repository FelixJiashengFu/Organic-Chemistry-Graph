"""Compare the stereochemistry of a mapped reaction with RDKit, over JSON stdio.

OCG 的电子账只读分子图的连接方式，不读 SMILES 里的 @ / @@ 与 / \\，所以构型翻转和构型
保持在 check 眼里一模一样。这个助手按原子映射号把反应物和产物的立体中心对上，交给 RDKit
的 CIP 规则实现（rdCIPLabeler）判定，再把结论交回 Node 那边。

为什么不能直接比两边的 R/S：取代基换掉以后优先级顺序可能跟着变，构型翻转了 CIP 标签却
不变（或者反过来）。例如 CH3-CHBr-CH2OH 上的 Br 换成 CN：反应物里 Br 排第一，产物里
CH2OH 排第一、CN 退到第二，两个优先级互换，于是几何上保持构型的那一步看上去像翻转。
所以这里先把"换掉的那个取代基"在两边都替换成同一个哑原子（*），让两边的取代基集合一致，
再比 CIP——此时标签差异就只反映几何差异。只有一个取代基发生变动时这个对齐才成立；变动
不止一个时退回直接比 CIP，并在 issues 里说明这一条结论可能被优先级变化干扰。
"""

import json
import sys

try:
    from rdkit import Chem, RDLogger
    from rdkit.Chem import rdCIPLabeler
except ImportError as exc:  # 没装 RDKit：退出码 3，由 stereo.mjs 换成安装提示
    print(exc, file=sys.stderr)
    sys.exit(3)

RDLogger.DisableLog("rdApp.*")

EXPECTATIONS = ("inversion", "retention", "racemize", "any")
BOND_STEREO = {
    Chem.BondStereo.STEREOE: "E", Chem.BondStereo.STEREOZ: "Z",
    Chem.BondStereo.STEREOCIS: "Z", Chem.BondStereo.STEREOTRANS: "E",
}


def parse_side(side, where):
    """把一侧的片段解析成一个分子；返回 (mol, 这一侧出现过的映射号)。"""
    frags, seen = [], {}
    for part in side.split("."):
        part = part.strip()
        if not part:
            continue
        mol = Chem.MolFromSmiles(part)
        if mol is None:
            raise ValueError(f"{where}无法解析：{part}")
        for atom in mol.GetAtoms():
            num = atom.GetAtomMapNum()
            if num:
                if num in seen:
                    raise ValueError(f"{where}映射号 {num} 出现了不止一次")
                seen[num] = atom.GetSymbol()
        frags.append(mol)
    if not frags:
        raise ValueError(f"{where}是空的")
    combined = frags[0]
    for frag in frags[1:]:
        combined = Chem.CombineMols(combined, frag)
    combined = Chem.Mol(combined)
    Chem.SanitizeMol(combined)
    return combined, seen


def assign(mol):
    Chem.AssignStereochemistry(mol, cleanIt=True, force=True)
    rdCIPLabeler.AssignCIPLabels(mol)
    return mol


def by_map(mol):
    return {a.GetAtomMapNum(): a for a in mol.GetAtoms() if a.GetAtomMapNum()}


def cip(atom):
    return atom.GetProp("_CIPCode") if atom.HasProp("_CIPCode") else None


def neighbour_keys(atom):
    """立体中心周围每个取代基的标识：带映射号的用映射号，没有的用元素符号，隐式氢记 'H'。"""
    keys = []
    for nb in atom.GetNeighbors():
        num = nb.GetAtomMapNum()
        keys.append(num if num else "~" + nb.GetSymbol())
    keys.extend("H" for _ in range(atom.GetTotalNumHs()))
    return sorted(keys, key=repr)


def relabel_with_dummy(side, centre_map, drop_map):
    """把映射号 drop_map 的原子换成哑原子，再取 centre_map 的 CIP 标签。"""
    mol, _ = parse_side(side, "")
    editable = Chem.RWMol(mol)
    for atom in editable.GetAtoms():
        if atom.GetAtomMapNum() == drop_map:
            atom.SetAtomicNum(0)
            atom.SetNoImplicit(True)
            atom.SetNumExplicitHs(0)
            atom.SetFormalCharge(0)
            atom.SetIsotope(0)
    plain = editable.GetMol()
    Chem.SanitizeMol(plain)
    assign(plain)
    atom = by_map(plain).get(centre_map)
    return cip(atom) if atom is not None else None


def double_bonds(mol):
    """返回 {(映射号, 映射号): 'E'/'Z'}，只收两端都有映射号的双键。"""
    out = {}
    for bond in mol.GetBonds():
        label = BOND_STEREO.get(bond.GetStereo())
        if not label:
            continue
        a, b = bond.GetBeginAtom().GetAtomMapNum(), bond.GetEndAtom().GetAtomMapNum()
        if a and b:
            out[tuple(sorted((a, b)))] = label
    return out


def check(payload):
    reaction = payload.get("reaction")
    if not isinstance(reaction, str) or not reaction.strip():
        raise ValueError("reaction 必须是反应 SMILES 字符串")
    expect = payload.get("expect") or "any"
    if expect not in EXPECTATIONS:
        raise ValueError("expect 只能是 " + " / ".join(EXPECTATIONS))

    parts = reaction.split(">")
    if reaction.count(">>") == 1:
        left, right = reaction.split(">>")
    elif len(parts) == 3:
        left, _reagents, right = parts
    else:
        raise ValueError('反应要写成 "反应物>>产物" 或 "反应物>试剂>产物"')

    lmol, lmaps = parse_side(left, "反应物侧：")
    rmol, rmaps = parse_side(right, "产物侧：")
    assign(lmol)
    assign(rmol)
    latoms, ratoms = by_map(lmol), by_map(rmol)

    issues = []
    for num, symbol in sorted(lmaps.items()):
        other = rmaps.get(num)
        if other is None:
            issues.append({"level": "warning", "msg": f"映射号 {num}（{symbol}）在产物侧没有对应原子，跳过"})
        elif other != symbol:
            issues.append({"level": "error", "msg": f"映射号 {num} 左边是 {symbol}，右边变成了 {other}"})

    # 两侧都有的四面体立体中心
    centres = []
    shared = sorted(set(latoms) & set(ratoms))
    for num in shared:
        la, ra = latoms[num], ratoms[num]
        before, after = cip(la), cip(ra)
        if before is None and after is None:
            continue
        lk, rk = neighbour_keys(la), neighbour_keys(ra)
        changed_l = [k for k in lk if k not in rk or lk.count(k) > rk.count(k)]
        changed_r = [k for k in rk if k not in lk or rk.count(k) > lk.count(k)]
        reacting = bool(changed_l or changed_r)

        aligned, method = None, "cip"
        if len(changed_l) == 1 and len(changed_r) == 1 and isinstance(changed_l[0], int) and isinstance(changed_r[0], int):
            # 唯一换掉的取代基两边都带映射号：各自替换成哑原子后再比，躲开优先级互换
            dl = relabel_with_dummy(left, num, changed_l[0])
            dr = relabel_with_dummy(right, num, changed_r[0])
            if dl and dr:
                aligned, method = dl != dr, "dummy-aligned"
        if aligned is None:
            if before is None or after is None:
                aligned = None
            else:
                aligned = before != after
            if reacting and method == "cip":
                issues.append({
                    "level": "warning",
                    "msg": f"映射号 {num} 的取代基变动不止一处，只能直接比 CIP 标签；"
                           "取代基优先级若同时变化，这条结论可能不准",
                })

        if aligned is None:
            verdict = "unknown"
        elif not reacting:
            # 旁观的立体中心不该动，和 expect 无关
            verdict = "fail" if aligned else "pass"
        elif expect == "any":
            verdict = "pass"
        elif expect == "racemize":
            verdict = "unknown"
        else:
            verdict = "pass" if aligned == (expect == "inversion") else "fail"

        centres.append({
            "map": num, "element": la.GetSymbol(), "before": before, "after": after,
            "reacting": reacting, "configurationChanged": aligned,
            "method": method, "verdict": verdict,
        })
        if verdict == "fail":
            if not reacting:
                # 旁观中心只能直接比 CIP。远端取代基换掉时优先级可能跟着变，标签会动而几何没动
                tail = "" if method == "dummy-aligned" else "；若只是远端取代基的优先级变了，核对后可以忽略这一条"
                issues.append({"level": "error",
                               "msg": f"映射号 {num} 没有参与成键或断键，构型却变了（{before} → {after}）{tail}"})
            else:
                want = "翻转" if expect == "inversion" else "保持"
                got = "翻转" if aligned else "保持"
                issues.append({"level": "error", "msg": f"映射号 {num} 预期构型{want}，实际{got}（{before} → {after}）"})

    # 只在一侧标了构型的立体中心：另一侧没写，判不了
    for num in shared:
        la, ra = latoms[num], ratoms[num]
        if (cip(la) is None) != (cip(ra) is None):
            side = "产物" if cip(ra) is None else "反应物"
            issues.append({"level": "warning", "msg": f"映射号 {num} 在{side}侧没写构型，这个中心判不了"})

    # 未编号的立体中心：对不上，提醒一句
    for mol, where in ((lmol, "反应物"), (rmol, "产物")):
        unmapped = sum(1 for a in mol.GetAtoms() if cip(a) and not a.GetAtomMapNum())
        if unmapped:
            issues.append({"level": "warning", "msg": f"{where}侧有 {unmapped} 个立体中心没有映射号，无法与另一侧对应"})

    lb, rb = double_bonds(lmol), double_bonds(rmol)
    bonds = []
    for key in sorted(set(lb) & set(rb)):
        bonds.append({"maps": list(key), "before": lb[key], "after": rb[key], "changed": lb[key] != rb[key]})
    for key in sorted(set(lb) ^ set(rb)):
        # 另一侧要么没写 E/Z，要么这根双键本来就不在（加成、消除都算正常）
        if key[0] in ratoms and key[1] in ratoms and key[0] in latoms and key[1] in latoms:
            where = "反应物" if key in lb else "产物"
            issues.append({"level": "warning",
                           "msg": f"双键 {key[0]}={key[1]} 的 E/Z 只在{where}侧标了，这根键判不了"})

    errors = sum(1 for i in issues if i["level"] == "error")
    return {
        "ok": errors == 0 and all(c["verdict"] != "fail" for c in centres),
        "expect": expect,
        "summary": {
            "centers": len(centres),
            "reacting": sum(1 for c in centres if c["reacting"]),
            "passed": sum(1 for c in centres if c["verdict"] == "pass"),
            "failed": sum(1 for c in centres if c["verdict"] == "fail"),
            "unknown": sum(1 for c in centres if c["verdict"] == "unknown"),
            "doubleBonds": len(bonds),
            "doubleBondsChanged": sum(1 for b in bonds if b["changed"]),
            "errors": errors,
            "warnings": len(issues) - errors,
        },
        "centers": centres,
        "doubleBonds": bonds,
        "issues": issues,
        "rdkitVersion": Chem.rdBase.rdkitVersion,
    }


if __name__ == "__main__":
    try:
        json.dump(check(json.load(sys.stdin)), sys.stdout, ensure_ascii=False)
    except (ValueError, KeyError, TypeError, AttributeError) as exc:
        print(exc, file=sys.stderr)
        sys.exit(1)
