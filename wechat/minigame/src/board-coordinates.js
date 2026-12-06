// All positions and obstacles are in logical canvas pixels. Labels belong to
// one chart copy, even when several copies share a canonical topology vertex.
export function drawGridCoordinates(ctx, points, spacing, bounds, obstacles = []) {
  ctx.save();
  ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#aac0d5';
  const occupied = [...obstacles];
  for (const p of points) occupied.push({ x: p.x, y: p.y, hw: p.radius, hh: p.radius });
  const stride = Math.max(1, Math.ceil(32 / spacing));
  for (const p of points.sort((a, b) => Number(b.focus) - Number(a.focus))) {
    const [q, r] = p.coordinate;
    if (!p.focus && (q % stride || r % stride)) continue;
    if (p.x < bounds.x || p.x > bounds.x + bounds.width || p.y < bounds.y || p.y > bounds.y + bounds.height) continue;
    const label = `${q},${r}`, hw = (ctx.measureText?.(label)?.width || label.length * 6) / 2 + 1, hh = 6;
    const gap = p.radius + 2;
    for (const [dx, dy] of [[0, gap + hh], [0, -gap - hh], [gap + hw, 0], [-gap - hw, 0]]) {
      const x = p.x + dx, y = p.y + dy;
      if (x - hw < bounds.x || x + hw > bounds.x + bounds.width ||
          y - hh < bounds.y || y + hh > bounds.y + bounds.height) continue;
      if (occupied.some(rect => Math.abs(rect.x - x) < rect.hw + hw && Math.abs(rect.y - y) < rect.hh + hh)) continue;
      ctx.fillText(label, x, y);
      occupied.push({ x, y, hw: hw + 1, hh: hh + 1 });
      break;
    }
  }
  ctx.restore();
}
