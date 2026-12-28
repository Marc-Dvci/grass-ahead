import { openCell, closeDrawer } from "./drawer.js";
import { mountSections } from "./sections.js";
import { startTour, endTour } from "./tour.js";
import { webgl, flatMap } from "./flatmap.js";

const { Deck, PolygonLayer, GeoJsonLayer, TextLayer } = deck;

export const STEPS = ["0615", "0701", "0715", "0801", "final"];
export const STEP_LABEL = ["15 June", "1 July", "15 July", "1 August", "Season end"];
export const FINAL = STEPS.length - 1;
const STEP_DOY = [166, 182, 196, 213, 244];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// % of normal forage -> colour: brown (dry), near white (normal), green (lush); dark at both ends, so it reads without red against green
const STOPS = [[25, [74, 26, 10]], [45, [134, 54, 18]], [65, [190, 99, 36]], [84, [230, 174, 98]],
  [100, [247, 247, 242]], [116, [128, 186, 148]], [140, [22, 94, 70]]];
// chance of a poor season (%) -> colour: one hue, light to dark
const PSTOPS = [[0, [247, 243, 235]], [15, [243, 219, 180]], [30, [230, 176, 106]], [50, [201, 110, 45]], [70, [146, 58, 22]], [90, [74, 26, 10]]];
const NONE = [196, 204, 204, 90];
const ramp = (S) => (p) => {
  if (p >= 255) return NONE;
  if (p <= S[0][0]) return [...S[0][1], 255];
  for (let i = 1; i < S.length; i++) {
    if (p <= S[i][0]) {
      const [a, ca] = S[i - 1], [b, cb] = S[i], t = (p - a) / (b - a);
      return [0, 1, 2].map((k) => Math.round(ca[k] + t * (cb[k] - ca[k]))).concat(255);
    }
  }
  return [...S[S.length - 1][1], 255];
};
export const colour = ramp(STOPS), pcolour = ramp(PSTOPS);
export const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const gradient = (S) => `linear-gradient(90deg, ${S.map(([v, c]) => `${css(c)} ${(100 * (v - S[0][0]) / (S[S.length - 1][0] - S[0][0])).toFixed(1)}%`).join(", ")})`;

const TOWNS = new Set(["Edmonton", "Calgary", "Regina", "Saskatoon", "Winnipeg", "Brandon", "Grand Prairie", "Peace River", "Medicine Hat",
  "Lethbridge", "Swift Current", "Prince Albert", "Red Deer", "Yorkton", "Dauphin", "North Battleford"]);
const BIG = new Set(["Edmonton", "Calgary", "Regina", "Saskatoon", "Winnipeg", "Medicine Hat", "Grand Prairie"]);
const params = new URLSearchParams(location.search), int = (k) => /^\d+$/.test(params.get(k) || "") ? +params.get(k) : null;      // a damaged link falls back to the defaults
export const state = {
  year: +(params.get("y") || 2021), step: int("s") ?? 1, playing: false,
  meta: null, grid: null, fc: {}, ndvi: {}, hover: -1, selected: -1, showLtd: true,
  mode: params.get("m") === "poor" ? "poor" : "pct",
};

async function bin(url) { const r = await fetch(url); if (!r.ok) throw new Error(url); return new Uint8Array(await r.arrayBuffer()); }
async function json(url) { const r = await fetch(url); if (!r.ok) throw new Error(url); return r.json(); }

export async function loadYear(y) {
  if (!state.fc[y]) state.fc[y] = await bin(`data/${state.dir}fc_${y}.bin`);
  return state.fc[y];
}
export async function loadNdvi(y) {
  if (!state.ndvi[y]) state.ndvi[y] = await bin(`data/${state.dir}ndvi_${y}.bin`);
  return state.ndvi[y];
}
// fc layout: [step][stat][cell]; stats: 0 median, 1 p10, 2 p90, 3 rain to date (% of normal), 4 dry, 5 wet,
// 6 chance of a poor season (forage under 85% of normal), in %
export function fcv(y, step, stat, i) {
  const n = state.grid.n, a = state.fc[y];
  return a ? a[(step * 7 + stat) * n + i] : 255;
}

let deckgl, flat;                                                                                 // the WebGL map, or the plain one of flatmap.js
const sets = {};
const BOX = { ca: [[-120.5, 48.75], [-95.9, 56.9]], us: [[-114.6, 39.95], [-95.6, 49.15]] };      // the pasture, with a margin
let view;
function home(r) {
  const el = document.getElementById("map"), w = el.clientWidth, h = el.clientHeight, m = innerWidth <= 900;
  const v = new deck.WebMercatorViewport({ width: w, height: h }).fitBounds(BOX[r], { padding: m ? { top: 4, bottom: 4, left: 14, right: 26 } : { top: 18, bottom: 8, left: 8, right: 58 } });
  return { longitude: v.longitude, latitude: v.latitude, zoom: v.zoom };
}
// cells that straddle the 49th parallel are cut on it: Canada keeps the north side (+1), the United States the south side (-1)
const cut = (p, side) => {
  const d = p.map((q) => side * (q[1] - 49)); if (d.every((v) => v >= 0)) return p;
  const out = p.flatMap((q, i) => { const j = (i + 1) % p.length, t = d[i] / (d[i] - d[j]); return [...(d[i] >= 0 ? [q] : []), ...(d[i] * d[j] < 0 ? [[q[0] + t * (p[j][0] - q[0]), 49]] : [])]; });
  return out.length > 2 ? out : p;
};
const shape = (grid, side) => { grid.n = grid.ha.length; grid.polys = grid.corners.map((c) => cut([[c[0], c[1]], [c[2], c[3]], [c[4], c[5]], [c[6], c[7]]], side)); return grid; };

// the Canadian Prairies and the US Northern Plains share the code; each has its own cells, seasons and outlines
let wantRegion = "ca";                                                                            // the region asked for last; an older request that arrives late is kept for later, never shown
const pressRegion = (r) => document.querySelectorAll(".regions button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.r === r));
export async function setRegion(r, fly = true) {
  wantRegion = r; pressRegion(r);
  if (state.region === r) return true;
  if (!sets[r]) {
    let got;
    try { got = await Promise.all([json("data/us/meta.json"), json("data/us/grid.json"), json("data/us/states.geojson")]); } catch (e) {
      if (wantRegion === r) { wantRegion = state.region; pressRegion(state.region); say("Could not load the US Northern Plains. Choose it again."); }
      return false;
    }
    const [meta, grid, states] = got;
    sets[r] = sets[r] || { meta, grid: shape(grid, -1), fc: {}, ndvi: {}, dir: "us/", base: { ...sets.ca.base, provinces: states } };
  }
  if (wantRegion !== r || state.region === r) return state.region === r;
  pause(); closeDrawer(); state.selected = -1; state.hover = -1;
  Object.assign(state, sets[r], { region: r });
  document.body.dataset.region = r;
  listPlaces();
  const u = new URL(location.href); u.searchParams.delete("c"); r === "us" ? u.searchParams.set("r", "us") : u.searchParams.delete("r"); history.replaceState(null, "", u);
  buildSeasons();
  if (!state.meta.years.includes(state.year)) state.year = 2021;
  await setYear(state.year);
  if (fly && state.region === r) { const h = home(r); flyTo(h.longitude, h.latitude, h.zoom); }
  return true;
}

async function main() {
  const [meta, grid, provinces, lakes, rivers, places, ccs, means] = await Promise.all([
    json("data/meta.json"), json("data/grid.json"), json("data/provinces.geojson"), json("data/lakes.geojson"),
    json("data/rivers.geojson"), json("data/places.geojson"), json("data/ccs.geojson"), json("data/seasons.json"),
    document.fonts.load("600 14px 'Libre Franklin'").catch(() => 0),
  ]);
  state.meta = meta; state.means = means;
  state.grid = shape(grid, 1); state.region = "ca"; state.dir = "";
  state.base = { provinces, lakes, rivers, places, ccs };
  if (!meta.years.includes(state.year)) state.year = 2021;
  sets.ca = { meta, grid, fc: state.fc, ndvi: state.ndvi, dir: "", base: state.base };
  document.getElementById("seasons").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { pause(); setYear(+b.dataset.y); } });
  document.querySelectorAll(".regions button").forEach((b) => b.addEventListener("click", () => setRegion(b.dataset.r)));
  buildSeasons();
  buildSteps();
  listPlaces();
  view = home("ca");
  const hover = (i, x, y) => { if (i !== state.hover) { state.hover = i; render(); } tip(i, x, y); };
  if (!webgl()) { flat = flatMap({ parent: document.getElementById("map"), scene, onView: (v) => { view = { ...view, ...v }; }, onHover: hover, onClick: select }); flat.look(view); } else deckgl = new Deck({
    parent: document.getElementById("map"), touchAction: "pan-y",
    initialViewState: { ...view, minZoom: 3, maxZoom: 10 },
    controller: { scrollZoom: false, dragRotate: false, touchRotate: false, keyboard: false },     // the wheel scrolls the page
    eventRecognizerOptions: { click: { time: 3000 } },                                           // the default drops a click held over 250 ms, and every click on a computer without a graphics card
    onViewStateChange: ({ viewState }) => { view = viewState; },
    getCursor: ({ isHovering, isDragging }) => isDragging ? "grabbing" : isHovering ? "pointer" : "grab",
    onHover: ({ layer, index, x, y }) => hover(layer && layer.id.startsWith("cells") ? index : -1, x, y),
    onClick: ({ layer, index }) => { if (layer && layer.id.startsWith("cells") && index >= 0) select(index); },
    layers: [],
  });
  const zoomBy = (d) => flyTo(view.longitude, view.latitude, Math.max(3, Math.min(10, view.zoom + d)), 250);
  document.getElementById("zoom-in").addEventListener("click", () => zoomBy(.8));
  document.getElementById("zoom-out").addEventListener("click", () => zoomBy(-.8));
  document.getElementById("zoom-home").addEventListener("click", () => { const h = home(state.region); flyTo(h.longitude, h.latitude, h.zoom); });
  document.getElementById("map").addEventListener("wheel", (e) => {                               // pinch on a trackpad, or Ctrl and the wheel
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault(); flyTo(view.longitude, view.latitude, Math.max(3, Math.min(10, view.zoom - e.deltaY * .012)), 0);
  }, { passive: false });
  document.getElementById("find").addEventListener("submit", (e) => { e.preventDefault(); find(); });
  document.getElementById("find-in").addEventListener("change", (e) => { if (state.meta.ccs.some((c) => label(c) === e.target.value)) find(); });      // a name picked from the list; anything else waits for Enter
  document.getElementById("find-in").addEventListener("input", () => document.getElementById("find").classList.remove("miss"));
  document.getElementById("play").addEventListener("click", () => state.playing ? pause() : play());
  document.getElementById("ltd-toggle").addEventListener("change", (e) => { state.showLtd = e.target.checked; render(); });
  document.querySelectorAll(".modes button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.m)));
  setMode(state.mode, false);
  if (!await setYear(state.year)) throw new Error("season " + state.year);
  document.getElementById("loading").classList.add("done");
  await mountSections(state, { setYear, setStep, flyTo, loadYear, setRegion, play, pause, endTour });
  if (params.has("tour")) return startTour();
  if (params.get("r") === "us") await setRegion("us");
  const c = int("c");
  if (c !== null && c < state.grid.n) select(c);
  else if (!params.has("s") && !matchMedia("(prefers-reduced-motion: reduce)").matches) { setStep(0); state.timer = setTimeout(play, 1100); }
}

// one bar a season: what the pasture grew, above or below normal
function buildSeasons() {
  const el = document.getElementById("seasons"), M = state.means[state.region], top = 40, k = .95;
  el.innerHTML = state.meta.years.map((y) => {
    const v = M[y][FINAL], h = Math.max(2, Math.min(33, Math.abs(v - 100) * k)), c = css(colour(v < 100 ? Math.min(v, 90) : Math.max(v, 112)));
    return `<button data-y="${y}" aria-pressed="${y === state.year}" aria-label="${y}, grew ${Math.round(v)}% of normal" title="${y}: grew ${Math.round(v)}% of normal"><i style="top:${v >= 100 ? top - h : top}px;height:${h}px;background:${c}"></i><span>${y}</span></button>`;
  }).join("");
  const on = el.querySelector('[aria-pressed="true"]'); if (on && el.scrollWidth > el.clientWidth) el.scrollLeft = on.offsetLeft - el.clientWidth / 2;
}

const DAY0 = 166, DAY1 = 258;                                   // the time line runs from 15 June to 15 September
const along = (doy) => 100 * Math.max(0, Math.min(1, (doy - DAY0) / (DAY1 - DAY0)));
function buildSteps() {
  const el = document.getElementById("steps");
  el.innerHTML = `<div class="done"></div>` + STEP_LABEL.map((s, k) => `<button data-k="${k}" class="${k === FINAL ? "final" : ""}" style="left:${along(STEP_DOY[k])}%"><i></i>${s}</button>`).join("") + `<div class="ltd-mark" id="ltd-mark" hidden></div>`;
  el.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { pause(); setStep(+b.dataset.k); } });
}

const label = (c) => `${c.name}, ${c.pr}`;
function listPlaces() { document.getElementById("munis").innerHTML = state.meta.ccs.map((c) => `<option value="${label(c)}">`).join(""); document.getElementById("find-in").placeholder = state.region === "us" ? "Custer County" : "Swift Current No. 137"; }
// opens the cell with the most pasture in the municipality
function find() {
  const box = document.getElementById("find-in"), q = box.value.trim().toLowerCase(), C = state.meta.ccs, g = state.grid; if (!q) return;
  let j = C.findIndex((c) => label(c).toLowerCase() === q); if (j < 0) j = C.findIndex((c) => c.name.toLowerCase().startsWith(q)); if (j < 0) j = C.findIndex((c) => c.name.toLowerCase().includes(q));
  let best = -1; for (let i = 0; i < g.n; i++) if (g.ccs[i] === j && (best < 0 || g.ha[i] > g.ha[best])) best = i;
  document.getElementById("find").classList.toggle("miss", best < 0); if (best < 0) return;
  pause(); box.value = label(C[j]); box.blur(); flyTo(g.lon[best] + (innerWidth > 900 ? .9 : 0), g.lat[best], 6.8); select(best); document.getElementById("drawer").focus({ preventScroll: true });
}

const pressYear = (y) => document.querySelectorAll("#seasons button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.y === y));
let want;                                                                                        // the season asked for last; an older request that arrives late is dropped
export async function setYear(y) {
  want = y; pressYear(y);
  try { await loadYear(y); } catch (e) {
    if (want === y) { pressYear(state.year); say(`Could not load ${y}. Choose it again.`); }
    return false;
  }
  if (want !== y) return true;
  state.year = y;
  placeLtdMark();
  setStep(state.step);
  const u = new URL(location.href); u.searchParams.set("y", y); history.replaceState(null, "", u);
  return true;
}
function say(text) {
  const el = document.getElementById("loading"); el.innerHTML = "<span></span>"; el.firstChild.textContent = text; el.classList.remove("done");
  clearTimeout(say.t); say.t = setTimeout(() => el.classList.add("done"), 4500);
}

function placeLtdMark() {
  const el = document.getElementById("ltd-mark"), L = state.meta.ltd[state.year];
  if (!L || !L.first) { el.hidden = true; return; }
  const d = new Date(L.first + "T12:00:00Z"), pos = along(Math.round((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1);
  el.hidden = false; el.style.left = pos + "%";
  el.className = "ltd-mark" + (pos < 12 ? " left" : pos > 85 ? " right" : "");
  el.textContent = `${innerWidth <= 900 ? "Relief list" : "First drought relief list"}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function setStep(k) {
  state.step = Math.max(0, Math.min(FINAL, k));
  document.querySelectorAll("#steps button").forEach((b) => b.classList.toggle("on", +b.dataset.k === state.step));
  document.querySelectorAll("#steps button").forEach((b) => b.classList.toggle("past", +b.dataset.k < state.step));
  document.querySelector("#steps .done").style.width = along(STEP_DOY[state.step]) + "%";
  readout();
  legendMode();
  render();
  if (state.selected >= 0 && !state.touring) openCell(state, state.selected);
  const u = new URL(location.href); u.searchParams.set("s", state.step); history.replaceState(null, "", u);
}

function legendMode() {
  const m = state.mode === "poor" && state.step < FINAL ? "poor" : "pct", el = document.querySelector(".legend");
  el.dataset.mode = m; el.querySelector(".ramp i").style.background = gradient(m === "poor" ? PSTOPS : STOPS);
}
export function setMode(m, draw = true) {
  state.mode = m;
  document.querySelectorAll(".modes button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === m));
  legendMode();
  const u = new URL(location.href); u.searchParams.set("m", m); history.replaceState(null, "", u);
  if (draw) render();
}

function readout() {
  const g = state.grid, y = state.year, k = state.step, $ = (id) => document.getElementById(id);
  let low = 0;
  for (let i = 0; i < g.n; i++) if (fcv(y, k, 0, i) < 255 && fcv(y, k, 6, i) >= 50) low += g.ha[i];
  $("r-step").textContent = STEP_LABEL[k]; $("r-year").textContent = y;
  $("r-mean").textContent = state.fc[y] ? Math.round(state.means[state.region][y][k]) + "%" : "–";
  $("r-kind").textContent = k === FINAL ? "of normal grass grew this season" : "of normal grass forecast for the season";
  $("r-low-lab").textContent = k < FINAL ? "Pasture with a 50% chance or more of a poor season" : "Pasture that grew under 85% of normal";
  $("r-low").textContent = fmtHa(low);
  const L = state.meta.ltd[y], hay = state.region === "us" && Object.values(state.meta.hay[y] || {});
  $("r-ltd-row").hidden = hay ? hay.length < 50 : false;
  $("r-ltd").textContent = hay ? `${Math.round(d3.median(hay) || 0)}%` : L && L.n ? `${L.n}` : "None";
  $("r-ltd-lab").textContent = hay ? "County hay yield that year, against the previous ten seasons" : `Municipalities on the ${y} drought tax relief list`;
}
export const pc = (v) => v >= 255 ? "–" : v >= 250 ? "250% or more" : v + "%";                      // the map files stop at 250
export const fmtHa = (h) => h >= 1e6 ? (h / 1e6).toFixed(1) + " M ha" : h >= 1e3 ? Math.round(h / 1e3) + ",000 ha" : Math.round(h) + " ha";

const land = (f) => state.region === "us" ? !f.properties.adm0_a3 : ["AB", "SK", "MB"].includes(f.properties.postal);
const cellColour = (i) => i === state.hover && i !== state.selected ? [21, 32, 27, 255] : state.mode === "poor" && state.step < FINAL ? pcolour(fcv(state.year, state.step, 6, i)) : colour(fcv(state.year, state.step, 0, i));
const towns = () => params.get("labels") === "0" ? [] : state.meta.towns || state.base.places.features.filter((f) => TOWNS.has(f.properties.name) && (innerWidth > 900 || BIG.has(f.properties.name))).map((f) => ({ name: f.properties.name.replace("Grand Prairie", "Grande Prairie"), xy: f.geometry.coordinates }));
// what the plain map draws
function scene() {
  const g = state.grid, s = state.selected;
  return { provinces: state.base.provinces, lakes: state.base.lakes, polys: g.polys, picked: s, cell: cellColour, land: (f) => land(f) ? [221, 228, 228] : [236, 240, 240], border: (f) => land(f) ? [70, 84, 78, 230] : [150, 163, 158, 160],
    towns: [...towns(), ...(state.touring && s >= 0 ? [{ name: "The ranch", xy: [g.lon[s], g.lat[s]], dy: -26, bold: true }] : [])] };
}

function layers() {
  const g = state.grid, y = state.year, k = state.step, b = state.base, L = state.meta.ltd[y];
  const ltdSet = new Set(L && state.showLtd ? L.ccs : []);
  const out = [
    new GeoJsonLayer({ id: "prov-" + state.region, data: b.provinces, stroked: false, filled: true, getFillColor: (f) => land(f) ? [221, 228, 228, 255] : [236, 240, 240, 255] }),
    new GeoJsonLayer({ id: "lakes", data: b.lakes, filled: true, stroked: false, getFillColor: [189, 209, 220, 255] }),
    new GeoJsonLayer({ id: "rivers", data: b.rivers, stroked: true, filled: false, getLineColor: [166, 191, 204, 200], lineWidthMinPixels: 0.8 }),
    new PolygonLayer({ id: "cells-" + state.region, data: g.polys, getPolygon: (d) => d, pickable: true, stroked: false,
      getFillColor: (d, { index }) => cellColour(index),
      updateTriggers: { getFillColor: [y, k, state.hover, state.selected, state.mode] }, transitions: { getFillColor: 450 } }),
    new GeoJsonLayer({ id: "ltd", visible: state.region === "ca", data: b.ccs, stroked: true, filled: false,
      getLineColor: (f) => ltdSet.has(f.properties.i) ? [21, 32, 27, 70] : [0, 0, 0, 0],
      lineWidthMinPixels: 0.8, updateTriggers: { getLineColor: [y, state.showLtd] } }),
    new PolygonLayer({ id: "picked", data: state.selected >= 0 ? [g.polys[state.selected]] : [], getPolygon: (d) => d, filled: false, stroked: true, getLineColor: [21, 32, 27, 255], lineWidthMinPixels: 3.5 }),
    new GeoJsonLayer({ id: "prov-lines-" + state.region, data: b.provinces, stroked: true, filled: false, getLineColor: (f) => land(f) ? [70, 84, 78, 230] : [150, 163, 158, 160], lineWidthMinPixels: 1.1 }),
    new TextLayer({ id: "places-" + state.region, data: towns(),
      getPosition: (t) => t.xy, getText: (t) => t.name, getSize: 14, getColor: [21, 32, 27, 255],
      fontFamily: "Libre Franklin, sans-serif", fontWeight: 600, getTextAnchor: "middle", outlineWidth: 5, outlineColor: [255, 255, 255, 235],
      fontSettings: { sdf: true, fontSize: 96, buffer: 14, radius: 22, cutoff: 0.22, smoothing: 0.12 } }),
    new TextLayer({ id: "ranch", data: state.touring && state.selected >= 0 ? [[g.lon[state.selected], g.lat[state.selected]]] : [], getPosition: (d) => d, getText: () => "The ranch", getSize: 17, getColor: [21, 32, 27, 255], getPixelOffset: [0, -26],
      fontFamily: "Libre Franklin, sans-serif", fontWeight: 700, outlineWidth: 5, outlineColor: [255, 255, 255, 245], fontSettings: { sdf: true, fontSize: 96, buffer: 14, radius: 22, cutoff: 0.22, smoothing: 0.12 } }),
  ];
  return out;
}
export function render() { if (deckgl) deckgl.setProps({ layers: layers() }); else if (flat) flat.redraw(); }

function tip(i, x, y) {
  const el = document.getElementById("tip");
  if (i < 0) { el.hidden = true; return; }
  const g = state.grid, k = state.step, p = fcv(state.year, k, 0, i), lo = fcv(state.year, k, 1, i), hi = fcv(state.year, k, 2, i);
  const c = state.meta.ccs[g.ccs[i]], box = document.getElementById("map");
  el.hidden = false;
  el.innerHTML = `<b>${c ? c.name : ""}</b>${k === FINAL ? "Grew" : "Forecast"} ${p >= 255 ? "–" : p + "%"} of normal${k < FINAL && lo < 255 ? `, likely ${lo} to ${hi}%` : ""}<span>${fmtHa(g.ha[i])} of pasture. Click for the season and a herd plan.</span>`;
  el.style.left = Math.min(x + 14, box.clientWidth - el.offsetWidth - 8) + "px"; el.style.top = (y + 14 + el.offsetHeight > box.clientHeight ? y - el.offsetHeight - 10 : y + 14) + "px";
}

function select(i) {
  pause(); if (state.touring) endTour(false);
  state.selected = i; render(); openCell(state, i);
  const u = new URL(location.href); u.searchParams.set("c", i); history.replaceState(null, "", u);
}
// outlines a cell and names it on the map, without its panel
export function pickCell(i) { state.selected = i; render(); }
export const goHome = () => { const h = home(state.region); flyTo(h.longitude, h.latitude, h.zoom); };
export function deselect() { state.selected = -1; render(); const u = new URL(location.href); u.searchParams.delete("c"); history.replaceState(null, "", u); }

const playing = (on) => { state.playing = on; document.getElementById("play").classList.toggle("playing", on); document.getElementById("play-lab").textContent = on ? "Pause" : "Play"; };
export function play() {
  clearTimeout(state.timer); playing(true);
  if (state.step >= FINAL) setStep(0);
  const tick = () => {
    if (!state.playing) return;
    if (state.step >= FINAL) { pause(); return; }
    setStep(state.step + 1);
    state.timer = setTimeout(tick, 1500);
  };
  state.timer = setTimeout(tick, 1300);
}
export function pause() { clearTimeout(state.timer); playing(false); }

let nudge = 0;
export function flyTo(lon, lat, zoom, ms = 1000) {
  nudge = 1e-9 - nudge; lon += nudge;                             // deck.gl ignores a view equal to the last one it was given, even after a drag
  view = { ...view, longitude: lon, latitude: lat, zoom };
  if (flat) return flat.look(view);
  deckgl.setProps({ initialViewState: { longitude: lon, latitude: lat, zoom, minZoom: 3, maxZoom: 10, ...(ms ? { transitionDuration: ms, transitionInterpolator: new deck.FlyToInterpolator() } : {}) } });
}

const topbar = document.querySelector(".top"), menu = document.querySelector(".menu");
menu.addEventListener("click", () => menu.setAttribute("aria-expanded", topbar.classList.toggle("open")));
document.getElementById("nav").addEventListener("click", () => { topbar.classList.remove("open"); menu.setAttribute("aria-expanded", false); });
const links = new Map([...document.querySelectorAll("#nav a")].map((a) => [a.hash.slice(1), a]));
const spy = new IntersectionObserver((es) => es.forEach((e) => links.get(e.target.id).classList.toggle("here", e.isIntersecting)), { rootMargin: "-45% 0px -54% 0px" });
links.forEach((a, id) => spy.observe(document.getElementById(id)));
document.getElementById("drawer-close").addEventListener("click", () => { closeDrawer(); deselect(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && state.selected >= 0 && !document.querySelector("dialog[open]")) { closeDrawer(); deselect(); } });
main().catch((e) => { console.error(e); document.getElementById("loading").textContent = "Could not load the map data"; });
