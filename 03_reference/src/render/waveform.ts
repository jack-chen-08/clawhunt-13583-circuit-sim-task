// render 层：示波器画布（节点电压 v(t)）。只读采样序列 + 已推进点数，不做任何物理计算。
// 三组曲线：解析解（橙，细虚线）、数值已推进段（蓝，2px 实线）、数值未推进段（灰蓝，虚线）。
import { PALETTE, clearCanvas, dot, drawFrame, makeXMap, makeYMap, polyline, prepareCanvas, type Box } from './canvas';
import type { PlotPoint } from '../engine/engine';

export const WAVE_W = 960;
export const WAVE_H = 540;

export function waveBox(): Box {
  return { left: 64, top: 28, right: 936, bottom: 492 };
}

export interface WaveOpts {
  /** 已推进到的序列下标（含）：0..playedIndex 为实线 */
  playedIndex: number;
  yMax: number;
  xMaxMs: number;
  thresholdV?: number;
  /** 63.2% 阈值的穿越点（由 sample 层插值给出），渲染层只负责画点 */
  cross?: { t: number; v: number };
}

export interface WaveGeometry {
  box: Box;
  width: number;
  height: number;
  yMax: number;
  xMaxMs: number;
  /** 已推进边界在画布内的像素 x */
  playedX: number;
  /** DOM 覆盖层用的百分比位置 */
  playedXPct: number;
  totalPoints: number;
  playedPoints: number;
  thresholdPctTop: number | null;
  xTicksMs: number[];
  yTicksV: number[];
}

export function drawWaveform(canvas: HTMLCanvasElement, series: PlotPoint[], opts: WaveOpts): WaveGeometry {
  const ctx = prepareCanvas(canvas);
  const box = waveBox();
  clearCanvas(ctx, WAVE_W, WAVE_H);
  const xMap = makeXMap(box, 0, opts.xMaxMs);
  const yMap = makeYMap(box, 0, opts.yMax);
  const xTicksMs: number[] = [];
  for (let t = 0; t <= opts.xMaxMs + 1e-9; t += 0.5) xTicksMs.push(Math.round(t * 10) / 10);
  const yTicksV: number[] = [];
  for (let v = 0; v <= opts.yMax + 1e-9; v += 1) yTicksV.push(v);
  drawFrame(ctx, box, xTicksMs, yTicksV, xMap, yMap);

  // 轴标注：横轴每 1 ms 一个数字，纵轴每 1 V 一个数字，零电平线单独标 v = 0
  ctx.save();
  ctx.fillStyle = PALETTE.text;
  ctx.font = '12px "Noto Sans SC","Source Han Sans SC",system-ui,sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (const t of xTicksMs) {
    if (Math.abs(t - Math.round(t)) < 1e-9) ctx.fillText(`${Math.round(t)}`, xMap(t), box.bottom + 6);
  }
  ctx.fillText('t / ms', box.right, box.bottom + 6);
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const v of yTicksV) ctx.fillText(`${v}`, box.left - 8, yMap(v));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('v / V', 4, 4);
  ctx.fillStyle = PALETTE.axis;
  ctx.fillText('零电平线 v = 0', box.left + 6, box.bottom - 18);
  ctx.restore();

  const numPts = series.map((p) => ({ x: xMap(p.t * 1e3), y: yMap(Math.max(0, Math.min(opts.yMax, p.vNum))) }));
  const exactPts = series.map((p) => ({ x: xMap(p.t * 1e3), y: yMap(Math.max(0, Math.min(opts.yMax, p.vExact))) }));

  // 解析解：细虚线（在数值曲线之下）
  polyline(ctx, exactPts, PALETTE.exact, 1, [4, 4]);

  const played = Math.max(0, Math.min(series.length - 1, opts.playedIndex));

  // 未推进段：虚线
  polyline(ctx, numPts, PALETTE.future, 1.5, [5, 5], played, numPts.length);
  // 已推进段：实线 2px
  polyline(ctx, numPts, PALETTE.num, 2, [], 0, played + 1);

  // 推进头竖线
  const playedX = played < numPts.length ? numPts[played].x : numPts[numPts.length - 1].x;
  ctx.save();
  ctx.strokeStyle = PALETTE.num;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(playedX, box.top);
  ctx.lineTo(playedX, box.bottom);
  ctx.stroke();
  ctx.restore();

  // 63.2% 阈值横线与穿越点（6 像素圆点，即半径 3 像素）
  if (opts.thresholdV !== undefined) {
    const yThr = yMap(opts.thresholdV);
    ctx.save();
    ctx.strokeStyle = PALETTE.threshold;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 4]);
    ctx.beginPath();
    ctx.moveTo(box.left, yThr);
    ctx.lineTo(box.right, yThr);
    ctx.stroke();
    ctx.restore();
    if (opts.cross) dot(ctx, xMap(opts.cross.t * 1e3), yMap(opts.cross.v), 3, PALETTE.threshold);
  }

  return {
    box,
    width: WAVE_W,
    height: WAVE_H,
    yMax: opts.yMax,
    xMaxMs: opts.xMaxMs,
    playedX,
    playedXPct: (playedX / WAVE_W) * 100,
    totalPoints: series.length,
    playedPoints: played + 1,
    thresholdPctTop: opts.thresholdV === undefined ? null : (yMap(opts.thresholdV) / WAVE_H) * 100,
    xTicksMs,
    yTicksV,
  };
}

/** 供 DOM 覆盖层换算：把 (t, v) 转成相对 wrap 的百分比。 */
export function wavePercentOf(tSec: number, v: number, box: Box, xMaxMs: number, yMax: number): { leftPct: number; topPct: number } {
  const xMap = makeXMap(box, 0, xMaxMs);
  const yMap = makeYMap(box, 0, yMax);
  return {
    leftPct: (xMap(tSec * 1e3) / WAVE_W) * 100,
    topPct: (yMap(v) / WAVE_H) * 100,
  };
}
