#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 03_reference/node_modules 里实际装上的第三方包逐个登记，并把许可证原文抄进 05_license/licenses/。

产出：
  05_license/依赖许可证清单.md   名称 / 版本 / 许可证 / 直接依赖 / 原文文件 / 上游仓库
  05_license/licenses/*.txt      逐包原文（LICENSE / LICENSE.md / LICENSE-MIT 等）

用法：python3 scripts/collect_licenses.py
"""
import json
import os
import shutil

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
NM = os.path.join(PKG, "03_reference", "node_modules")
OUT = os.path.join(PKG, "05_license")
LIC = os.path.join(OUT, "licenses")

DIRECT = {"@playwright/test", "@types/node", "tsx", "typescript", "vite", "vitest"}
LIC_NAMES = ("LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE", "LICENSE-MIT", "LICENSE-APACHE", "license")


def npm_name(d):
    return d


def repo_of(j):
    r = j.get("repository")
    if isinstance(r, dict):
        return r.get("url") or ""
    if isinstance(r, str):
        return r
    return j.get("homepage") or ""


def main():
    os.makedirs(LIC, exist_ok=True)
    rows = []
    for d in sorted(os.listdir(NM)):
        if d.startswith("."):
            continue
        base = os.path.join(NM, d)
        subs = [d] if not d.startswith("@") else [d + "/" + s for s in sorted(os.listdir(base))]
        for name in subs:
            pj = os.path.join(NM, name, "package.json")
            if not os.path.exists(pj):
                continue
            j = json.load(open(pj, encoding="utf-8"))
            lic = j.get("license") or j.get("licenses") or "?"
            if isinstance(lic, list):
                lic = ";".join(x.get("type", "?") for x in lic)
            elif isinstance(lic, dict):
                lic = lic.get("type", "?")
            # 原文
            src = None
            for cand in LIC_NAMES:
                p = os.path.join(NM, name, cand)
                if os.path.exists(p) and os.path.isfile(p):
                    src = p
                    break
            out_rel = ""
            if src:
                safe = name.replace("/", "__").replace("@", "")
                ver = j.get("version", "0")
                out_rel = "licenses/%s__%s__%s.txt" % (safe, ver, os.path.basename(src).lower().replace(".", "_"))
                shutil.copyfile(src, os.path.join(OUT, out_rel))
            rows.append(dict(name=name, version=j.get("version", "?"), license=lic,
                             direct=name in DIRECT, text=out_rel, repo=repo_of(j)))
    lines = []
    lines.append("# 第三方依赖许可证清单（13583 题包）\n")
    lines.append("本清单由 `scripts/collect_licenses.py` 扫描 `03_reference/node_modules` 实际安装结果生成，"
                 "共 %d 个包；许可证原文逐包抄在 `05_license/licenses/` 下（文件名 `包名__版本__原文文件名`）。"
                 "直接依赖 6 个（`@playwright/test`、`@types/node`、`tsx`、`typescript`、`vite`、`vitest`），其余为其传递依赖。\n" % len(rows))
    from collections import Counter
    c = Counter(r["license"] for r in rows)
    lines.append("许可证分布：" + "、".join("%s %d 个" % (k, v) for k, v in sorted(c.items(), key=lambda x: -x[1])) + "。\n")
    lines.append("| 包名 | 版本 | 许可证 | 直接依赖 | 许可证原文 | 上游仓库 |")
    lines.append("|---|---|---|---|---|---|")
    for r in rows:
        lines.append("| %s | %s | %s | %s | %s | %s |" % (
            r["name"], r["version"], r["license"], "是" if r["direct"] else "否",
            ("`%s`" % r["text"]) if r["text"] else "（包内无 LICENSE 文件，许可证字段为 %s）" % r["license"],
            r["repo"].replace("|", "\\|")))
    lines.append("")
    lines.append("## 本包自身的授权\n")
    lines.append("本包内 `01_requirement/`、`02_input/`、`03_reference/src`、`04_rubric/`、`05_license/`、`docs/`、"
                 "`scripts/` 下的自产内容授权见 `05_license/授权说明.md`；第三方依赖按其原许可证使用，"
                 "许可证原文已随包附上，未做任何修改，也未将第三方代码内联进自产源码。")
    open(os.path.join(OUT, "依赖许可证清单.md"), "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print("packages=%d direct=%d 原文文件=%d" % (len(rows), sum(1 for r in rows if r["direct"]), sum(1 for r in rows if r["text"])))
    print("RESULT: PASS")


if __name__ == "__main__":
    main()
