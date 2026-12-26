#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成 MANIFEST.md：目录汇总 + 关键文件清单（路径 / 字节 / 作用）。

排除：node_modules、dist、test-results、.git、playwright-report（体积大、可复算）。
用法：python3 scripts/gen_manifest.py
"""
import os
import time

HERE = os.path.dirname(os.path.abspath(__file__))
PKG = os.path.dirname(HERE)
SKIP = {"node_modules", "dist", "test-results", ".git", "playwright-report"}

ROLE = [
    ("run.sh", "一键复跑（构建 → 可复算校验 → 18 条用例 → 指纹清单）"),
    ("README.md", "首屏说明：一句话、目录树、分项复跑、判定口径、交付状态"),
    ("RUN_LOG.md", "建包与验证流水（含未完成项与待办）"),
    ("MANIFEST.md", "本文件：目录汇总与关键文件清单"),
    ("01_requirement/原始需求.md", "第一轮需求十条 + 五步验收动作 + 合规段（授权原句）"),
    ("01_requirement/需求演进_第2轮.md", "第二轮追加四条（电感二阶、KCL 残差、时间缩放、激励）"),
    ("01_requirement/需求演进_第3轮.md", "第三轮追加五条 + 边界收口"),
    ("01_requirement/验收口径.md", "R01–R20 逐条原句 / 落点 / 断言编号（生成器产出）"),
    ("02_input/docs/字段字典.md", "字段、单位、清洗底线、派生口径的唯一说明"),
    ("02_input/scripts/gen_inputs.py", "素材生成脚本（种子 20261224，--verify 可复算）"),
    ("02_input/design/01_仿真台.svg", "口径稿一：1280×800 布局与尺寸标注"),
    ("02_input/design/02_波形与误差表.svg", "口径稿二：双纵轴、KCL 对数轴、误差表列序与超阈标红"),
    ("02_input/design/03_768.svg", "口径稿三：768×1024 堆叠布局"),
    ("03_reference/index.html", "页面骨架（DOM 契约：滑块、画布、读数、误差表、对照表）"),
    ("03_reference/src/", "参考实现源码（model / integrate / sample / render / engine / ui 五层）"),
    ("03_reference/tests/", "18 条 Playwright 用例（functional 10 / quantitative 4 / visual 4）"),
    ("03_reference/tools/oracle.py", "独立复算脚本（--check 逐键比对基线）"),
    ("03_reference/tools/check_rubric.ts", "rubric.json 机械校验（20 条、三维分布、五字段）"),
    ("03_reference/tools/check_requirement_map.ts", "需求 ↔ 断言双向覆盖校验"),
    ("03_reference/tools/probe_state.mjs", "契约探针（判 initial/empty 态为什么 blocked）"),
    ("03_reference/tools/smoke.mjs", "构建产物冒烟脚本（读 12 行工况、打印 τ）"),
    ("03_reference/baseline/circuit_baseline.json", "数值基线：cases 12 / sweep 12 / rlc 11 / kcl 10 / meta 16"),
    ("04_rubric/rubric.json", "机器可读 rubric（20 条 + 五条验收对应 + 授权原句）"),
    ("04_rubric/rubric.md", "人读 rubric（与 docs/RUBRIC.md 同源同内容）"),
    ("05_license/授权说明.md", "素材来源与总授权（授权原句在此与原始需求两处一致）"),
    ("05_license/依赖许可证清单.md", "实测装上的 52 个第三方包与许可证、原文文件名"),
    ("05_license/verify_log.txt", "干净目录复跑日志（run.sh 全流程输出）"),
    ("docs/RUBRIC.md", "20 条 rubric 正本（与 04_rubric/rubric.md 一致）"),
    ("docs/REQUIREMENT_MAP.md", "R01–R20 ↔ V/F/Q 双向覆盖表"),
    ("docs/BLOCKING_CRITERIA.md", "五条一票否决的阻塞项"),
    ("docs/素材说明.md", "素材来源、5 行脏数据、指纹与复算方法"),
    ("evidence/reference_run.txt", "参考成品 18 条用例实跑日志"),
    ("evidence/variant_run.txt", "等价实现态实跑日志（本轮 alt1 未交付，如实记录）"),
    ("evidence/initial_run.txt", "初始态探针输出（无实现 ⇒ 判 blocked）"),
    ("evidence/empty_run.txt", "空目录态探针输出（判 blocked）"),
    ("evidence/mutants.json", "八个变异体实测记录（期望失败 / 实际失败 / 是否抓住）"),
    ("evidence/determinism.txt", "七项可复算校验输出"),
    ("evidence/sha256sums.txt", "全树指纹清单"),
    ("evidence/SIBLING_DIFF.md", "与同族单 13470 的六列差异对照"),
    ("scripts/gen_rubric.py", "rubric / 需求映射 / 验收口径 / 阻塞项的唯一生成器"),
    ("scripts/run_matrix.py", "四态矩阵实跑"),
    ("scripts/run_mutants.py", "八个变异体实跑"),
    ("scripts/determinism_check.py", "七项可复算校验"),
    ("scripts/collect_licenses.py", "依赖许可证清单与原文抄录"),
    ("scripts/capture_shots.mjs", "目检截图与两档视口验收图"),
    ("scripts/gen_manifest.py", "本文件生成器"),
    ("verification-artifacts/matrix.json", "四态矩阵结论（机器可读）"),
]


def role_of(rel):
    for k, v in ROLE:
        if rel == k or rel.startswith(k):
            return v
    if rel.startswith("03_reference/src/"):
        return "参考实现源码"
    if rel.startswith("03_reference/tests/"):
        return "Playwright 用例"
    if rel.startswith("03_reference/dist/"):
        return "构建产物"
    if rel.startswith("05_license/licenses/"):
        return "第三方许可证原文"
    if rel.startswith("evidence/mutant_"):
        return "单个变异体实跑日志"
    if rel.startswith("evidence/screenshots/"):
        return "目检与视口截图"
    return ""


def main():
    rows = []
    for root, dirs, files in os.walk(PKG):
        dirs[:] = sorted(d for d in dirs if d not in SKIP)
        for f in sorted(files):
            p = os.path.join(root, f)
            rel = os.path.relpath(p, PKG).replace(os.sep, "/")
            if rel == "MANIFEST.md":
                continue
            rows.append((rel, os.path.getsize(p), role_of(rel)))

    # 目录汇总
    agg = {}
    for rel, size, _ in rows:
        top = rel.split("/")[0] if "/" in rel else "（根文件）"
        a = agg.setdefault(top, [0, 0])
        a[0] += 1
        a[1] += size

    out = ["# MANIFEST · 交付_13583 文件清单", ""]
    out.append("生成时间：%s；由 `scripts/gen_manifest.py` 生成。" % time.strftime("%Y-%m-%d %H:%M:%S"))
    out.append("")
    out.append("排除：`node_modules/`（52 包，离线随包）、`dist/`（可由 `run.sh` 重建）、`test-results/`。")
    out.append("")
    out.append("## 一、目录汇总")
    out.append("")
    out.append("| 顶层 | 文件数 | 字节 |")
    out.append("|---|---:|---:|")
    for top in sorted(agg):
        out.append("| `%s` | %d | %d |" % (top, agg[top][0], agg[top][1]))
    out.append("| **合计** | **%d** | **%d** |" % (len(rows), sum(r[1] for r in rows)))
    out.append("")
    out.append("## 二、关键文件")
    out.append("")
    out.append("| 路径 | 字节 | 作用 |")
    out.append("|---|---:|---|")
    for rel, size, role in rows:
        if role:
            out.append("| `%s` | %d | %s |" % (rel, size, role))
    out.append("")
    out.append("## 三、未列入上表的部分")
    out.append("")
    out.append("- `03_reference/src/**` 51 个源文件、`03_reference/tests/**` 4 个用例文件、`02_input/params/*` 5 份素材、`05_license/licenses/*` 50 份原文、`03_reference/node_modules/**` 52 个包：都在树里，逐件指纹见 `evidence/sha256sums.txt`。")
    out.append("- 文件总数（不含 node_modules / dist / test-results）：%d。" % len(rows))
    out.append("")
    with open(os.path.join(PKG, "MANIFEST.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(out) + "\n")
    print("WROTE MANIFEST.md：%d 行，%d 个文件，合计 %d 字节" % (len(out) + 4, len(rows), sum(r[1] for r in rows)))


if __name__ == "__main__":
    main()
