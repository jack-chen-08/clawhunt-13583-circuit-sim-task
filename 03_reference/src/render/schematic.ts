// render 层：拓扑示意 SVG（随拓扑与参数变化，纯字符串拼装，不含交互）。
export interface SchematicParams {
  topology: 'rc_charge' | 'rl_start' | 'rlc_step';
  r_ohm: number;
  c_uf: number;
  l_mh: number;
  vsrc_v: number;
}

function zigzag(x0: number, x1: number, y: number): string {
  const n = 6;
  const step = (x1 - x0) / n;
  const amp = 7;
  const pts: string[] = [`${x0},${y}`];
  for (let i = 0; i < n; i++) {
    const x = x0 + step * (i + 0.5);
    pts.push(`${x.toFixed(1)},${(i % 2 === 0 ? y - amp : y + amp).toFixed(1)}`);
  }
  pts.push(`${x1},${y}`);
  return `<polyline points="${pts.join(' ')}" fill="none" stroke="#3f3626" stroke-width="2"/>`;
}

function coil(x0: number, x1: number, y: number): string {
  const n = 3;
  const step = (x1 - x0) / n;
  let d = `M ${x0} ${y}`;
  for (let i = 0; i < n; i++) {
    const xa = x0 + step * i;
    const xb = xa + step;
    d += ` A ${(step / 2).toFixed(1)} ${(step / 2).toFixed(1)} 0 0 1 ${xb} ${y}`;
  }
  return `<path d="${d}" fill="none" stroke="#3f3626" stroke-width="2"/>`;
}

function capPlates(x: number, y: number): string {
  return (
    `<line x1="${x}" y1="${y - 10}" x2="${x}" y2="${y + 10}" stroke="#3f3626" stroke-width="2.5"/>` +
    `<line x1="${x - 8}" y1="${y}" x2="${x + 8}" y2="${y}" stroke="#3f3626" stroke-width="2.5"/>` +
    `<line x1="${x + 2}" y1="${y - 10}" x2="${x + 2}" y2="${y + 10}" stroke="#3f3626" stroke-width="2.5"/>`
  );
}

export function schematicSvg(p: SchematicParams): string {
  const W = 280;
  const H = 124;
  const top = 34;
  const bot = 96;
  const left = 34;
  const right = 246;
  const parts: string[] = [];

  // 外框走线
  parts.push(`<polyline points="${left},${bot} ${left},${top} ${right},${top} ${right},${bot}" fill="none" stroke="#3f3626" stroke-width="2"/>`);
  parts.push(`<polyline points="${left},${bot} ${right},${bot}" fill="none" stroke="#3f3626" stroke-width="2"/>`);

  // 电压源
  parts.push(`<circle cx="${left}" cy="${(top + bot) / 2}" r="14" fill="#fbf6ec" stroke="#3f3626" stroke-width="2"/>`);
  parts.push(`<text x="${left}" y="${(top + bot) / 2 + 4}" text-anchor="middle" font-size="12" fill="#3f3626">V1</text>`);
  parts.push(`<circle cx="${left}" cy="${bot}" r="4" fill="#3f3626"/>`);
  parts.push(`<text x="${left - 12}" y="${(top + bot) / 2 - 18}" font-size="11" fill="#7a6f5c">${p.vsrc_v} V</text>`);

  if (p.topology === 'rc_charge') {
    parts.push(zigzag(70, 150, top));
    parts.push(`<text x="96" y="${top - 14}" font-size="11" fill="#3f3626">R1 ${p.r_ohm} Ω</text>`);
    parts.push(capPlates(right, (top + bot) / 2));
    parts.push(`<text x="${right - 34}" y="${(top + bot) / 2 + 26}" font-size="11" fill="#3f3626">C1 ${p.c_uf} µF</text>`);
    parts.push(`<text x="${right - 8}" y="${top - 8}" font-size="11" fill="#1f6fd0">节点 2</text>`);
    parts.push(`<text x="${left + 6}" y="${top - 8}" font-size="11" fill="#1f6fd0">节点 1</text>`);
  } else if (p.topology === 'rl_start') {
    parts.push(zigzag(70, 150, top));
    parts.push(`<text x="96" y="${top - 14}" font-size="11" fill="#3f3626">R1 ${p.r_ohm} Ω</text>`);
    parts.push(`<g transform="rotate(90 ${right} ${(top + bot) / 2})">${coil(right - 26, right + 26, (top + bot) / 2)}</g>`);
    parts.push(`<text x="${right - 40}" y="${(top + bot) / 2 + 44}" font-size="11" fill="#3f3626">L1 ${p.l_mh} mH</text>`);
    parts.push(`<text x="${right - 8}" y="${top - 8}" font-size="11" fill="#1f6fd0">节点 2</text>`);
    parts.push(`<text x="${left + 6}" y="${top - 8}" font-size="11" fill="#1f6fd0">节点 1</text>`);
  } else {
    parts.push(zigzag(56, 116, top));
    parts.push(`<text x="64" y="${top - 14}" font-size="11" fill="#3f3626">R1 ${p.r_ohm} Ω</text>`);
    parts.push(coil(150, 210, top));
    parts.push(`<text x="156" y="${top - 14}" font-size="11" fill="#3f3626">L1 ${p.l_mh} mH</text>`);
    parts.push(capPlates(right, (top + bot) / 2));
    parts.push(`<text x="${right - 44}" y="${(top + bot) / 2 + 26}" font-size="11" fill="#3f3626">C1 ${p.c_uf} µF</text>`);
    parts.push(`<text x="${left + 8}" y="${top + 18}" font-size="11" fill="#1f6fd0">节点 1</text>`);
    parts.push(`<text x="128" y="${top + 18}" font-size="11" fill="#1f6fd0">节点 2</text>`);
    parts.push(`<text x="${right - 30}" y="${top - 8}" font-size="11" fill="#1f6fd0">节点 3</text>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="拓扑示意">${parts.join('')}</svg>`;
}
