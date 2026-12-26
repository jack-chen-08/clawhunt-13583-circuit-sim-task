// 视觉类 rubric 的可自动化断言：V1 布局 / V3 波形与 τ 标记 / V4 KCL 残差曲线 / V5 768 宽度排布。
// （V2 坐标系与背景网格、V6 误差表视觉 为目检项，对照截图存 evidence/，不在本文件。）
//
// 本文件对两套实现（main Canvas 2D / alt1 SVG）共用：断言读 renderProbe() 的同一组数字，
// 探针在 Canvas 上走像素统计、在 SVG 上走节点属性 —— 判的是画出来的结果，不是写法。
import { test, expect } from '@playwright/test';
import { expectNoConsoleErrors, open, renderProbe } from './helpers';

test.describe('V1 参数面板与画布布局（1280×800）', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('V1 面板 320 px、画布 960×540、四条滑块纵向等距 12 px、无横向滚动条', async ({ page }) => {
    const errs = await open(page);

    const g = await page.evaluate(() => {
      const box = (id: string) => {
        const r = document.getElementById(id)!.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
      };
      return {
        panel: box('panel'),
        stage: box('stage'),
        wave: box('wave-wrap'),
        rows: ['row-r', 'row-c', 'row-l', 'row-v'].map(box),
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      };
    });

    // 1) 1280×800 下不出现横向滚动条
    expect(g.scrollW, `横向溢出：scrollW=${g.scrollW} > clientW=${g.clientW}`).toBeLessThanOrEqual(g.clientW);

    // 2) 左侧参数面板固定 320 px，且与主舞台不重叠（面板在左、舞台在右）
    expect(Math.round(g.panel.w)).toBe(320);
    expect(g.panel.right, '面板与 #stage 重叠').toBeLessThanOrEqual(g.stage.left + 0.5);

    // 3) 主画布绘制区 960×540（16:9）
    expect(Math.round(g.wave.w)).toBe(960);
    expect(Math.round(g.wave.h)).toBe(540);

    // 4) 四条滑块纵向等距 12 像素
    for (let i = 1; i < g.rows.length; i++) {
      const gap = g.rows[i].top - g.rows[i - 1].bottom;
      expect(gap, `第 ${i} 与第 ${i + 1} 条滑块的间距为 ${gap.toFixed(2)} px，应为 12 px（±1.5）`).toBeGreaterThan(10.5);
      expect(gap).toBeLessThan(13.5);
    }

    expectNoConsoleErrors(errs);
  });
});

test.describe('V3 波形与 τ 标记', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('V3 已走段 2 px 实线、未走段虚线、63.2% 阈值横线、交点 6 px 圆点并贴 τ 读数', async ({ page }) => {
    const errs = await open(page);
    // 单步 60 次 → 推进到 3.6 ms，已走段足够长、末尾接近平缓，便于量线宽
    for (let i = 0; i < 60; i++) await page.click('#btn-step');
    await page.waitForTimeout(150);

    const geo = await page.evaluate(() => {
      const g = window.__sim.waveGeo();
      const fit = window.__sim.snap.tau.fit;
      const samples = window.__sim.snap.samples;
      return {
        xTicks: g.xTicksMs.length,
        xStep: g.xTicksMs[1] - g.xTicksMs[0],
        xMax: g.xTicksMs[g.xTicksMs.length - 1],
        yTicks: g.yTicksV.length,
        yStep: g.yTicksV[1] - g.yTicksV[0],
        yMax: g.yTicksV[g.yTicksV.length - 1],
        threshold: fit.threshold,
        tau: fit.tau,
        lastT: samples[samples.length - 1].t,
      };
    });

    // 坐标系：横轴 0..6 ms 每 0.5 ms 一格（13 条刻度）、纵轴 0..6 V 每 1 V 一格（7 条刻度）
    expect(geo.xTicks).toBe(13);
    expect(geo.xStep).toBeCloseTo(0.5, 6);
    expect(geo.xMax).toBeCloseTo(6, 6);
    expect(geo.yTicks).toBe(7);
    expect(geo.yStep).toBeCloseTo(1, 6);
    expect(geo.yMax).toBeCloseTo(6, 6);
    expect(geo.lastT).toBeGreaterThan(0.0034);
    // 63.2% 阈值线高度：实现取精确 1−1/e = 63.212%（3.1606 V，3 位有效数字即 3.160 V），
    // 与标书记法「0.632·Vss」相差 0.03%，这里按 0.632·Vss ± 0.05% 判（两条口径都容得下）。
    expect(geo.threshold).toBeGreaterThan(0.6319 * 5);
    expect(geo.threshold).toBeLessThan(0.6322 * 5);
    // τ：插值拟合值（1.000 ms），不是最近步点（1.020 ms）
    expect(geo.tau).toBeGreaterThan(0.00099);
    expect(geo.tau).toBeLessThan(0.00101);

    const p = await renderProbe(page);
    // 实线已走段：线宽 2 px（抗锯齿容差 ±1.5）
    expect(p.walkedStrokePx, `已走段线宽实测 ${p.walkedStrokePx} px，应为 2 px`).toBeGreaterThanOrEqual(1.5);
    expect(p.walkedStrokePx).toBeLessThanOrEqual(3.5);
    // 未走段是虚线
    expect(p.futureDashed, '未走段不是虚线（像素列被连续铺满）').toBe(true);
    // 阈值横线与网格都在场
    expect(p.thresholdDrawn, '缺少 63.2% 阈值横线').toBeGreaterThan(0);
    expect(p.gridDrawn, '缺少背景网格').toBeGreaterThan(0);
    // 交点圆点直径 6 px
    expect(p.markerDotPx, `τ 交点圆点直径 ${p.markerDotPx} px，应为 6 px`).toBeGreaterThanOrEqual(5);
    expect(p.markerDotPx).toBeLessThanOrEqual(7);

    // 读数贴在交点旁，且取自插值结果
    const marker = (await page.textContent('#tau-marker-text')) ?? '';
    expect(marker).toContain('τ = 1.000 ms');
    expect(marker).toContain('v = 3.160 V');
    expect(await page.getAttribute('#tau-marker', 'hidden')).toBeNull();

    expectNoConsoleErrors(errs);
  });
});

test.describe('V4 KCL 残差曲线', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('V4 对数纵轴 10⁻¹⁸…10⁻⁸、10⁻⁹ A 参考线同屏、点数等于采样点数 100', async ({ page }) => {
    const errs = await open(page);

    const kg = await page.evaluate(() => window.__sim.kclGeo());
    // 对数纵轴 10 个量级、11 条刻度
    expect(kg.logMin).toBe(-18);
    expect(kg.logMax).toBe(-8);
    expect(kg.tickLogs.length).toBe(11);
    // 点数等于采样点数（100）
    expect(kg.pointCount).toBe(100);
    expect(kg.pointCount).toBeGreaterThanOrEqual(80);
    // 参考线 = 1×10⁻⁹ A，且点位必须在参考线以下
    expect(kg.refValue).toBeCloseTo(1e-9, 18);
    expect(kg.maxResidual).toBeLessThan(1e-9);
    expect(kg.maxResidual).toBeGreaterThanOrEqual(0);
    // 参考线高度与对数刻度自洽：log10(1e-9) 在 [−18,−8] 内距底 10%
    const box = kg.box;
    const expectTop = box.bottom - ((Math.log10(1e-9) - kg.logMin) / (kg.logMax - kg.logMin)) * (box.bottom - box.top);
    expect(Math.abs(kg.refPctTop - (expectTop / kg.height) * 100)).toBeLessThan(2);

    const p = await renderProbe(page);
    expect(p.kclPointsDrawn, `KCL 曲线画出的点数 ${p.kclPointsDrawn}，应为 100`).toBe(100);
    expect(p.kclRefDrawn, 'KCL 图里没有 10⁻⁹ A 参考线').toBeGreaterThan(0);

    // 纵轴标安培（参考线标签写单位）
    const label = (await page.textContent('#kcl-ref-label')) ?? '';
    expect(label).toContain('10⁻⁹');
    expect(label).toContain('A');

    expectNoConsoleErrors(errs);
  });
});

test.describe('V5 768 宽度排布', () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  test('V5 面板堆到画布上方、滑块两列排布、无横向滚动条', async ({ page }) => {
    const errs = await open(page);

    const g = await page.evaluate(() => {
      const box = (id: string) => {
        const r = document.getElementById(id)!.getBoundingClientRect();
        return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
      };
      return {
        panel: box('panel'),
        stage: box('stage'),
        rows: ['row-r', 'row-c', 'row-l', 'row-v'].map(box),
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
        wave: box('wave-wrap'),
      };
    });

    // 1) 无横向滚动条
    expect(g.scrollW, `768 宽度下横向溢出：scrollW=${g.scrollW} > clientW=${g.clientW}`).toBeLessThanOrEqual(g.clientW);

    // 2) 面板堆到画布上方
    expect(g.panel.bottom, '768 宽度下面板没有折到画布上方').toBeLessThanOrEqual(g.stage.top + 0.5);
    expect(Math.round(g.panel.w)).toBe(768);

    // 3) 四条滑块两列排布：R/C 同行、L/V 同行
    expect(Math.abs(g.rows[0].top - g.rows[1].top), 'R 与 C 未排在同一行').toBeLessThan(1.5);
    expect(Math.abs(g.rows[2].top - g.rows[3].top), 'L 与 V 未排在同一行').toBeLessThan(1.5);
    expect(g.rows[2].top).toBeGreaterThan(g.rows[0].bottom - 1);
    // 左列在左、右列在右
    expect(g.rows[0].left).toBeLessThan(g.rows[1].left - 50);

    // 4) 画布随宽度收缩，不超出视口
    expect(g.wave.w).toBeLessThanOrEqual(768);
    expect(g.wave.right).toBeLessThanOrEqual(768.5);

    expectNoConsoleErrors(errs);
  });
});
