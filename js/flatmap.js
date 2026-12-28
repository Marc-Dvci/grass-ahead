// The map on a plain canvas, for a browser without WebGL: the same cells, outlines, towns and colours. Hover, click, drag and the zoom buttons work the same way.
export const webgl = () => { try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; } };

export function flatMap({ parent, scene, onView, onHover, onClick }) {      // scene() gives what to draw now; onView hears of every move
  const cv = document.createElement("canvas"), box = document.createElement("div"); box.append(cv); parent.prepend(box); cv.style.cssText = "display:block;width:100%;height:100%;touch-action:pan-y"; box.style.cssText = "position:absolute;inset:0";
  let view, vp, due, from;
  const rgb = (c) => `rgba(${c[0]},${c[1]},${c[2]},${(c[3] ?? 255) / 255})`;
  const rings = (g) => g.type === "Polygon" ? g.coordinates : g.type === "MultiPolygon" ? g.coordinates.flat() : [];
  const draw = () => {
    due = 0; const w = parent.clientWidth, h = parent.clientHeight, r = devicePixelRatio || 1; if (!view || !w) return;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    vp = new deck.WebMercatorViewport({ width: w, height: h, ...view }); const c = cv.getContext("2d"), s = scene(); c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h); c.lineJoin = "round";
    const trace = (pts) => { pts.forEach((q, i) => { const [x, y] = vp.project(q); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); };
    const areas = (fc, fill, line, width) => fc.features.forEach((f) => { c.beginPath(); rings(f.geometry).forEach(trace); if (fill) { c.fillStyle = rgb(fill(f)); c.fill("evenodd"); } if (line) { c.strokeStyle = rgb(line(f)); c.lineWidth = width; c.stroke(); } });
    areas(s.provinces, s.land); areas(s.lakes, () => [189, 209, 220]);
    s.polys.forEach((p, i) => { c.beginPath(); trace(p); c.fillStyle = c.strokeStyle = rgb(s.cell(i)); c.fill(); c.lineWidth = .4; c.stroke(); });      // the hairline closes the seams between cells
    areas(s.provinces, null, s.border, 1.1);
    if (s.picked >= 0) { c.beginPath(); trace(s.polys[s.picked]); c.strokeStyle = "#15201b"; c.lineWidth = 3.5; c.stroke(); }
    c.textAlign = "center"; c.textBaseline = "middle";
    s.towns.forEach((t) => { const [x, y] = vp.project(t.xy); c.font = `${t.bold ? "700 17px" : "600 14px"} 'Libre Franklin', sans-serif`; c.lineWidth = 4; c.strokeStyle = "rgba(255,255,255,.92)"; c.strokeText(t.name, x, y + (t.dy || 0)); c.fillStyle = "#15201b"; c.fillText(t.name, x, y + (t.dy || 0)); });
  };
  const redraw = () => { due = due || requestAnimationFrame(draw); };
  const at = (e) => { const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; if (!vp) return [-1, x, y]; const q = vp.unproject([x, y]); return [scene().polys.findIndex((p) => d3.polygonContains(p, q)), x, y]; };
  cv.addEventListener("pointerdown", (e) => { from = { x: e.clientX, y: e.clientY, view, moved: false }; if (e.pointerType === "mouse") cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", (e) => {
    if (!from) { const [i, x, y] = at(e); cv.style.cursor = i < 0 ? "grab" : "pointer"; return onHover(i, x, y); }
    const dx = e.clientX - from.x, dy = e.clientY - from.y; if (!from.moved && Math.hypot(dx, dy) < 5) return;
    from.moved = true; const v = new deck.WebMercatorViewport({ width: cv.clientWidth, height: cv.clientHeight, ...from.view }), [longitude, latitude] = v.unproject([cv.clientWidth / 2 - dx, cv.clientHeight / 2 - dy]);
    view = { ...from.view, longitude, latitude }; onView(view); onHover(-1, 0, 0); redraw();
  });
  cv.addEventListener("pointerup", (e) => { const was = from; from = null; if (was && !was.moved) { const [i] = at(e); if (i >= 0) onClick(i); } });
  cv.addEventListener("pointercancel", () => { from = null; }); cv.addEventListener("pointerleave", () => { if (!from) onHover(-1, 0, 0); });
  addEventListener("resize", redraw);
  return { redraw, look: (v) => { view = { longitude: v.longitude, latitude: v.latitude, zoom: v.zoom }; redraw(); } };
}
