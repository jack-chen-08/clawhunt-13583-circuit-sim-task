// render 层：Canvas 2D 通用绘制辅助与几何换算（只读采样序列，不回算任何数值物理量）。
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const PALETTE = {
  bg: '#fbf6ec',
  grid: '#e6dcc6',
  axis: '#7a6f5c',
  text: '#3f3626',
  num: '#1f6fd0',
  future: '#9fb3c8',
  exact: '#d08a2a',
  threshold: '#c0392b',
  resDot: '#1f6fd0',
  ref: '#c0392b',
};

export function prepareCanvas(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('无法取得 2D 绘制上下文');
  return ctx;
}

export function clearCanvas(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

export interface LinearMap {
  (x: number): number;
}

export function makeXMap(box: Box, xMin: number, xMax: number): LinearMap {
  return (x: number) => box.left + ((x - xMin) / (xMax - xMin)) * (box.right - box.left);
}

export function makeYMap(box: Box, yMin: number, yMax: number): LinearMap {
  return (y: number) => box.bottom - ((y - yMin) / (yMax - yMin)) * (box.bottom - box.top);
}

export function drawFrame(ctx: CanvasRenderingContext2D, box: Box, xTicks: number[], yTicks: number[], xMap: LinearMap, yMap: LinearMap): void {
  ctx.save();
  ctx.lineWidth = 1;
  ctx.strokeStyle = PALETTE.grid;
  ctx.beginPath();
  for (const x of xTicks) {
    const px = Math.round(xMap(x)) + 0.5;
    ctx.moveTo(px, box.top);
    ctx.lineTo(px, box.bottom);
  }
  for (const y of yTicks) {
    const py = Math.round(yMap(y)) + 0.5;
    ctx.moveTo(box.left, py);
    ctx.lineTo(box.right, py);
  }
  ctx.stroke();
  ctx.strokeStyle = PALETTE.axis;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(box.left, box.top);
  ctx.lineTo(box.left, box.bottom);
  ctx.lineTo(box.right, box.bottom);
  ctx.stroke();
  ctx.restore();
}

export function polyline(
  ctx: CanvasRenderingContext2D,
  pts: { x: number; y: number }[],
  color: string,
  width: number,
  dash: number[] = [],
  from = 0,
  to = pts.length,
): void {
  if (pts.length === 0) return;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash(dash);
  ctx.beginPath();
  const a = Math.max(0, from);
  const b = Math.min(pts.length, to);
  for (let i = a; i < b; i++) {
    if (i === a) ctx.moveTo(pts[i].x, pts[i].y);
    else ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.stroke();
  ctx.restore();
}

export function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  ctx.save();
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
