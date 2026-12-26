// 用例公用工具：打开页面、收集控制台错误、读画布像素统计。
// 两个 project（main / alt1）共用本文件；alt1 必须暴露与 main 同名的 window.__sim 接口。
import { expect, type Page } from '@playwright/test';

export interface Sim {
  state: {
    r_ohm: number;
    c_uf: number;
    l_mh: number;
    vsrc_v: number;
    srcType: string;
    method: string;
    scale: number;
  };
  snap: any;
  table: any[];
  notices: string[];
  playedIndex: number;
  solver: any;
  cases: any;
  sweep: any;
  stimulus: any;
  ready: boolean;
  setState(p: Record<string, unknown>): boolean;
  applyPreset(n: 'rc' | 'rl' | 'rlc'): void;
  play(): void;
  pause(): void;
  stepOnce(): void;
  reset(): void;
  samples(): any[];
  series(): any[];
  live(): any;
  runLive(scale?: number, method?: string): any;
  ladder(): { trap: any[]; be: any[] };
  perf(): { singleStepMs: number; fullRunMs: number; fpsMedian: number; fpsSamples: number };
  roundTrip(): any;
  errorCsv(): string;
  sampleCsv(): string;
  stimulusCsv(): string;
  sampleRows(): any[];
  compareRows(): { name: string; closed: string; num: string; rel: string }[];
  formulaHtml(): string;
  tableNoteHtml(): string;
  stimulusWithSeed(seed: number): number[];
  precision(): { case_id: string; topology: string; n: number; maxRel: number; maxRes: number }[];
  median(xs: number[]): number;
  waveGeo(): any;
  kclGeo(): any;
}

declare global {
  interface Window {
    __sim: Sim;
  }
}

export const READOUTS = [
  'read-tau',
  'read-vss',
  'read-mp',
  'read-tp',
  'read-i0',
  'read-thr',
  'read-kcl',
  'read-steps',
  'read-fps',
] as const;

/** 打开页面并等首帧渲染完成；返回控制台/页面错误收集数组（用例末尾必须断言为空）。 */
export async function open(page: Page, query = ''): Promise<string[]> {
  const errs: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errs.push(`console.error: ${m.text()}`);
  });
  page.on('pageerror', (e) => errs.push(`pageerror: ${String(e)}`));
  page.on('requestfailed', (r) => errs.push(`requestfailed: ${r.url()}`));
  await page.goto('index.html' + query, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__sim?.ready === true, undefined, { timeout: 30_000 });
  // 首帧 draw() 已同步完成，这里只等一个 rAF 让 marker/读数落 DOM
  await page.waitForTimeout(150);
  return errs;
}

/** 读某个读数格的当前文本。 */
export async function readout(page: Page, id: number | string): Promise<string> {
  const key = typeof id === 'number' ? READOUTS[id] : id;
  return ((await page.textContent('#' + key)) ?? '').trim();
}

export interface CanvasStats {
  width: number;
  height: number;
  /** 不同 RGB 颜色数（抗锯齿会产生大量过渡色，仅作「非空画布」的粗判据） */
  distinct: number;
  /** 命中背景色（#fbf6ec）的像素数 */
  bg: number;
  /** 命中给定颜色的像素数（容差 tol） */
  hit(color: [number, number, number], tol?: number): number;
  /** 若存在该颜色像素，返回其质心；否则 null */
  centroid(color: [number, number, number], tol?: number): { x: number; y: number; n: number } | null;
}

/** 在页面内扫一遍画布，返回像素统计（只扫一次，断言在 Node 侧做）。 */
export async function canvasStats(page: Page, sel: string, colors: [number, number, number][]): Promise<CanvasStats> {
  const raw = await page.evaluate(
    ({ sel, colors }) => {
      const c = document.querySelector(sel) as HTMLCanvasElement;
      const ctx = c.getContext('2d')!;
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const distinct = new Set<string>();
      let bg = 0;
      const hits = colors.map(() => ({ n: 0, sx: 0, sy: 0 }));
      const tol = 6;
      for (let i = 0, p = 0; i < d.length; i += 4, p++) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        distinct.add(`${r},${g},${b}`);
        if (Math.abs(r - 251) <= 2 && Math.abs(g - 246) <= 2 && Math.abs(b - 236) <= 2) bg++;
        for (let k = 0; k < colors.length; k++) {
          const [cr, cg, cb] = colors[k];
          if (Math.abs(r - cr) <= tol && Math.abs(g - cg) <= tol && Math.abs(b - cb) <= tol) {
            hits[k].n++;
            hits[k].sx += p % c.width;
            hits[k].sy += Math.floor(p / c.width);
          }
        }
      }
      return { width: c.width, height: c.height, distinct: distinct.size, bg, hits };
    },
    { sel, colors },
  );
  return {
    width: raw.width,
    height: raw.height,
    distinct: raw.distinct,
    bg: raw.bg,
    hit(color) {
      const k = colors.findIndex((c) => c[0] === color[0] && c[1] === color[1] && c[2] === color[2]);
      return k < 0 ? 0 : raw.hits[k].n;
    },
    centroid(color) {
      const k = colors.findIndex((c) => c[0] === color[0] && c[1] === color[1] && c[2] === color[2]);
      if (k < 0 || raw.hits[k].n === 0) return null;
      const h = raw.hits[k];
      return { x: h.sx / h.n, y: h.sy / h.n, n: h.n };
    },
  };
}

/** 调色板（与 src/render/canvas.ts 的 PALETTE 一致；alt1 必须沿用同一套配色） */
export const C = {
  bg: [251, 246, 236] as [number, number, number],
  grid: [230, 220, 198] as [number, number, number],
  axis: [122, 111, 92] as [number, number, number],
  text: [63, 54, 38] as [number, number, number],
  num: [31, 111, 208] as [number, number, number],
  future: [159, 179, 200] as [number, number, number],
  exact: [208, 138, 42] as [number, number, number],
  threshold: [192, 57, 43] as [number, number, number],
};

export function expectNoConsoleErrors(errs: string[]): void {
  expect(errs, `控制台/页面错误：\n${errs.join('\n')}`).toEqual([]);
}

/** 渲染探针：把「画出来的东西」量成数字。Canvas 走像素，SVG 走属性，两边字段同名，断言因此可以共用。 */
export interface RenderProbe {
  renderer: 'canvas' | 'svg';
  /** 波形绘制区 CSS 尺寸 */
  waveW: number;
  waveH: number;
  /** 已走段线宽（像素当量） */
  walkedStrokePx: number;
  /** 未走段是否为虚线（按「有像素的列占比」或 stroke-dasharray 判定） */
  futureDashed: boolean;
  /** 63.2% 阈值横线是否画出来了（像素数或节点存在） */
  thresholdDrawn: number;
  /** 网格线像素数（canvas）／网格节点数（svg） */
  gridDrawn: number;
  /** τ 交点圆点直径（DOM 覆盖层的盒子，两套实现共用同一套标记元素） */
  markerDotPx: number;
  /** KCL 曲线上真实画出的点数 */
  kclPointsDrawn: number;
  /** KCL 参考线是否画出 */
  kclRefDrawn: number;
}

/**
 * 量渲染结果。两套实现共用：
 *   - 有 canvas#wave  → 走 getImageData 像素统计（参考成品）
 *   - 否则            → 走 SVG 节点属性（alt1）
 */
export async function renderProbe(page: Page): Promise<RenderProbe> {
  const raw = await page.evaluate(() => {
    const sim = window.__sim;
    const geo = sim.waveGeo();
    const dot = document.querySelector('#tau-marker .marker-dot') as HTMLElement | null;
    const dotBox = dot ? dot.getBoundingClientRect() : null;
    const waveWrap = document.getElementById('wave-wrap')!.getBoundingClientRect();
    const markerDotPx = dotBox ? Math.round(Math.min(dotBox.width, dotBox.height)) : 0;

    const canvas = document.querySelector('#wave') as HTMLCanvasElement | null;
    if (canvas && canvas.getContext) {
      const ctx = canvas.getContext('2d')!;
      const W = canvas.width;
      const H = canvas.height;
      const img = ctx.getImageData(0, 0, W, H).data;
      const num = [31, 111, 208];
      const future = [159, 179, 200];
      const threshold = [192, 57, 43];
      const grid = [230, 220, 198];
      const hit = (i: number, rgb: number[], tol = 10) =>
        Math.abs(img[i] - rgb[0]) <= tol && Math.abs(img[i + 1] - rgb[1]) <= tol && Math.abs(img[i + 2] - rgb[2]) <= tol;

      let thresholdDrawn = 0;
      let gridDrawn = 0;
      for (let p = 0, i = 0; p < W * H; p++, i += 4) {
        if (hit(i, threshold)) thresholdDrawn++;
        if (hit(i, grid)) gridDrawn++;
      }

      const box = geo.box;
      const samples = sim.snap.samples;
      // 注意：snap.samples 恒为 100 点（含尚未播放的未来段），已走段的末端不是 samples[99]，
      // 而是 playedIndex 指向的那一点（每点 0.06 ms）。用 samples[99] 会量在空白区。
      const played = Math.min(Math.max(0, sim.playedIndex ?? samples.length - 1), samples.length - 1);
      const lastT = samples[played].t;
      const xOf = (t: number) => box.left + (t / (geo.xMaxMs * 1e-3)) * (box.right - box.left);

      // 已走段线宽：在接近已走段末端（0.95·lastT）量竖直方向的连续像素数
      const xs = Math.round(xOf(lastT * 0.95));
      let walkedStrokePx = 0;
      for (let dx = -2; dx <= 2; dx++) {
        const x = xs + dx;
        if (x < 0 || x >= W) continue;
        let run = 0;
        let best = 0;
        for (let y = 0; y < H; y++) {
          // 2 px 的线抗锯齿后不是纯 #1f6fd0，用「偏蓝」判据（蓝通道明显高于红通道）；
          // 网格 #e6dcc6、阈值线 #c0392b、未走段 #9fb3c8 的 b−r 分别为 -32 / -149 / 41，都不入账。
          const k = (y * W + x) * 4;
          if (img[k + 2] - img[k] > 60 && img[k + 2] > 150) {
            run++;
            if (run > best) best = run;
          } else run = 0;
        }
        walkedStrokePx = Math.max(walkedStrokePx, best);
      }

      // 未走段：lastT 之后有 future 色像素的列占比，明显小于 1 才叫虚线
      const x0 = Math.max(0, Math.round(xOf(lastT)) + 2);
      let colsWith = 0;
      let colsAll = 0;
      for (let x = x0; x < box.right; x++) {
        colsAll++;
        let has = false;
        for (let y = Math.round(box.top); y < Math.round(box.bottom); y++) {
          if (hit((y * W + x) * 4, future)) {
            has = true;
            break;
          }
        }
        if (has) colsWith++;
      }
      const futureDashed = colsAll > 0 && colsWith / colsAll < 0.9;

      // KCL 图（同一 canvas 族里的第二块）
      const kcl = document.getElementById('kcl') as HTMLCanvasElement | null;
      let kclRefDrawn = 0;
      let kclCurveCols = 0;
      if (kcl && kcl.getContext) {
        const ctx2 = kcl.getContext('2d')!;
        const d2 = ctx2.getImageData(0, 0, kcl.width, kcl.height).data;
        for (let p = 0, i = 0; p < kcl.width * kcl.height; p++, i += 4) {
          // 1.5 px 的虚线抗锯齿后不是纯 #c0392b，故用「偏红」判据（红通道明显高于绿/蓝）；
          // 曲线点是蓝色 #1f6fd0，红蓝差为负，不会误计。
          if (d2[i] - d2[i + 1] > 60 && d2[i] - d2[i + 2] > 60) kclRefDrawn++;
          if (hit(i, num)) kclCurveCols++;
        }
      }

      return {
        renderer: 'canvas' as const,
        waveW: Math.round(waveWrap.width),
        waveH: Math.round(waveWrap.height),
        walkedStrokePx,
        futureDashed,
        thresholdDrawn,
        gridDrawn,
        markerDotPx,
        kclPointsDrawn: sim.kclGeo().pointCount,
        kclRefDrawn: kclRefDrawn,
        _kclCurvePx: kclCurveCols,
      };
    }

    // SVG 分支：属性即渲染结果
    const svg = document.querySelector('#wave-wrap svg') as SVGSVGElement | null;
    const att = (sel: string, name: string) => {
      const el = document.querySelector(sel);
      return el ? el.getAttribute(name) : null;
    };
    const walked = parseFloat(att('[data-role="wave-walked"]', 'stroke-width') ?? '0');
    const dash = att('[data-role="wave-future"]', 'stroke-dasharray') ?? '';
    const ref = document.querySelectorAll('#kcl-wrap [data-role="kcl-ref"]').length;
    const curve = document.querySelector('[data-role="kcl-curve"]');
    const curvePts = curve ? (curve.getAttribute('points') ?? '').trim().split(/\s+/).length : 0;
    return {
      renderer: 'svg' as const,
      waveW: Math.round(waveWrap.width),
      waveH: Math.round(waveWrap.height),
      walkedStrokePx: walked,
      futureDashed: dash.trim().length > 0,
      thresholdDrawn: document.querySelectorAll('#wave-wrap [data-role="wave-threshold"]').length,
      gridDrawn: document.querySelectorAll('#wave-wrap [data-role="grid"]').length,
      markerDotPx,
      kclPointsDrawn: curvePts,
      kclRefDrawn: ref,
      _svg: svg ? 1 : 0,
    };
  });
  return raw as RenderProbe;
}

