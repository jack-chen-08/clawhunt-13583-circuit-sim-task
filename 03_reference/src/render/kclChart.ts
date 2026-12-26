// render 层：KCL 残差图（对数纵轴，10^-18 .. 10^-8 A），参考线 10^-9 A。
import { PALETTE, clearCanvas, drawFrame, makeXMap, prepareCanvas, type Box } from './canvas';

export const KCL_W = 960;
export const KCL_H = 170;
export const KCL_LOG_MIN = -18;
export const KCL_LOG_MAX = -8;

export function kclBox(): Box {
  return { left: 96, top: 16, right: 936, bottom: 132 };
}

export interface KclOpts {
  /** 每个采样点的残差（A） */
  residuals: number[];
  xMaxMs: number;
  /** 参考线阈值（A） */
  tol: number;
}

export interface KclGeometry {
  box: Box;
  width: number;
  height: number;
  logMin: number;
  logMax: number;
  tickLogs: number[];
  pointCount: number;
  /** 参考线在画布内的百分比高度（供 DOM 覆盖层用） */
  refPctTop: number;
  refValue: number;
  maxResidual: number;
}

export function kclLogValue(r: number): number {
  const v = r > 1e-300 ? r : 1e-300;
  return Math.max(KCL_LOG_MIN, Math.min(KCL_LOG_MAX, Math.log10(v)));
}

export function drawKclChart(canvas: HTMLCanvasElement, opts: KclOpts): KclGeometry {
  const ctx = prepareCanvas(canvas);
  const box = kclBox();
  clearCanvas(ctx, KCL_W, KCL_H);
  const xMap = makeXMap(box, 0, opts.xMaxMs);
  const span = KCL_LOG_MAX - KCL_LOG_MIN;
  const yMapLog = (logv: number) => box.bottom - ((logv - KCL_LOG_MIN) / span) * (box.bottom - box.top);
  const tickLogs: number[] = [];
  for (let k = KCL_LOG_MIN; k <= KCL_LOG_MAX; k++) tickLogs.push(k);
  drawFrame(ctx, box, [], tickLogs.map((k) => yMapLog(k)), xMap, (k: number) => yMapLog(k));

  // 参考线 10^-9 A
  const yRef = yMapLog(kclLogValue(opts.tol));
  ctx.save();
  ctx.strokeStyle = PALETTE.ref;
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(box.left, yRef);
  ctx.lineTo(box.right, yRef);
  ctx.stroke();
  ctx.restore();

  // 纵轴刻度与单位（对数刻度，逐档标注 10^k A）
  const sup: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  const pow = (k: number) => `10${String(k).split('').map((ch) => sup[ch] ?? ch).join('')}`;
  ctx.save();
  ctx.fillStyle = PALETTE.text;
  ctx.font = '11px "Noto Sans SC","Source Han Sans SC",system-ui,sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (const k of tickLogs) ctx.fillText(pow(k), box.left - 8, yMapLog(k));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('KCL 残差 / A', 6, 2);
  // 横轴时间刻度
  for (let t = 0; t <= opts.xMaxMs; t += 1) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(`${t}`, xMap(t), box.bottom + 4);
  }
  ctx.textAlign = 'right';
  ctx.fillText('t / ms', box.right, box.bottom + 4);
  ctx.restore();

  // 采样点：小方块，逐点绘制
  let maxResidual = 0;
  ctx.save();
  ctx.fillStyle = PALETTE.resDot;
  opts.residuals.forEach((r, i) => {
    const tMs = (i + 1) * 0.06;
    const x = xMap(Math.min(tMs, opts.xMaxMs));
    const y = yMapLog(kclLogValue(r));
    ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    if (r > maxResidual) maxResidual = r;
  });
  ctx.restore();

  return {
    box,
    width: KCL_W,
    height: KCL_H,
    logMin: KCL_LOG_MIN,
    logMax: KCL_LOG_MAX,
    tickLogs,
    pointCount: opts.residuals.length,
    refPctTop: (yRef / KCL_H) * 100,
    refValue: opts.tol,
    maxResidual,
  };
}
