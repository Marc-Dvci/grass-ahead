import { STEPS, STEP_LABEL, FINAL, colour, css, fcv, fmtHa, loadNdvi, setStep } from "./app.js";
import { mountPlanner, PLAN_NOTE } from "./planner.js";

const COMP_DOY = [113, 129, 145, 161, 177, 193, 209, 225, 241];
const COMP_LABEL = ["23 Apr", "9 May", "25 May", "10 Jun", "26 Jun", "12 Jul", "28 Jul", "13 Aug", "29 Aug"];
const ISSUE_DOY = [166, 182, 196, 213, 244];
const PUBLISHED = [[0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 3, 4], [0, 1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6, 7, 8]];

const el = () => document.getElementById("drawer");
export function closeDrawer() { el().classList.remove("open"); el().setAttribute("aria-hidden", "true"); }

export async function openCell(state, i) {
  const g = state.grid, m = state.meta, y = state.year, k = state.step;
  const c = m.ccs[g.ccs[i]] || { name: "", pr: "" };
  const L = m.ltd[y];
  const onList = L && L.ccs.includes(g.ccs[i]);
  const p = fcv(y, k, 0, i), lo = fcv(y, k, 1, i), hi = fcv(y, k, 2, i), rain = fcv(y, k, 3, i);
  const dry = fcv(y, k, 4, i), wet = fcv(y, k, 5, i), out = fcv(y, FINAL, 0, i), poor = fcv(y, k, 6, i);
  const body = document.getElementById("drawer-body");
  body.innerHTML = `
    <p class="kicker">${c.pr} · ${g.lat[i].toFixed(2)}° N ${Math.abs(g.lon[i]).toFixed(2)}° W · ${fmtHa(g.ha[i])} of pasture</p>
    <h2>${c.name}</h2>
    <div class="big">
      <div><b style="color:${css(colour(p))}">${p >= 255 ? "–" : p + "%"}</b><span>${k === FINAL ? `of normal forage, season ${y}` : `of normal forage, forecast on ${STEP_LABEL[k]} ${y}`}</span></div>
      ${k < FINAL ? `<div><b class="range">${lo}–${hi}%</b><span>likely range (8 seasons in 10)</span></div>` : ""}
      ${k < FINAL && poor < 255 ? `<div><b class="range" style="color:${poor >= 50 ? "#e0542e" : poor >= 30 ? "#d9762a" : "#aeb5bd"}">${poor}%</b><span>chance of a poor season (under 85% of normal)</span></div>` : ""}
    </div>
    ${k < FINAL ? `<p class="scen">Rest of the season dry: <b>${dry}%</b> · usual: <b>${p}%</b> · wet: <b>${wet}%</b>. Rain since 1 April: <b>${rain >= 255 ? "–" : rain + "%"}</b> of normal.</p>` : ""}
    <h3>${k === FINAL ? "Carrying capacity" : "Plan a herd on this grass"}</h3>
    ${k === FINAL ? `<p class="cap">This season's grass carried about <b>${out}</b> cow-days for every 100 of a normal season.</p>` : `<div id="planner" class="planner"></div><p class="note">${PLAN_NOTE}${document.body.dataset.region === "us" ? " It is a Canadian price; enter your own." : ""}</p>`}
    <h3>Forecast through the season</h3>
    <svg id="fan" class="chart" viewBox="0 0 360 190" role="img" aria-label="Forecasts issued from 15 June to 1 August and the season outcome"></svg>
    <p class="note">Each forecast uses only what was published that day. The last point is what the pasture grew: <b>${out >= 255 ? "–" : out + "%"}</b> of normal.</p>
    <h3>Pasture greenness, ${y}</h3>
    <svg id="curve" class="chart" viewBox="0 0 360 170" role="img" aria-label="Pasture NDVI this season against earlier seasons"></svg>
    <p class="note">MODIS 250 m, mean of this cell's stable pasture pixels. The band shows the earlier seasons (middle 80%).</p>
    <p class="ltd ${onList ? "on" : ""}">${m.hay ? (m.hay[y] && m.hay[y][g.ccs[i]] ? `Hay yield measured in ${c.name} in ${y}: <b>${m.hay[y][g.ccs[i]]}%</b> of its previous ten seasons (USDA survey).` : `USDA published no hay yield for ${c.name} in ${y}.`) : onList ? `On the ${y} Livestock Tax Deferral list (first announced ${L.first_label}).` : L && L.n ? `Not on the ${y} Livestock Tax Deferral list.` : `No Prairie municipality was on the ${y} Livestock Tax Deferral list.`}</p>`;
  el().classList.add("open");
  el().setAttribute("aria-hidden", "false");
  drawFan(state, i);
  if (k < FINAL && p < 255) mountPlanner(document.getElementById("planner"), { p, lo, step: k, year: y, prov: c.pr, us: document.body.dataset.region === "us" });
  const years = state.meta.years.filter((v) => v <= y);
  await Promise.all(years.map((v) => loadNdvi(v).catch(() => null)));
  drawCurve(state, i);
}

function drawFan(state, i) {
  const svg = d3.select("#fan"), y = state.year, W = 360, H = 190, M = { l: 34, r: 12, t: 12, b: 26 };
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
  if (o) svg.append("line").attr("class", "outcome").attr("x1", M.l).attr("x2", W - M.r).attr("y1", ys(o.p)).attr("y2", ys(o.p));
  svg.append("g").selectAll("circle").data(pts).join("circle").attr("cx", (d) => xs(d.k)).attr("cy", (d) => ys(d.p))
    .attr("r", (d) => d.k === state.step ? 6 : 4).attr("fill", (d) => css(colour(d.p))).attr("class", (d) => d.k === FINAL ? "out" : "")
    .style("cursor", "pointer").on("click", (e, d) => setStep(d.k));
  svg.append("g").attr("class", "ax").selectAll("text").data(d3.range(STEPS.length)).join("text")
    .attr("x", (k) => xs(k)).attr("y", H - 8).attr("text-anchor", "middle").text((k) => ["15 Jun", "1 Jul", "15 Jul", "1 Aug", "End"][k]);
}

function drawCurve(state, i) {
  const svg = d3.select("#curve"), y = state.year, n = state.grid.n, W = 360, H = 170, M = { l: 34, r: 12, t: 10, b: 24 };
  svg.selectAll("*").remove();
  const val = (a, j) => { const v = a[j * n + i]; return v >= 255 ? null : v / 250; };
  const cur = state.ndvi[y] ? COMP_DOY.map((d, j) => ({ d, v: val(state.ndvi[y], j) })) : [];
  const past = state.meta.years.filter((v) => v < y && state.ndvi[v]);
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
