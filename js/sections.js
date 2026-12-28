// Figures of the page, drawn from data/evidence.json (written by src/story.py) at the width they are shown.
import { mountPlanner, newHerd, PLAN_NOTE } from "./planner.js";
import { fcv, STEP_LABEL, colour, css } from "./app.js";

const GREEN = "#1f7a4d", OCHRE = "#cf8a12", BLUE = "#4a7ab5", GREY = "#aab5b0", INK = "#15201b", RUST = "#a8431a";
const phone = () => innerWidth <= 700;
const drawn = [];
let last = 0;

// draws now, and again when the page width changes; closed panels are drawn at the width of their section
function chart(id, height, fn) {
  const node = document.getElementById(id); if (!node) return;
  const go = () => {
    let w = node.parentElement.clientWidth; if (!w) w = Math.min(560, document.querySelector("#evidence").clientWidth * .5);
    const h = typeof height === "function" ? height(w) : height, svg = d3.select(node); svg.selectAll("*").remove(); svg.attr("viewBox", `0 0 ${w} ${h}`);
    node.parentElement.querySelectorAll(".ctip").forEach((t) => t.remove()); fn(svg, w, h, node);
  };
  drawn.push(go); go();
}
addEventListener("resize", () => { if (innerWidth === last) return; last = innerWidth; clearTimeout(chart.t); chart.t = setTimeout(() => drawn.forEach((f) => f()), 180); });
document.addEventListener("toggle", (e) => { if (e.target.open && e.target.querySelector("figure svg")) drawn.forEach((f) => f()); }, true);

const axis = (svg, x, y, call, base) => svg.append("g").attr("class", "ax" + (base ? " base" : "")).attr("transform", `translate(${x},${y})`).call(call);
const pctTicks = (d) => d + "%";
// a round scale around the values: { d: domain, t: ticks }
const span = (v, step, air = 0) => { const a = step * Math.floor((d3.min(v) - air) / step), b = d3.max(v) + air; return { d: [a, b], t: d3.range(a, b + 1e-9, step) }; };
function key(svg, x, y, items) {      // [text, colour, shape]
  let dx = x, dy = y; const W = +svg.attr("viewBox").split(" ")[2];
  items.forEach(([t, c, s]) => {
    const g = svg.append("g"), tx = g.append("text").attr("x", 20).attr("y", 5).text(t), w = tx.node().getComputedTextLength() + 44;
    if (dx > x && dx + w - 20 > W) { dx = x; dy += 23; }
    g.attr("transform", `translate(${dx},${dy})`); dx += w;
    if (s === "ring") g.append("circle").attr("cx", 7).attr("r", 5.5).attr("fill", "#fff").attr("stroke", c).attr("stroke-width", 2.2);
    else if (s === "dot") g.append("circle").attr("cx", 7).attr("r", 6).attr("fill", c); else g.append("rect").attr("y", -7).attr("width", 13).attr("height", 13).attr("fill", c);
  });
}
// a tooltip that follows the nearest item along x
function hover(svg, node, w, h, items, px, html, hair) {
  const box = document.createElement("div"); box.className = "ctip"; box.hidden = true; node.parentElement.append(box);
  const line = hair ? svg.append("line").attr("class", "hair").attr("y1", hair[0]).attr("y2", hair[1]) : null;
  const move = (e) => {
    const r = node.getBoundingClientRect(), k = w / r.width, mx = (e.clientX - r.left) * k, d = d3.least(items, (i) => Math.abs(px(i) - mx)), X = px(d) / k;
    box.innerHTML = html(d); box.hidden = false; if (line) line.attr("x1", px(d)).attr("x2", px(d)).style("opacity", .5);
    const top = r.top - node.parentElement.getBoundingClientRect().top + Math.max(0, (e.clientY - r.top) - box.offsetHeight - 14); box.style.top = top + "px";
    box.style.left = Math.max(0, Math.min(r.width - box.offsetWidth, X + (X > r.width / 2 ? -box.offsetWidth - 12 : 12))) + "px";
  };
  svg.on("pointermove", move).on("pointerdown", move).on("pointerleave", () => { box.hidden = true; if (line) line.style("opacity", 0); });
}
const row = (c, t, v) => `<div><span>${c ? `<i style="background:${c}"></i>` : ""}${t}</span><span>${v}</span></div>`;

export async function mountSections(state, api) {
  const ev = await (await fetch("data/evidence.json")).json(); last = innerWidth;
  calendar(ev.lists); await maps(state, api); replay(ev.s21); value(ev.value); gap(ev.gap); claims(ev.ins); skill(ev.skill); years(ev.years); clipped(ev.clip);
  await ranch(state, api);
  document.querySelectorAll("button.link[data-y]").forEach((b) => b.addEventListener("click", async () => {
    api.endTour(); api.pause(); await api.setRegion(b.dataset.r || "ca"); await api.setYear(+b.dataset.y); api.setStep(+b.dataset.s);
    document.getElementById("map-tool").scrollIntoView(); if (b.dataset.play) setTimeout(api.play, 900);
  }));
}

// when ranchers act, when the forecasts come, when the public signals come
function calendar(lists) {
  chart("fig-cal", (w) => w < 700 ? 306 : 250, (svg, w, h) => {
    const ph = w < 700, L = ph ? 8 : 214, x = d3.scaleTime().domain([new Date(2025, 5, 1), new Date(2025, 9, 31)]).range([L, w - (ph ? 8 : 20)]), R = ph ? 70 : 56, y0 = ph ? 50 : 44;
    const day = (s) => x(new Date(2025, +s.slice(0, 2) - 1, +s.slice(3)));
    d3.timeMonths(new Date(2025, 5, 1), new Date(2025, 10, 1)).forEach((d) => {
      svg.append("line").attr("x1", x(d)).attr("x2", x(d)).attr("y1", 22).attr("y2", h).attr("stroke", "#d6dedb");
      svg.append("text").attr("x", x(d) + 6).attr("y", 14).text(d3.timeFormat(ph ? "%b" : "%B")(d));
    });
    const lab = (i, t) => svg.append("text").attr("class", "k").attr("x", 0).attr("y", y0 + i * R + (ph ? -6 : 17)).text(t), at = (i) => y0 + i * R + (ph ? 4 : 0);
    lab(0, "Ranchers act");
    svg.append("rect").attr("x", x(new Date(2025, 5, 1))).attr("width", x(new Date(2025, 7, 1)) - x(new Date(2025, 5, 1))).attr("y", at(0)).attr("height", 26).attr("fill", "#dcebe2");
    svg.append("text").attr("x", x(new Date(2025, 5, 1)) + 8).attr("y", at(0) + 18).text(ph ? "Wean, cull, book hay" : "Wean early, sell culls, rent pasture, book hay");
    lab(1, "Grass Ahead forecasts");
    ["06-15", "07-01", "07-15", "08-01"].forEach((d) => { svg.append("circle").attr("cx", day(d)).attr("cy", at(1) + 13).attr("r", 8).attr("fill", GREEN); });
    lab(2, ph ? "First relief list" : "First drought relief list");
    const by = d3.groups(lists, (d) => d.date).sort((a, b) => a[0] < b[0] ? -1 : 1);
    let side = 1, prev = -99;
    const late = by.filter(([d]) => d > "08-10" && d < "09-10");
    if (ph) svg.append("text").attr("x", (day(late[0][0]) + day(late[late.length - 1][0])) / 2).attr("y", at(2) - 1).attr("text-anchor", "middle").text(late.flatMap(([, v]) => v).map((v) => v.year).sort().join(", "));
    by.forEach(([d, ys]) => {
      const X = day(d); side = !ph && X - prev < 52 ? -side : 1; prev = X;
      svg.append("circle").attr("cx", X).attr("cy", at(2) + 13).attr("r", 6.5).attr("fill", RUST).attr("stroke", "#fff").attr("stroke-width", 2);
      svg.append("text").attr("x", X).attr("y", at(2) + (side > 0 ? 38 : -1)).attr("text-anchor", "middle").text(ph && late.some(([v]) => v === d) ? "" : ys.map((v) => v.year).sort().join(ph ? ", " : " and "));
    });
    lab(3, "Insurance pays on rain of");                                                        // AFSC pays each month's rain in the second half of the next month
    [[5, "May"], [6, "June"], [7, "July"], [8, "August"]].forEach(([m, t]) => {
      const a = x(new Date(2025, m, 15)), b = x(new Date(2025, m, 30)), y = at(3) + (ph ? 6 : 8);
      svg.append("rect").attr("x", a).attr("width", b - a).attr("y", y).attr("height", 26).attr("fill", "#f1ddd2");
      svg.append("text").attr("x", (a + b) / 2).attr("y", y + 18).attr("text-anchor", "middle").text(ph ? t.slice(0, 3) : t);
    });
  });
}

// 2021 on four maps, drawn from the same cells as the map above
async function maps(state, api) {
  const box = document.getElementById("maps-2021"); if (!box) return;
  await api.loadYear(2021); const g = state.grid, ca = { grid: g, fc: state.fc[2021], prov: state.base.provinces, means: state.means.ca[2021] }, steps = [0, 1, 3, 4];
  box.innerHTML = steps.map((s) => `<div><canvas></canvas><p><b>${s === 4 ? "What the pasture grew" : "Forecast of " + STEP_LABEL[s]}</b><span>${Math.round(ca.means[s])}% of normal</span></p></div>`).join("");
  const at = (step, stat, i) => ca.fc[(step * 7 + stat) * g.n + i], pts = { type: "MultiPoint", coordinates: g.polys.flatMap((p) => [p[0], p[2]]) };
  const own = ca.prov.features.filter((f) => ["AB", "SK", "MB"].includes(f.properties.postal));
  const go = () => box.querySelectorAll("canvas").forEach((cv, j) => {
    const w = cv.parentElement.clientWidth, h = Math.round(w * .66), r = Math.min(2, devicePixelRatio || 1) * (w < 260 ? 1.5 : 1), ctx = cv.getContext("2d"); cv.width = w * r; cv.height = h * r; ctx.scale(r, r);
    const pr = d3.geoConicConformal().parallels([50, 58]).rotate([107, 0]).fitExtent([[2, 2], [w - 2, h - 2]], pts), path = d3.geoPath(pr, ctx);
    ctx.fillStyle = "#e1e7e7"; own.forEach((f) => { ctx.beginPath(); path(f); ctx.fill(); });
    for (let i = 0; i < g.n; i++) { const v = at(steps[j], 0, i); if (v >= 255) continue; ctx.fillStyle = ctx.strokeStyle = css(colour(v)); ctx.lineWidth = .4; ctx.beginPath(); g.polys[i].forEach((p, k) => { const q = pr(p); k ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.strokeStyle = "#5b6a63"; ctx.lineWidth = .9; own.forEach((f) => { ctx.beginPath(); path(f); ctx.stroke(); });
  });
  drawn.push(go); go();
}

function replay(s) {
  chart("fig-2021", (w) => w < 500 ? 330 : 380, (svg, w, h, node) => {
    const M = { l: 48, r: w < 500 ? 84 : 146, t: 34, b: 32 }, n = s.labels.length, doy = [166, 182, 196, 213, 244], x = d3.scaleLinear().domain([166, 244]).range([M.l + 12, w - M.r]), S = span([...s.series.flatMap((q) => q.values), 103], 10, 2), y = d3.scaleLinear().domain(S.d).range([h - M.b, M.t]);
    axis(svg, M.l, 0, d3.axisLeft(y).tickValues(S.t).tickSize(-(w - M.l - M.r)).tickPadding(10).tickFormat(pctTicks));
    svg.selectAll(null).data(doy).join("text").attr("x", x).attr("y", h - 8).attr("text-anchor", "middle").text((d, i) => w < 500 && i === 2 ? "" : i === n - 1 ? "Season end" : s.labels[i]);
    svg.append("line").attr("class", "ref").attr("x1", M.l).attr("x2", w - M.r).attr("y1", y(100)).attr("y2", y(100));
    const xl = x(203); svg.append("line").attr("x1", xl).attr("x2", xl).attr("y1", M.t - 12).attr("y2", h - M.b).attr("stroke", RUST).attr("stroke-width", 1.5);
    svg.append("text").attr("x", xl + 6).attr("y", M.t - 6).text(w < 500 ? "Relief list, 22 July" : "First drought relief list, 22 July");
    const col = { Saskatchewan: OCHRE, Alberta: BLUE, Manitoba: "#7a4f9c" };
    s.series.forEach((p) => {
      const pts = p.values.map((v, i) => [x(doy[i]), y(v)]);
      svg.append("path").attr("d", d3.line()(pts.slice(0, 4))).attr("fill", "none").attr("stroke", col[p.name]).attr("stroke-width", 2.4);
      svg.append("path").attr("d", d3.line()(pts.slice(3))).attr("fill", "none").attr("stroke", col[p.name]).attr("stroke-width", 2.4).attr("stroke-dasharray", "3 4");
      svg.selectAll(null).data(pts).join("circle").attr("cx", (d) => d[0]).attr("cy", (d) => d[1]).attr("r", 5.5).attr("fill", (d, i) => i === 4 ? "#fff" : col[p.name]).attr("stroke", (d, i) => i === 4 ? col[p.name] : "#fff").attr("stroke-width", 2.2);
      svg.append("text").attr("class", "k").attr("x", pts[4][0] + 14).attr("y", pts[4][1] + 5).text(`${w < 500 ? { Saskatchewan: "Sask.", Alberta: "Alta.", Manitoba: "Man." }[p.name] : p.name} ${p.values[4]}%`);
    });
    hover(svg, node, w, h, d3.range(n), (i) => x(doy[i]), (i) => `<b>${i === n - 1 ? "What the pasture grew" : "Forecast of " + s.labels[i]}</b>` + s.series.map((p) => row(col[p.name], p.name, p.values[i] + "%")).join(""), [M.t, h - M.b]);
  });
}

// share of perfect foresight's saving, by the cost of the step
function value(v) {
  let k = 1; const seg = document.getElementById("value-dates"), S = [["fc", "Grass Ahead", GREEN], ["persist", "Season so far", BLUE], ["wx", "Best weather forecast", OCHRE]];
  const draw = (svg, w, h, node) => {
    const d = v.issues[k], M = { l: 48, r: 14, t: 66, b: 50 }, X = v.ratio.map((r) => 100 * r), n = X.findIndex((r) => r > 60), x = d3.scaleLinear().domain([0, 60]).range([M.l, w - M.r]), y = d3.scaleLinear().domain([-.5, 1]).range([h - M.b, M.t]);
    const clip = "cv" + Math.round(w); svg.append("clipPath").attr("id", clip).append("rect").attr("x", M.l).attr("y", M.t).attr("width", w - M.l - M.r).attr("height", h - M.t - M.b);
    key(svg, 0, 30, S.map(([, t, c]) => [t, c])); svg.append("text").attr("x", 0).attr("y", 8).text("Share of perfect foresight's saving that is kept");
    axis(svg, M.l, 0, d3.axisLeft(y).tickValues([-.5, 0, .5, 1]).tickSize(-(w - M.l - M.r)).tickPadding(10).tickFormat((t) => Math.round(100 * t).toString().replace("-", "−") + "%"));
    axis(svg, 0, h - M.b, d3.axisBottom(x).tickValues([0, 10, 20, 30, 40, 50, 60]).tickSize(0).tickPadding(10).tickFormat(pctTicks));
    svg.append("text").attr("x", w - M.r).attr("y", h - 6).attr("text-anchor", "end").text(w < 500 ? "Cost of the step, % of the loss avoided" : "Cost of the step, % of the loss it avoids in a poor season");
    const g = svg.append("g").attr("clip-path", `url(#${clip})`), I = d3.range(n), ln = (a) => d3.line().x((i) => x(X[i])).y((i) => y(a[i]))(I);
    g.append("path").attr("d", d3.area().x((i) => x(X[i])).y0((i) => y(d.lo[i])).y1((i) => y(d.hi[i]))(I)).attr("fill", GREEN).attr("opacity", .13);
    g.append("line").attr("class", "ref").attr("x1", M.l).attr("x2", w - M.r).attr("y1", y(0)).attr("y2", y(0));
    [...S].reverse().forEach(([c, , col]) => g.append("path").attr("d", ln(d[c])).attr("fill", "none").attr("stroke", col).attr("stroke-width", c === "fc" ? 3.2 : 2.2));
    hover(svg, node, w, h, I, (i) => x(X[i]), (i) => `<b>A step at ${Math.round(X[i])}% of the loss, ${d.label}</b>` + S.map(([c, t, col]) => row(col, t, Math.round(100 * d[c][i]).toString().replace("-", "−") + "%")).join(""), [M.t, h - M.b]);
  };
  const paint = () => seg.querySelectorAll("button").forEach((b, i) => b.setAttribute("aria-pressed", i === k));
  seg.innerHTML = v.issues.map((d) => `<button>${d.label}</button>`).join(""); paint();
  chart("fig-value", 430, draw); const redraw = drawn[drawn.length - 1];
  seg.querySelectorAll("button").forEach((b, i) => b.addEventListener("click", () => { k = i; paint(); redraw(); }));
}

// Alberta's station rain index: what it paid, split by how the pasture around the station grew
function gap(rows) {
  chart("fig-gap", (w) => w < 700 ? 330 : 380, (svg, w, h, node) => {
    const M = { l: 48, r: 0, t: w < 700 ? 66 : 48, b: 30 }, x = d3.scaleBand().domain(rows.map((r) => r.year)).range([M.l, w - M.r]).padding(.34), y = d3.scaleLinear().domain([0, 80]).range([h - M.b, M.t]);
    key(svg, 0, 10, [["Paid where the pasture grew normally or better", GREEN], ["Paid where it ended below normal", GREY]]);
    axis(svg, M.l, 0, d3.axisLeft(y).tickValues([0, 20, 40, 60, 80]).tickSize(-(w - M.l - M.r)).tickPadding(10).tickFormat(pctTicks));
    axis(svg, 0, h - M.b, d3.axisBottom(x).tickSize(0).tickPadding(10).tickValues(rows.map((r) => r.year).filter((t) => w > 700 || t % 3 === 0)), 1);
    const g = svg.append("g").selectAll("g").data(rows).join("g");
    g.append("rect").attr("x", (r) => x(r.year)).attr("width", x.bandwidth()).attr("y", (r) => y(r.ok)).attr("height", (r) => y(0) - y(r.ok)).attr("fill", GREEN);
    g.append("rect").attr("x", (r) => x(r.year)).attr("width", x.bandwidth()).attr("y", (r) => y(r.dry + r.ok)).attr("height", (r) => Math.max(0, y(0) - y(r.dry) - 2)).attr("fill", GREY);
    hover(svg, node, w, h, rows, (r) => x(r.year) + x.bandwidth() / 2, (r) => `<b>${r.year}, average payment ${Math.round(r.dry + r.ok)}%</b>` + row(GREEN, "Normal pasture or better", r.ok.toFixed(1) + "%") + row(GREY, "Pasture below normal", r.dry.toFixed(1) + "%"));
  });
}

function claims(rows) {
  chart("fig-ins", 340, (svg, w, h, node) => {
    const M = { l: 46, r: 0, t: 46, b: 30 }, x = d3.scaleBand().domain(rows.map((r) => r.year)).range([M.l, w - M.r]).padding(.3), y = d3.scaleLinear().domain([0, 60]).range([h - M.b, M.t]), b = x.bandwidth() / 2;
    key(svg, 0, 10, [["Outlook on 1 July", GREEN], ["Paid by AFSC", GREY]]);
    axis(svg, M.l, 0, d3.axisLeft(y).tickValues([0, 20, 40, 60]).tickSize(-(w - M.l - M.r)).tickPadding(10).tickFormat(pctTicks));
    axis(svg, 0, h - M.b, d3.axisBottom(x).tickSize(0).tickPadding(10).tickValues(rows.map((r) => r.year).filter((t) => w > 520 || t % 2)), 1);
    [["fc", 0, GREEN], ["paid", 1, GREY]].forEach(([c, j, col]) => svg.append("g").selectAll("rect").data(rows).join("rect").attr("x", (r) => x(r.year) + j * (b + 1)).attr("width", b - 1).attr("y", (r) => y(r[c])).attr("height", (r) => y(0) - y(r[c])).attr("fill", col));
    hover(svg, node, w, h, rows, (r) => x(r.year) + b, (r) => `<b>${r.year}</b>` + row(GREEN, "Outlook on 1 July", `${Math.round(r.fc)}%, $${Math.round(r.fm)} M`) + row(GREY, "Paid", `${Math.round(r.paid)}%, $${Math.round(r.m)} M`));
  });
}

function skill(rows) {
  chart("fig-skill", (w) => w < 500 ? 340 : 390, (svg, w, h, node) => {
    const M = { l: 34, r: w < 500 ? 130 : 138, t: 30, b: 32 }, doy = [166, 182, 196, 213], x = d3.scaleLinear().domain([166, 213]).range([M.l + 14, w - M.r]), sc = span([0, ...rows.map((r) => r.clim * 1.06)], 5), y = d3.scaleLinear().domain(sc.d).range([h - M.b, M.t]);
    const S = [["clim", "Normal season", "#7d8a84"], ["weather", "Weather only", OCHRE], ["persist", "Season so far", BLUE], ["fc", "Grass Ahead", GREEN]];
    svg.append("text").attr("x", 0).attr("y", 10).text("Mean error, points of forage");
    axis(svg, M.l, 0, d3.axisLeft(y).tickValues(sc.t).tickSize(-(w - M.l - M.r)).tickPadding(10));
    svg.selectAll(null).data(rows).join("text").attr("x", (r, i) => x(doy[i])).attr("y", h - 8).attr("text-anchor", "middle").text((r) => r.label);
    S.forEach(([c, t, col]) => {
      const pts = rows.map((r, i) => [x(doy[i]), y(r[c])]), last = rows[3][c];
      svg.append("path").attr("d", d3.line()(pts)).attr("fill", "none").attr("stroke", col).attr("stroke-width", c === "fc" ? 3.4 : 2.2).attr("stroke-dasharray", c === "clim" ? "6 4" : null);
      if (c !== "clim") svg.selectAll(null).data(pts).join("circle").attr("cx", (d) => d[0]).attr("cy", (d) => d[1]).attr("r", c === "fc" ? 6 : 4.5).attr("fill", col).attr("stroke", "#fff").attr("stroke-width", 2);
      svg.append("text").attr("class", c === "fc" ? "k" : "").attr("x", w - M.r + 12).attr("y", y(last) + 5).text(`${t} ${last.toFixed(1)}`);
      if (c === "fc") rows.slice(0, 3).forEach((r, i) => svg.append("text").attr("class", "k").attr("x", x(doy[i])).attr("y", y(r.fc) + 24).attr("text-anchor", "middle").text(r.fc.toFixed(1)));
    });
    hover(svg, node, w, h, d3.range(4), (i) => x(doy[i]), (i) => `<b>Forecast of ${rows[i].label}</b>` + S.map(([c, t, col]) => row(col, t, rows[i][c].toFixed(1))).join(""), [M.t, h - M.b]);
  });
}

function years(rows) {
  chart("fig-years", (w) => w < 700 ? 310 : 330, (svg, w, h, node) => {
    const M = { l: 48, r: 0, t: 46, b: 30 }, x = d3.scaleBand().domain(rows.map((r) => r.year)).range([M.l, w - M.r]), S = span(rows.flatMap((r) => [r.fc, r.obs]), 20, 4), y = d3.scaleLinear().domain(S.d).range([h - M.b, M.t]), X = (r) => x(r.year) + x.bandwidth() / 2, sm = w < 700;
    key(svg, 0, 10, [["Forecast of 1 July", GREEN, "dot"], ["What the pasture grew", INK, "ring"]]);
    axis(svg, M.l, 0, d3.axisLeft(y).tickValues(S.t).tickSize(-(w - M.l - M.r)).tickPadding(10).tickFormat(pctTicks));
    axis(svg, 0, h - M.b, d3.axisBottom(x).tickSize(0).tickPadding(10).tickValues(rows.map((r) => r.year).filter((t) => !sm || t % 3 === 0)));
    svg.append("line").attr("class", "ref").attr("x1", M.l).attr("x2", w).attr("y1", y(100)).attr("y2", y(100));
    const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (r) => `translate(${X(r)},0)`);
    g.append("line").attr("y1", (r) => y(r.fc)).attr("y2", (r) => y(r.obs)).attr("stroke", "#93a19b").attr("stroke-width", 2);
    g.append("circle").attr("cy", (r) => y(r.obs)).attr("r", sm ? 4.5 : 6.5).attr("fill", "#fff").attr("stroke", INK).attr("stroke-width", 2.2);
    g.append("circle").attr("cy", (r) => y(r.fc)).attr("r", sm ? 4 : 5.5).attr("fill", GREEN);
    hover(svg, node, w, h, rows, X, (r) => `<b>${r.year}</b>` + row(GREEN, "Forecast of 1 July", r.fc + "%") + row("", "Grew", r.obs + "%") + (r.ltd ? row("", "On the relief list", r.ltd + " municipalities") : ""));
  });
}

// grass clipped at research stations against the 1 July forecast for the same cell
function clipped(rows) {
  chart("fig-clip", (w) => Math.min(500, w * .82 + 60), (svg, w, h) => {
    const st = [...new Set(rows.map((r) => r.st))], col = d3.scaleOrdinal().domain(st).range([GREEN, OCHRE, BLUE, "#7a4f9c"]), M = { l: 52, r: 8, t: w < 560 ? 104 : 80, b: 50 };
    const S = span(rows.map((r) => r.fc), 20, 6), x = d3.scaleLinear().domain(S.d).range([M.l, w - M.r]), y = d3.scaleLinear().domain([0, 280]).range([h - M.b, M.t]);
    key(svg, 0, 10, st.map((s) => [s, col(s), "dot"])); svg.append("text").attr("x", 0).attr("y", M.t - 18).text("Weighed grass");
    axis(svg, M.l, 0, d3.axisLeft(y).tickValues([0, 100, 200]).tickSize(-(w - M.l - M.r)).tickPadding(10).tickFormat(pctTicks));
    axis(svg, 0, h - M.b, d3.axisBottom(x).tickValues(S.t).tickSize(0).tickPadding(10).tickFormat(pctTicks), 1);
    svg.append("text").attr("x", w - M.r).attr("y", h - 6).attr("text-anchor", "end").text("Forecast of 1 July");
    svg.append("line").attr("class", "ref").attr("x1", x(100)).attr("x2", x(100)).attr("y1", M.t).attr("y2", h - M.b); svg.append("line").attr("class", "ref").attr("x1", M.l).attr("x2", w - M.r).attr("y1", y(100)).attr("y2", y(100));
    svg.append("g").selectAll("circle").data(rows).join("circle").attr("cx", (r) => x(r.fc)).attr("cy", (r) => y(r.clip)).attr("r", 6.5).attr("fill", (r) => col(r.st)).attr("stroke", "#fff").attr("stroke-width", 1.6)
      .append("title").text((r) => `${r.st}, ${r.year}: forecast ${r.fc}%, weighed ${r.clip}%`);
  });
}

// the page's own planner: the flagged Saskatchewan cell with the most pasture, on 1 July 2021
async function ranch(state, api) {
  const el = document.getElementById("planner-page"); if (!el) return;
  await api.loadYear(2021);
  const g = state.grid, m = state.meta; let i = -1;
  for (let j = 0; j < g.n; j++) if (m.ccs[g.ccs[j]].pr === "Saskatchewan" && fcv(2021, 1, 6, j) >= 50 && fcv(2021, 1, 6, j) < 255 && (i < 0 || g.ha[j] > g.ha[i])) i = j;
  const p = fcv(2021, 1, 0, i), lo = fcv(2021, 1, 1, i), hi = fcv(2021, 1, 2, i), name = m.ccs[g.ccs[i]].name;
  document.querySelector(".pl-where").innerHTML = `The example is ${name}, Saskatchewan, on ${STEP_LABEL[1]} 2021. The forecast was <b>${p}%</b> of normal, with a likely range of ${lo} to ${hi}%. The season ended at <b>${fcv(2021, 4, 0, i)}%</b>.`;
  document.querySelector(".pl-where").insertAdjacentHTML("afterend", `<details><summary>Rates used</summary><p>${PLAN_NOTE}</p></details>`);
  mountPlanner(el, { p, lo, step: 1, year: 2021, prov: "Saskatchewan" }, newHerd());
}
