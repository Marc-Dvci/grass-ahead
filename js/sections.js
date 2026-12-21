// Evidence and replay figures, drawn from data/evidence.json (written by src/story.py).
const MUTED = "#737b88", TEXT = "#eef0ea", GRASS = "#5fc27e", DRY = "#d9762a", STRAW = "#e2b862", LINE = "rgba(220,232,255,.09)";

import { mountPlanner, PLAN_NOTE } from "./planner.js";
import { fcv, STEP_LABEL } from "./app.js";

const PH = innerWidth < 700;        // phones: the charts are drawn for a 400-unit width, so nothing is cut off

export async function mountSections(state, api) {
  const ev = await (await fetch("data/evidence.json")).json();
  skill(ev.skill);
  years(ev.years);
  replay2021(ev.s21);
  gap(ev.gap);
  claims(ev.ins);
  clipped(ev.clip);
  await ranch(state, api);
  document.querySelectorAll(".replay").forEach((b) => b.addEventListener("click", async () => {
    await api.setRegion(b.dataset.r || "ca");
    await api.setYear(+b.dataset.y); api.setStep(+b.dataset.s);
    document.getElementById("top").scrollIntoView({ behavior: "smooth" });
  }));
}

function axisStyle(g) { g.selectAll("text").attr("fill", MUTED).style("font", "500 11px Inter, sans-serif"); g.selectAll("line,path").attr("stroke", LINE); }

function skill(rows) {
  const svg = d3.select("#fig-skill"); if (svg.empty()) return;
  const W = PH ? 400 : 960, H = PH ? 470 : 360, M = PH ? { l: 66, r: 30, t: 58, b: 30 } : { l: 110, r: 40, t: 30, b: 34 };
  svg.attr("viewBox", `0 0 ${W} ${H}`);
  const keys = [["clim", "Normal season", "#4b5363"], ["persist", "Season so far, carried forward", "#7d8696"], ["weather", "Weather only, no satellite", "#a9894f"], ["fc", "Grass Ahead", GRASS]];
  const y0 = d3.scaleBand().domain(rows.map((r) => r.label)).range([M.t, H - M.b]).padding(0.28);
  const y1 = d3.scaleBand().domain(keys.map((k) => k[0])).range([0, y0.bandwidth()]).padding(0.12);
  const x = d3.scaleLinear().domain([0, d3.max(rows, (r) => Math.max(r.clim, r.persist, r.weather, r.fc)) * 1.08]).range([M.l, W - M.r]);
  svg.append("g").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(PH ? 4 : 6).tickFormat((d) => d + " pts")).call(axisStyle);
  svg.append("g").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y0).tickSize(0)).call(axisStyle).selectAll("text").attr("fill", TEXT).style("font", "500 13px Inter, sans-serif");
  const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (r) => `translate(0,${y0(r.label)})`);
  g.selectAll("rect").data((r) => keys.map((k) => ({ k: k[0], c: k[2], v: r[k[0]] }))).join("rect")
    .attr("x", M.l).attr("y", (d) => y1(d.k)).attr("height", y1.bandwidth()).attr("width", (d) => x(d.v) - M.l).attr("fill", (d) => d.c).attr("rx", 2);
  g.selectAll("text.v").data((r) => keys.map((k) => ({ k: k[0], v: r[k[0]] }))).join("text").attr("class", "v")
    .attr("x", (d) => x(d.v) + 6).attr("y", (d) => y1(d.k) + y1.bandwidth() / 2 + 4).attr("fill", (d) => d.k === "fc" ? GRASS : MUTED)
    .style("font", "600 11px 'JetBrains Mono', monospace").text((d) => d.v.toFixed(1));
  const lg = svg.append("g").attr("transform", `translate(${PH ? 4 : M.l},12)`);
  keys.forEach((k, i) => { const o = lg.append("g").attr("transform", PH ? `translate(${(i % 2) * 205},${(i >> 1) * 22})` : `translate(${i * 205},0)`); o.append("rect").attr("width", 12).attr("height", 12).attr("y", -9).attr("fill", k[2]).attr("rx", 2); o.append("text").attr("x", 18).attr("fill", MUTED).style("font", "500 12px Inter").text(k[1]); });
}

function years(rows) {
  const svg = d3.select("#fig-years"); if (svg.empty()) return;
  const W = PH ? 400 : 960, H = 300, M = { l: PH ? 38 : 50, r: PH ? 4 : 20, t: 46, b: 34 };
  svg.attr("viewBox", `0 0 ${W} ${H}`);
  const x = d3.scaleBand().domain(rows.map((r) => r.year)).range([M.l, W - M.r]).padding(0.35);
  const lo = d3.min(rows, (r) => Math.min(r.fc, r.obs)), hi = d3.max(rows, (r) => Math.max(r.fc, r.obs));
  const y = d3.scaleLinear().domain([Math.min(50, lo - 5), Math.max(130, hi + 5)]).range([H - M.b, M.t]);
  svg.append("g").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).tickSize(0).tickValues(rows.map((r) => r.year).filter((v) => !PH || v % 3 === 0))).call(axisStyle);
  svg.append("g").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat((d) => d + "%")).call(axisStyle);
  svg.append("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(100)).attr("y2", y(100)).attr("stroke", "rgba(255,255,255,.3)").attr("stroke-dasharray", "3 3");
  const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (r) => `translate(${x(r.year) + x.bandwidth() / 2},0)`);
  g.append("line").attr("y1", (r) => y(r.fc)).attr("y2", (r) => y(r.obs)).attr("stroke", "rgba(255,255,255,.25)");
  g.append("circle").attr("cy", (r) => y(r.obs)).attr("r", PH ? 4.5 : 6).attr("fill", "none").attr("stroke", STRAW).attr("stroke-width", 2);
  g.append("circle").attr("cy", (r) => y(r.fc)).attr("r", PH ? 3.8 : 5).attr("fill", GRASS);
  g.filter((r) => r.ltd > 0).append("text").attr("y", M.t - 6).attr("text-anchor", "middle").attr("fill", MUTED).style("font", PH ? "500 7.5px Inter" : "500 10px Inter").text((r) => r.ltd);
  const lg = svg.append("g").attr("transform", `translate(${M.l + 10},12)`);
  lg.append("circle").attr("r", 5).attr("fill", GRASS); lg.append("text").attr("x", 12).attr("y", 4).attr("fill", MUTED).style("font", "500 12px Inter").text("Forecast issued 1 July");
  lg.append("circle").attr("cx", 180).attr("r", 6).attr("fill", "none").attr("stroke", STRAW).attr("stroke-width", 2); lg.append("text").attr("x", 192).attr("y", 4).attr("fill", MUTED).style("font", "500 12px Inter").text("What the pasture grew");
}

function replay2021(s) {
  const svg = d3.select("#fig-2021"); if (svg.empty() || !s) return;
  const W = PH ? 400 : 960, H = 330, M = PH ? { l: 38, r: 118, t: 20, b: 34 } : { l: 50, r: 150, t: 20, b: 34 };
  svg.attr("viewBox", `0 0 ${W} ${H}`);
  const steps = s.labels;
  const x = d3.scalePoint().domain(d3.range(steps.length)).range([M.l + (PH ? 12 : 20), W - M.r - (PH ? 6 : 20)]);
  const all = s.series.flatMap((p) => p.values.concat([p.hay]).filter((v) => v != null));
  const y = d3.scaleLinear().domain([Math.min(20, d3.min(all) - 5), 110]).range([H - M.b, M.t]);
  svg.append("g").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).tickFormat((i) => steps[i]).tickSize(0)).call(axisStyle);
  svg.append("g").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat((d) => d + "%")).call(axisStyle);
  svg.append("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(100)).attr("y2", y(100)).attr("stroke", "rgba(255,255,255,.3)").attr("stroke-dasharray", "3 3");
  if (s.ltd_x != null) {
    const xl = x(0) + (x(steps.length - 1) - x(0)) * s.ltd_x;
    svg.append("line").attr("x1", xl).attr("x2", xl).attr("y1", M.t).attr("y2", H - M.b).attr("stroke", "rgba(255,255,255,.6)").attr("stroke-dasharray", "4 4");
    svg.append("text").attr("x", PH ? xl : xl + 6).attr("y", PH ? M.t - 6 : M.t + 12).attr("text-anchor", PH ? "middle" : "start").attr("fill", TEXT).style("font", "500 11.5px Inter").text(s.ltd_label);
  }
  const col = [DRY, STRAW, GRASS];
  s.series.forEach((p, j) => {
    const pts = p.values.map((v, i) => ({ i, v })).filter((d) => d.v != null);
    svg.append("path").attr("d", d3.line().x((d) => x(d.i)).y((d) => y(d.v))(pts)).attr("fill", "none").attr("stroke", col[j]).attr("stroke-width", 2.2);
    svg.selectAll(null).data(pts).join("circle").attr("cx", (d) => x(d.i)).attr("cy", (d) => y(d.v)).attr("r", 4).attr("fill", col[j]);
    const last = pts[pts.length - 1];
    svg.append("text").attr("x", x(last.i) + 10).attr("y", y(last.v) + 4).attr("fill", col[j]).style("font", "600 12px Inter").text(`${p.name} ${last.v}%`);
    if (p.hay != null) {
      svg.append("text").attr("x", W - M.r + 12).attr("y", y(p.hay) + 4).attr("fill", MUTED).style("font", "500 11px Inter").text(`hay ${p.hay}%`);
      svg.append("line").attr("x1", W - M.r + 2).attr("x2", W - M.r + 9).attr("y1", y(p.hay)).attr("y2", y(p.hay)).attr("stroke", col[j]).attr("stroke-width", 2);
    }
  });
}

// the page's own planner: the flagged Saskatchewan cell with the most pasture, on 1 July 2021
async function ranch(state, api) {
  const el = document.getElementById("planner-page"); if (!el) return;
  await api.loadYear(2021);
  const g = state.grid, m = state.meta; let i = -1;
  for (let j = 0; j < g.n; j++) if (m.ccs[g.ccs[j]].pr === "Saskatchewan" && fcv(2021, 1, 6, j) >= 50 && fcv(2021, 1, 6, j) < 255 && (i < 0 || g.ha[j] > g.ha[i])) i = j;
  const p = fcv(2021, 1, 0, i), lo = fcv(2021, 1, 1, i), hi = fcv(2021, 1, 2, i), name = m.ccs[g.ccs[i]].name;
  document.querySelector(".pl-where").innerHTML = `${name}, Saskatchewan, on ${STEP_LABEL[1]} 2021: forecast <b>${p}%</b> of normal grass, likely range ${lo}\u2013${hi}%. The season ended at <b>${fcv(2021, 4, 0, i)}%</b>.`;
  mountPlanner(el, { p, lo, step: 1, year: 2021, prov: "Saskatchewan" });
  el.insertAdjacentHTML("afterend", `<p class="note">${PLAN_NOTE}</p>`);
}

// grass clipped at research stations against the 1 July forecast for the same cell
function clipped(rows) {
  const svg = d3.select("#fig-clip"); if (svg.empty() || !rows) return;
  const W = PH ? 400 : 560, H = 450, M = { l: 46, r: 14, t: 70, b: 46 };
  svg.attr("viewBox", `0 0 ${W} ${H}`);
  const st = [...new Set(rows.map((r) => r.st))], col = d3.scaleOrdinal().domain(st).range([GRASS, STRAW, "#7fb4e6", DRY]);
  const x = d3.scaleLinear().domain(d3.extent(rows, (r) => r.fc)).nice().range([M.l + 8, W - M.r]);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.clip)]).nice().range([H - M.b, M.t]);
  svg.append("g").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).ticks(6).tickSize(0).tickPadding(8).tickFormat((d) => d + "%")).call(axisStyle);
  svg.append("g").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat((d) => d + "%")).call(axisStyle);
  svg.append("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", y(100)).attr("y2", y(100)).attr("stroke", "rgba(255,255,255,.3)").attr("stroke-dasharray", "3 3");
  svg.append("line").attr("x1", x(100)).attr("x2", x(100)).attr("y1", M.t).attr("y2", H - M.b).attr("stroke", "rgba(255,255,255,.3)").attr("stroke-dasharray", "3 3");
  svg.append("text").attr("x", W - M.r).attr("y", H - 8).attr("text-anchor", "end").attr("fill", MUTED).style("font", "500 11.5px Inter").text("Forecast issued 1 July, % of normal");
  svg.append("text").attr("x", 4).attr("y", M.t - 14).attr("fill", MUTED).style("font", "500 11.5px Inter").text("Weighed grass, % of the station's mean");
  svg.append("g").selectAll("circle").data(rows).join("circle").attr("cx", (r) => x(r.fc)).attr("cy", (r) => y(r.clip)).attr("r", 5.5).attr("fill", (r) => col(r.st)).attr("fill-opacity", .85)
    .append("title").text((r) => `${r.st}, ${r.year}: forecast ${r.fc}%, weighed ${r.clip}%`);
  const lg = svg.append("g").attr("transform", `translate(${PH ? 6 : 10},12)`);
  st.forEach((s, i) => { const g = lg.append("g").attr("transform", `translate(${(i % 2) * (PH ? 200 : 250)},${(i >> 1) * 20})`); g.append("circle").attr("r", 5).attr("fill", col(s)); g.append("text").attr("x", 11).attr("y", 4).attr("fill", MUTED).style("font", PH ? "500 10.5px Inter" : "500 12px Inter").text(s); });
}

// Alberta's station rain index: what it paid, split by how the pasture around the station grew
function gap(rows) {
  const svg = d3.select("#fig-gap"); if (svg.empty() || !rows) return;
  const W = PH ? 400 : 960, H = PH ? 300 : 330, M = PH ? { l: 34, r: 6, t: 58, b: 26 } : { l: 52, r: 16, t: 40, b: 30 };
  svg.attr("viewBox", `0 0 ${W} ${H}`);
  const x = d3.scaleBand().domain(rows.map((r) => r.year)).range([M.l, W - M.r]).padding(.3), y = d3.scaleLinear().domain([0, 80]).range([H - M.b, M.t]);
  axisStyle(svg.append("g").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(4).tickFormat((d) => d + "%").tickSize(-(W - M.l - M.r))));
  axisStyle(svg.append("g").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(8).tickValues(rows.map((r) => r.year).filter((t) => !PH || t % 3 === 0))));
  const g = svg.append("g").selectAll("g").data(rows).join("g");
  g.append("rect").attr("x", (r) => x(r.year)).attr("width", x.bandwidth()).attr("y", (r) => y(r.dry)).attr("height", (r) => y(0) - y(r.dry)).attr("fill", DRY);
  g.append("rect").attr("x", (r) => x(r.year)).attr("width", x.bandwidth()).attr("y", (r) => y(r.dry + r.ok)).attr("height", (r) => y(0) - y(r.ok)).attr("fill", GRASS);
  const lg = svg.append("g").attr("transform", `translate(${M.l + 4},18)`);
  [["Paid where the pasture ended below normal", DRY, 0, 0], ["Paid where it grew normally or better", GRASS, PH ? 0 : 290, PH ? 19 : 0]].forEach(([t, c, dx, dy]) => { lg.append("rect").attr("x", dx).attr("width", 12).attr("height", 12).attr("y", dy - 9).attr("fill", c).attr("rx", 2); lg.append("text").attr("x", dx + 18).attr("y", dy + 1).attr("fill", MUTED).style("font", "500 12px Inter").text(t); });
}

function claims(rows) {
  const svg = d3.select("#fig-ins"); if (svg.empty() || !rows) return;
  const W = PH ? 400 : 960, H = 330, M = { l: PH ? 38 : 50, r: PH ? 4 : 20, t: 46, b: 34 };
  svg.attr("viewBox", `0 0 ${W} ${H}`);
  const x = d3.scaleBand().domain(rows.map((r) => r.year)).range([M.l, W - M.r]).padding(0.34);
  const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => Math.max(r.fc, r.paid)) * 1.12]).range([H - M.b, M.t]);
  svg.append("g").attr("transform", `translate(0,${H - M.b})`).call(d3.axisBottom(x).tickSize(0).tickPadding(8)).call(axisStyle);
  svg.append("g").attr("transform", `translate(${M.l},0)`).call(d3.axisLeft(y).ticks(5).tickFormat((d) => d + "%")).call(axisStyle);
  const g = svg.append("g").selectAll("g").data(rows).join("g").attr("transform", (r) => `translate(${x(r.year)},0)`), w = x.bandwidth() / 2;
  g.append("rect").attr("x", 0).attr("width", w - 1).attr("y", (r) => y(r.fc)).attr("height", (r) => y(0) - y(r.fc)).attr("fill", GRASS).attr("rx", 2);
  g.append("rect").attr("x", w + 1).attr("width", w - 1).attr("y", (r) => y(r.paid)).attr("height", (r) => y(0) - y(r.paid)).attr("fill", DRY).attr("rx", 2);
  [["fc", 0, GRASS], ["paid", w + 1, DRY]].forEach(([k, dx, c]) => g.append("text").attr("x", dx + (w - 1) / 2).attr("y", (r) => y(r[k]) - 5).attr("text-anchor", "middle")
    .attr("fill", c).style("font", PH ? "600 8.5px 'JetBrains Mono', monospace" : "600 10.5px 'JetBrains Mono', monospace").text((r) => Math.round(r[k])));
  const lg = svg.append("g").attr("transform", `translate(${M.l + 6},14)`);
  [["Outlook on 1 July", GRASS, 0], ["Paid by AFSC", DRY, 160]].forEach(([t, c, dx]) => { lg.append("rect").attr("x", dx).attr("width", 12).attr("height", 12).attr("y", -9).attr("fill", c).attr("rx", 2); lg.append("text").attr("x", dx + 18).attr("y", 1).attr("fill", MUTED).style("font", "500 12px Inter").text(t); });
}
