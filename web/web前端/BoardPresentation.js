import { PRESENTATION_TOKENS } from './PresentationTokens.js?v=20261114-geometric-space-r1';

// Presentation options never enter an engine, board projection or hit table.
export function normalizeBoardPresentation(value = {}) {
  value = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const decorationLevel = ['full', 'quiet', 'off'].includes(value.decorationLevel)
    ? value.decorationLevel : PRESENTATION_TOKENS.defaults.decorationLevel;
  return {
    decorationLevel,
    motion: value.motion === 'reduced' || value.reducedMotion === true ? 'reduced' : 'full',
  };
}

export function drawBoardDrafting(ctx, rect, presentation = {}, { orbital = false } = {}) {
  const { decorationLevel } = normalizeBoardPresentation(presentation);
  if (decorationLevel === 'off') return;
  const { x = 0, y = 0, width, height } = rect;
  const inset = Math.min(18, width * 0.04, height * 0.04);
  const left = x + inset, right = x + width - inset;
  const top = y + inset, bottom = y + height - inset;
  ctx.save();
  ctx.strokeStyle = PRESENTATION_TOKENS.board.decoration;
  ctx.lineWidth = 1;
  ctx.globalAlpha = decorationLevel === 'full' ? 0.5 : 0.28;
  ctx.beginPath();
  // The perimeter is deliberately open. Corner registration marks keep this
  // separate from the actual board boundary and are never registered as hits.
  for (const [cx, cy, sx, sy] of [[left, top, 1, 1], [right, top, -1, 1], [left, bottom, 1, -1], [right, bottom, -1, -1]]) {
    ctx.moveTo(cx, cy + sy * 14); ctx.lineTo(cx, cy); ctx.lineTo(cx + sx * 14, cy);
  }
  if (decorationLevel === 'full') {
    for (let px = left + 40; px < right; px += 40) {
      ctx.moveTo(px, top); ctx.lineTo(px, top + 3);
      ctx.moveTo(px, bottom); ctx.lineTo(px, bottom - 3);
    }
    for (let py = top + 40; py < bottom; py += 40) {
      ctx.moveTo(left, py); ctx.lineTo(left + 3, py);
      ctx.moveTo(right, py); ctx.lineTo(right - 3, py);
    }
    if (orbital) {
      const cx = x + width / 2, cy = y + height / 2;
      const radius = Math.min(width, height) * 0.43;
      ctx.moveTo(cx + radius, cy);
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      for (let tick = 0; tick < 48; tick++) {
        const angle = tick * Math.PI / 24;
        const length = tick % 4 === 0 ? 6 : 3;
        ctx.moveTo(cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius);
        ctx.lineTo(cx + Math.cos(angle) * (radius + length), cy + Math.sin(angle) * (radius + length));
      }
    }
  }
  ctx.stroke();
  ctx.restore();
}

// A broken neutral ring, dark separator and four short marks distinguish an
// operation from every filled player node, including the blue and cyan seats.
export function drawBoardSelection(ctx, point, radius, { pending = false } = {}) {
  const [x, y] = point;
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = PRESENTATION_TOKENS.interaction.separator;
  ctx.lineWidth = 5; ctx.stroke();
  ctx.strokeStyle = pending ? PRESENTATION_TOKENS.board.preview : PRESENTATION_TOKENS.board.selected;
  ctx.lineWidth = 2;
  ctx.setLineDash?.(pending ? PRESENTATION_TOKENS.board.previewDash : [7, 3]);
  ctx.stroke(); ctx.setLineDash?.([]);
  ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    ctx.moveTo(x + dx * (radius + 3), y + dy * (radius + 3));
    ctx.lineTo(x + dx * (radius + 7), y + dy * (radius + 7));
  }
  ctx.strokeStyle = PRESENTATION_TOKENS.interaction.accent;
  ctx.stroke(); ctx.restore();
}

// The triangle incident to each cut edge identifies its exterior, including holes
// and concave charts. The endpoint map independently determines arrow direction.
export function drawSeamMarkers(ctx, viewBoard, projected, scale, color) {
  const markers = projected.seamMarkers || [];
  const labels = [];
  if (!markers.length) return labels;
  const copies = new Map(projected.pointCopies.map(copy => [copy.id, copy]));
  const adjacent = new Map();
  for (const { copyIds } of viewBoard.faces || []) {
    for (let i = 0; i < copyIds.length; i++) {
      const a = copyIds[i], b = copyIds[(i + 1) % copyIds.length];
      let neighbors = adjacent.get(a);
      if (!neighbors) adjacent.set(a, neighbors = new Map());
      neighbors.set(b, copyIds[(i + 2) % copyIds.length]);
    }
  }
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = color;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const font = Math.max(9, Math.min(13, scale * 0.31));
  ctx.font = `bold ${font}px sans-serif`;
  ctx.lineWidth = Math.max(1, Math.min(2, scale * 0.05));
  for (const [index, marker] of markers.entries()) {
    const [a, b, c, d] = marker.anchors;
    const reverse = marker.endpointMap?.[0] === 1;
    for (const [from, to] of [[a, b], reverse ? [d, c] : [c, d]]) {
      if (!from || !to || !copies.has(from.copyId) || !copies.has(to.copyId)) continue;
      const [x, y] = from.point, dx = to.point[0] - x, dy = to.point[1] - y;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const ux = dx / length, uy = dy / length;
      const third = copies.get(adjacent.get(from.copyId)?.get(to.copyId) ?? adjacent.get(to.copyId)?.get(from.copyId));
      const sign = third && (third.x - x) * uy - (third.y - y) * ux > 0 ? -1 : 1;
      const nx = uy * sign, ny = -ux * sign;
      const offset = Math.max(9, Math.min(16, length * 0.44));
      const mx = x + dx / 2 + nx * offset, my = y + dy / 2 + ny * offset;
      const half = Math.min(9, length * 0.29), head = Math.min(4, half);
      const tipX = mx + ux * half, tipY = my + uy * half;
      ctx.beginPath();
      ctx.moveTo(mx - ux * half, my - uy * half); ctx.lineTo(tipX, tipY);
      ctx.lineTo(tipX - ux * head - uy * head * 0.65, tipY - uy * head + ux * head * 0.65);
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(tipX - ux * head + uy * head * 0.65, tipY - uy * head - ux * head * 0.65);
      ctx.stroke();
      const label = String(index + 1), width = ctx.measureText?.(label)?.width || label.length * font * 0.65;
      const clearance = Math.abs(nx) * width / 2 + Math.abs(ny) * font / 2 + 5;
      const lx = mx + nx * clearance, ly = my + ny * clearance;
      ctx.fillText?.(label, lx, ly);
      labels.push({ x: lx, y: ly, hw: width / 2 + 2, hh: font / 2 + 2 },
        { x: mx, y: my, hw: Math.abs(ux) * half + head, hh: Math.abs(uy) * half + head });
    }
  }
  ctx.restore();
  return labels;
}
