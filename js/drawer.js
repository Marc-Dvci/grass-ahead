import { STEPS, STEP_LABEL, FINAL, fcv, fmtHa, pc, loadNdvi, setStep } from "./app.js";
import { mountPlanner, PLAN_NOTE } from "./planner.js";

const COMP_DOY = [113, 129, 145, 161, 177, 193, 209, 225, 241];
const COMP_LABEL = ["23 Apr", "9 May", "25 May", "10 Jun", "26 Jun", "12 Jul", "28 Jul", "13 Aug", "29 Aug"];
const FIRST = 2000;                                                                             // first season of the satellite record
const ISSUE_DOY = [166, 182, 196, 213, 244];
const PUBLISHED = [[0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6, 7, 8]];

const el = () => document.getElementById("drawer");
export function closeDrawer() { el().classList.remove("open"); el().inert = true; }

export async function openCell(state, i) {
  const g = state.grid, m = state.meta, y = state.year, k = state.step;
  const c = m.ccs[g.ccs[i]] || { name: "", pr: "" };
  const L = m.ltd[y];
  const onList = L && L.ccs.includes(g.ccs[i]);
  const p = fcv(y, k, 0, i), lo = fcv(y, k, 1, i), hi = fcv(y, k, 2, i), rain = fcv(y, k, 3, i);
  const dry = fcv(y, k, 4, i), wet = fcv(y, k, 5, i), out = fcv(y, FINAL, 0, i), poor = fcv(y, k, 6, i);
  const q = k === FINAL ? 1 : k, pp = fcv(y, q, 0, i), plo = fcv(y, q, 1, i), phi = fcv(y, q, 2, i);      // once the season is over, the plan is the one of 1 July
  const body = document.getElementById("drawer-body");
  const hay = m.hay && m.hay[y] && m.hay[y][g.ccs[i]], place = c.name;
  body.innerHTML = `
    <h2>${c.name}</h2>
    <p class="sub">${c.pr}, ${fmtHa(g.ha[i])} of pasture in this 10 km cell</p>
    <p class="mean"><b>${pc(p)}</b><span>of normal grass, ${k === FINAL ? `grown in ${y}` : `forecast on ${STEP_LABEL[k]} ${y}`}</span></p>
    ${k < FINAL ? `<dl class="facts">
      <div><dt>Likely range, 8 seasons in 10</dt><dd>${lo} to ${pc(hi)}</dd></div>
      ${poor < 255 ? `<div><dt>Chance of a poor season</dt><dd>${poor}%</dd></div>` : ""}
      <div><dt>If the rest of the season is dry</dt><dd>${pc(dry)}</dd></div>
      <div><dt>If it is wet</dt><dd>${pc(wet)}</dd></div>
      <div><dt>Rain since 1 April, against normal</dt><dd>${pc(rain)}</dd></div></dl>` : ""}
    ${k === FINAL ? `<p>By the satellite record, grazing for about ${out} cow-days for every 100 of a normal season.</p><h3>Plan a herd on the 1 July forecast</h3><p>That day the forecast was ${pc(pp)} of normal, likely ${plo} to ${pc(phi)}.</p>` : "<h3>Plan a herd on this grass</h3>"}
    <div id="planner"></div><details><summary>Rates used</summary><p>${PLAN_NOTE}${document.body.dataset.region === "us" ? " It is a Canadian price; enter your own." : ""}</p></details>
    <h3>Forecast through the season</h3>
    <svg id="fan" class="chart" viewBox="0 0 388 200" role="img" aria-label="Forecasts issued from 15 June to 1 August and the season outcome"></svg>
    <p>The band is the likely range. The square is what the pasture grew by the satellite record, ${pc(out)} of normal. Dry and wet: the fifth of past seasons with the least and the most rain still to come here.</p>
    <h3>Pasture greenness in ${y}</h3>
    <svg id="curve" class="chart" viewBox="0 0 388 190" role="img" aria-label="Pasture NDVI this season against earlier seasons"></svg>
    <p>MODIS vegetation index of this cell's pasture. The band holds the middle 80% of the seasons before, from ${FIRST}.</p>
    <p class="ltd">${m.hay ? (hay ? `Hay yield measured in ${place} in ${y}: ${hay}% of its previous ten seasons (USDA survey).` : `USDA published no hay yield for ${place} in ${y}.`) : onList ? `On the ${y} Livestock Tax Deferral list, first announced on ${L.first_label}.` : L && L.n ? `Not on the ${y} Livestock Tax Deferral list.` : `No Prairie municipality was on the ${y} Livestock Tax Deferral list.`}</p>`;
  el().classList.add("open");
  el().inert = false;
  drawFan(state, i);
  if (pp < 255) mountPlanner(document.getElementById("planner"), { p: pp, lo: plo, step: q, year: y, prov: c.pr, us: document.body.dataset.region === "us" });
  const years = d3.range(FIRST, y + 1);
  await Promise.all(years.map((v) => loadNdvi(v).catch(() => null)));
  drawCurve(state, i);
}

function drawFan(state, i) {
  const svg = d3.select("#fan"), y = state.year, W = 388, H = 200, M = { l: 44, r: 14, t: 12, b: 28 };
  svg.selectAll("*").remove();
  const xs = d3.scalePoint().domain(d3.range(STEPS.length)).range([M.l + 6, W - M.r - 6]);
  const pts = d3.range(STEPS.length).map((k) => ({ k, p: fcv(y, k, 0, i), lo: fcv(y, k, 1, i), hi: fcv(y, k, 2, i) })).filter((d) => d.p < 255);
  const vmax = Math.max(140, d3.max(pts, (d) => d.hi) || 140), vmin = Math.min(40, d3.min(pts, (d) => d.lo) || 40);
  const ys = d3.scaleLinear().domain([Math.max(0, vmin - 5), vmax + 5]).range([H - M.b, M.t]);
  svg.append("g").attr("class", "grid").selectAll("line").data(ys.ticks(5)).join("line")
    .attr("x1", M.l).attr("x2", W - M.r).attr("y1", ys).attr("y2", ys);
  svg.append("g").attr("class", "ax").selectAll("text").data(ys.ticks(5)).join("text")
    .attr("x", M.l - 6).attr("y", (d) => ys(d) + 4).attr("text-anchor", "end").text((d) => d + "%");
  svg.append("line").attr("class", "ref").attr("x1", M.l).attr("x2", W - M.r).attr("y1", ys(100)).attr("y2", ys(100));
  const f = pts.filter((d) => d.k < FINAL);
  svg.append("path").attr("class", "band").attr("d", d3.area().x((d) => xs(d.k)).y0((d) => ys(d.lo)).y1((d) => ys(d.hi)).curve(d3.curveMonotoneX)(f));
  svg.append("path").attr("class", "med").attr("d", d3.line().x((d) => xs(d.k)).y((d) => ys(d.p)).curve(d3.curveMonotoneX)(f));
  const o = pts.find((d) => d.k === FINAL);
  svg.append("g").selectAll("circle").data(f).join("circle").attr("cx", (d) => xs(d.k)).attr("cy", (d) => ys(d.p)).attr("r", (d) => d.k === state.step ? 7 : 4.5).attr("class", "dot").on("click", (e, d) => setStep(d.k));
  if (o) svg.append("rect").attr("x", xs(FINAL) - 6).attr("y", ys(o.p) - 6).attr("width", 12).attr("height", 12).attr("class", "out").on("click", () => setStep(FINAL));
  svg.append("g").attr("class", "ax").selectAll("text").data(d3.range(STEPS.length)).join("text")
    .attr("x", (k) => xs(k)).attr("y", H - 8).attr("text-anchor", "middle").text((k) => ["15 Jun", "1 Jul", "15 Jul", "1 Aug", "End"][k]);
}

function drawCurve(state, i) {
  const svg = d3.select("#curve"), y = state.year, n = state.grid.n, W = 388, H = 190, M = { l: 34, r: 14, t: 10, b: 26 };
  svg.selectAll("*").remove();
  const val = (a, j) => { const v = a[j * n + i]; return v >= 255 ? null : v / 250; };
  const cur = state.ndvi[y] ? COMP_DOY.map((d, j) => ({ d, v: val(state.ndvi[y], j) })) : [];
  const past = d3.range(FIRST, y).filter((v) => state.ndvi[v]);
  const band = COMP_DOY.map((d, j) => {
    const vs = past.map((v) => val(state.ndvi[v], j)).filter((v) => v !== null).sort(d3.ascending);
    return { d, lo: d3.quantile(vs, 0.1), hi: d3.quantile(vs, 0.9), m: d3.median(vs) };
  }).filter((b) => b.m != null);
  const all = cur.map((c) => c.v).concat(band.map((b) => b.lo), band.map((b) => b.hi)).filter((v) => v != null);
  const xs = d3.scaleLinear().domain([110, 250]).range([M.l, W - M.r]);
  const ys = d3.scaleLinear().domain([Math.max(0, d3.min(all) - 0.05), d3.max(all) + 0.05]).nice().range([H - M.b, M.t]);
  svg.append("g").attr("class", "grid").selectAll("line").data(ys.ticks(4)).join("line").attr("x1", M.l).attr("x2", W - M.r).attr("y1", ys).attr("y2", ys);
  svg.append("g").attr("class", "ax").selectAll("text").data(ys.ticks(4)).join("text").attr("x", M.l - 6).attr("y", (d) => ys(d) + 4).attr("text-anchor", "end").text((d) => d.toFixed(1));
  if (band.length) {
    svg.append("path").attr("class", "nband").attr("d", d3.area().x((b) => xs(b.d + 8)).y0((b) => ys(b.lo)).y1((b) => ys(b.hi)).curve(d3.curveMonotoneX)(band));
    svg.append("path").attr("class", "nmed").attr("d", d3.line().x((b) => xs(b.d + 8)).y((b) => ys(b.m)).curve(d3.curveMonotoneX)(band));
  }
  const pub = new Set(PUBLISHED[state.step]);
  const seen = cur.filter((c, j) => c.v != null && pub.has(j)), later = cur.filter((c, j) => c.v != null && (pub.has(j) ? j === Math.max(...pub) : true));
  svg.append("path").attr("class", "later").attr("d", d3.line().x((c) => xs(c.d + 8)).y((c) => ys(c.v)).curve(d3.curveMonotoneX)(later));
  svg.append("path").attr("class", "seen").attr("d", d3.line().x((c) => xs(c.d + 8)).y((c) => ys(c.v)).curve(d3.curveMonotoneX)(seen));
  if (state.step < FINAL) {
    const xd = xs(ISSUE_DOY[state.step]);
    svg.append("line").attr("class", "issue").attr("x1", xd).attr("x2", xd).attr("y1", M.t).attr("y2", H - M.b);
    svg.append("text").attr("class", "ax issue-t").attr("x", xd + 4).attr("y", M.t + 10).text("forecast day");
  }
  svg.append("g").attr("class", "ax").selectAll("text").data([121, 152, 182, 213, 244]).join("text").attr("x", xs).attr("y", H - 7).attr("text-anchor", "middle")
    .text((d) => ({ 121: "1 May", 152: "1 Jun", 182: "1 Jul", 213: "1 Aug", 244: "1 Sep" })[d]);
}
