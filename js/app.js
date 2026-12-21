import { openCell, closeDrawer } from "./drawer.js";
import { mountSections } from "./sections.js";

const { Deck, PolygonLayer, GeoJsonLayer, TextLayer } = deck;

export const STEPS = ["0615", "0701", "0715", "0801", "final"];
export const STEP_LABEL = ["15 June", "1 July", "15 July", "1 August", "Season end"];
export const FINAL = STEPS.length - 1;
const STEP_DOY = [166, 182, 196, 213, 244];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// % of normal forage -> colour (dry rust to straw to sage to green)
const STOPS = [[25, [104, 26, 14]], [45, [168, 52, 24]], [65, [214, 118, 42]], [82, [226, 184, 98]],
  [100, [112, 138, 118]], [118, [64, 160, 96]], [140, [30, 118, 74]]];
export function colour(p) {
  if (p >= 255) return [60, 66, 80, 90];
  if (p <= STOPS[0][0]) return [...STOPS[0][1], 235];
  for (let i = 1; i < STOPS.length; i++) {
    if (p <= STOPS[i][0]) {
      const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], t = (p - a) / (b - a);
      return [0, 1, 2].map((k) => Math.round(ca[k] + t * (cb[k] - ca[k]))).concat(235);
    }
  }
  return [...STOPS[STOPS.length - 1][1], 235];
}
export const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
// chance of a poor season (%) -> colour
const PSTOPS = [[0, [62, 78, 72]], [15, [96, 118, 100]], [30, [214, 160, 74]], [50, [217, 110, 38]], [70, [176, 50, 24]], [90, [110, 22, 12]]];
export function pcolour(p) {
  if (p >= 255) return [60, 66, 80, 90];
  for (let i = 1; i < PSTOPS.length; i++) {
    if (p <= PSTOPS[i][0]) {
      const [a, ca] = PSTOPS[i - 1], [b, cb] = PSTOPS[i], t = (p - a) / (b - a);
      return [0, 1, 2].map((k) => Math.round(ca[k] + t * (cb[k] - ca[k]))).concat(235);
    }
  }
  return [...PSTOPS[PSTOPS.length - 1][1], 235];
}

const TOWNS = new Set(["Edmonton", "Calgary", "Regina", "Saskatoon", "Winnipeg", "Brandon", "Grand Prairie", "Peace River", "Medicine Hat",
  "Lethbridge", "Swift Current", "Prince Albert", "Red Deer", "Yorkton", "Dauphin", "North Battleford"]);
const params = new URLSearchParams(location.search);
export const state = {
  year: +(params.get("y") || 2021), step: params.has("s") ? +params.get("s") : 1, playing: false,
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

let deckgl;
const sets = {};
const HOME = { ca: { longitude: -113.4, latitude: 52.85, zoom: 4.62 }, us: { longitude: -109.6, latitude: 44.2, zoom: 4.9 } };
const shape = (grid) => { grid.n = grid.ha.length; grid.polys = grid.corners.map((c) => [[c[0], c[1]], [c[2], c[3]], [c[4], c[5]], [c[6], c[7]]]); return grid; };

// the Canadian Prairies and the US Northern Plains share the code; each has its own cells, seasons and outlines
export async function setRegion(r, fly = true) {
  if (state.region === r) return;
  pause(); closeDrawer(); state.selected = -1; state.hover = -1;
  if (!sets[r]) {
    const [meta, grid, states] = await Promise.all([json("data/us/meta.json"), json("data/us/grid.json"), json("data/us/states.geojson")]);
    sets[r] = { meta, grid: shape(grid), fc: {}, ndvi: {}, dir: "us/", base: { ...sets.ca.base, provinces: states } };
  }
  Object.assign(state, sets[r], { region: r });
  document.body.dataset.region = r;
  document.querySelectorAll(".regions button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.r === r));
  const u = new URL(location.href); u.searchParams.delete("c"); r === "us" ? u.searchParams.set("r", "us") : u.searchParams.delete("r"); history.replaceState(null, "", u);
  buildSeasonTabs();
  if (!state.meta.years.includes(state.year)) state.year = 2021;
  await setYear(state.year);
  if (fly) { const m = innerWidth < 860, h = HOME[r], f = Math.min(1.15, innerWidth / 1600, innerHeight / 900); m ? flyTo(r === "us" ? -103.6 : -108.2, r === "us" ? 45 : 53.9, r === "us" ? 4.3 : 3.8) : flyTo(h.longitude - 7 * Math.max(0, 1 - f), h.latitude, h.zoom + Math.log2(f)); }
}

async function main() {
  const [meta, grid, provinces, lakes, rivers, places, ccs] = await Promise.all([
    json("data/meta.json"), json("data/grid.json"), json("data/provinces.geojson"), json("data/lakes.geojson"),
    json("data/rivers.geojson"), json("data/places.geojson"), json("data/ccs.geojson"),
  ]);
  state.meta = meta;
  state.grid = shape(grid); state.region = "ca"; state.dir = "";
  state.base = { provinces, lakes, rivers, places, ccs };
  if (!meta.years.includes(state.year)) state.year = 2021;
  sets.ca = { meta, grid, fc: state.fc, ndvi: state.ndvi, dir: "", base: state.base };
  document.querySelector(".seasons").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { pause(); setYear(+b.dataset.y); } });
  document.querySelectorAll(".regions button").forEach((b) => b.addEventListener("click", () => setRegion(b.dataset.r)));
  buildSeasonTabs();
  buildSteps();
  const mobile = innerWidth < 860;
  const fit = Math.min(1.15, innerWidth / 1600, innerHeight / 900);   // the layout was drawn at 1600 x 900
  deckgl = new Deck({
    parent: document.getElementById("map"),
    initialViewState: mobile ? { longitude: -108.2, latitude: 53.9, zoom: 3.8, minZoom: 3.4, maxZoom: 10 }
      : { longitude: -113.4 - 7 * Math.max(0, 1 - fit), latitude: 52.85, zoom: 4.62 + Math.log2(fit), minZoom: 3.4, maxZoom: 10 },
    controller: { scrollZoom: { smooth: true, speed: 0.02 }, dragRotate: false, touchRotate: false },
    getCursor: ({ isHovering, isDragging }) => isDragging ? "grabbing" : isHovering ? "pointer" : "grab",
    onHover: ({ layer, index, x, y }) => {
      const i = layer && layer.id.startsWith("cells") ? index : -1;
      if (i !== state.hover) { state.hover = i; render(); }
      tip(i, x, y);
    },
    onClick: ({ layer, index }) => { if (layer && layer.id.startsWith("cells") && index >= 0) select(index); },
    layers: [],
  });
  document.getElementById("play").addEventListener("click", () => state.playing ? pause() : play());
  document.getElementById("ltd-toggle").addEventListener("change", (e) => { state.showLtd = e.target.checked; render(); });
  document.querySelectorAll(".modes button").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.m)));
  setMode(state.mode, false);
  await setYear(state.year);
  document.getElementById("loading").classList.add("done");
  await mountSections(state, { setYear, setStep, flyTo, loadYear, setRegion });
  if (params.get("r") === "us") await setRegion("us");
  if (params.has("c")) select(+params.get("c"));
  else if (!params.has("s")) { setStep(0); setTimeout(play, 1100); }
}

function buildSeasonTabs() {
  const el = document.querySelector(".seasons");
  const tags = state.meta.year_tags || {};
  el.innerHTML = state.meta.years.map((y) => `<button role="tab" data-y="${y}" aria-selected="${y === state.year}">${y}${tags[y] ? `<span class="tag">${tags[y]}</span>` : ""}</button>`).join("");
}

function buildSteps() {
  const el = document.getElementById("steps");
  el.innerHTML = STEP_LABEL.map((s, k) => `<button data-k="${k}" class="${k === FINAL ? "final" : ""}"><span class="dot"></span><span class="lab">${s}</span></button>`).join("") + `<div class="ltd-mark" id="ltd-mark" hidden></div>`;
  el.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { pause(); setStep(+b.dataset.k); } });
}

export async function setYear(y) {
  state.year = y;
  document.querySelectorAll(".seasons button").forEach((b) => b.setAttribute("aria-selected", +b.dataset.y === y));
  await loadYear(y);
  placeLtdMark();
  setStep(state.step);
  const u = new URL(location.href); u.searchParams.set("y", y); history.replaceState(null, "", u);
}

function placeLtdMark() {
  const el = document.getElementById("ltd-mark"), L = state.meta.ltd[state.year];
  if (!L || !L.first) { el.hidden = true; return; }
  const d = new Date(L.first + "T12:00:00Z"), doy = Math.round((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5) + 1;
  const pos = Math.min(1.04, (doy - STEP_DOY[0]) / (STEP_DOY[FINAL] - STEP_DOY[0]));
  el.hidden = false;
  el.style.left = `${Math.max(0, pos) * 100}%`;
  el.classList.toggle("off", pos > 1);
  el.innerHTML = `<span>Drought tax relief list<br><b>${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}</b></span>`;
}

export function setStep(k) {
  state.step = Math.max(0, Math.min(FINAL, k));
  document.querySelectorAll("#steps button").forEach((b) => b.classList.toggle("on", +b.dataset.k === state.step));
  document.querySelectorAll("#steps button").forEach((b) => b.classList.toggle("past", +b.dataset.k < state.step));
  readout();
  legendMode();
  render();
  if (state.selected >= 0) openCell(state, state.selected);
  const u = new URL(location.href); u.searchParams.set("s", state.step); history.replaceState(null, "", u);
}

function legendMode() { document.querySelector(".legend").dataset.mode = state.mode === "poor" && state.step < FINAL ? "poor" : "pct"; }
export function setMode(m, draw = true) {
  state.mode = m;
  document.querySelectorAll(".modes button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === m));
  legendMode();
  const u = new URL(location.href); u.searchParams.set("m", m); history.replaceState(null, "", u);
  if (draw) render();
}

function readout() {
  const g = state.grid, y = state.year, k = state.step;
  let low = 0, vlow = 0, tot = 0, wsum = 0;
  for (let i = 0; i < g.n; i++) {
    const p = fcv(y, k, 0, i); if (p >= 255) continue;
    tot += g.ha[i]; wsum += g.ha[i] * p;
    if (fcv(y, k, 6, i) >= 50) low += g.ha[i];
    if (p < (k < FINAL ? 85 : 70)) vlow += g.ha[i];
  }
  document.getElementById("r-low-lab").textContent = k < FINAL ? "of pasture with a 50% chance or more of a poor season" : "of pasture grew under 85% of normal";
  document.getElementById("r-vlow-lab").textContent = k < FINAL ? "forecast under 85% of normal" : "grew under 70% of normal";
  const L = state.meta.ltd[y];
  document.getElementById("r-step").textContent = k === FINAL ? "Season end" : STEP_LABEL[k];
  document.getElementById("r-year").textContent = y;
  document.getElementById("r-kind").textContent = k === FINAL ? "what the pasture grew" : "forecast for the season";
  document.getElementById("r-mean").textContent = tot ? Math.round(wsum / tot) + "%" : "–";
  document.getElementById("r-low").textContent = fmtHa(low);
  document.getElementById("r-vlow").textContent = fmtHa(vlow);
  const hay = state.region === "us" && Object.values(state.meta.hay[y] || {});
  document.querySelector(".stat.ltd").hidden = hay && hay.length < 50;
  document.getElementById("r-ltd").textContent = hay ? `${Math.round(d3.median(hay) || 0)}%` : L && L.n ? `${L.n}` : "none";
  document.getElementById("r-ltd-lab").textContent = hay ? `of the previous ten seasons: hay yield measured in the median of ${hay.length} counties` : L && L.n ? `municipalities later on the drought tax relief list` : `Prairie municipalities on the drought tax relief list`;
}
export const fmtHa = (h) => h >= 1e6 ? (h / 1e6).toFixed(1) + " M ha" : h >= 1e3 ? Math.round(h / 1e3) + " k ha" : Math.round(h) + " ha";

function layers() {
  const g = state.grid, y = state.year, k = state.step, b = state.base, L = state.meta.ltd[y];
  const ltdSet = new Set(L && state.showLtd ? L.ccs : []);
  const out = [
    new GeoJsonLayer({ id: "prov-" + state.region, data: b.provinces, stroked: true, filled: true, getFillColor: [16, 22, 36, 255],
      getLineColor: [130, 140, 165, 90], lineWidthMinPixels: 1 }),
    new PolygonLayer({ id: "cells-" + state.region, data: g.polys, getPolygon: (d) => d, pickable: true, stroked: false,
      getFillColor: (d, { index }) => {
        if (index === state.hover || index === state.selected) return [255, 255, 255, 255];
        return state.mode === "poor" && k < FINAL ? pcolour(fcv(y, k, 6, index)) : colour(fcv(y, k, 0, index));
      },
      updateTriggers: { getFillColor: [y, k, state.hover, state.selected, state.mode] }, transitions: { getFillColor: 450 } }),
    new GeoJsonLayer({ id: "lakes", data: b.lakes, filled: true, stroked: false, getFillColor: [10, 16, 28, 255] }),
    new GeoJsonLayer({ id: "rivers", data: b.rivers, stroked: true, filled: false, getLineColor: [70, 110, 160, 120], lineWidthMinPixels: 0.8 }),
    new GeoJsonLayer({ id: "ltd", visible: state.region === "ca", data: b.ccs, stroked: true, filled: false,
      getLineColor: (f) => ltdSet.has(f.properties.i) ? [255, 255, 255, 70] : [0, 0, 0, 0],
      lineWidthMinPixels: 0.7, updateTriggers: { getLineColor: [y, state.showLtd] } }),
    new GeoJsonLayer({ id: "prov-lines-" + state.region, data: b.provinces, stroked: true, filled: false, getLineColor: [190, 200, 225, 120], lineWidthMinPixels: 1.2 }),
    new TextLayer({ id: "places-" + state.region, visible: params.get("labels") !== "0", data: state.meta.towns || b.places.features.filter((f) => TOWNS.has(f.properties.name)),
      getPosition: (f) => f.xy || f.geometry.coordinates, getText: (f) => f.name || f.properties.name.replace("Grand Prairie", "Grande Prairie"), getSize: 13, getColor: [240, 243, 248, 255],
      fontFamily: "Inter, sans-serif", fontWeight: 600, getTextAnchor: "start", getPixelOffset: [6, 0], outlineWidth: 5, outlineColor: [7, 11, 20, 235],
      fontSettings: { sdf: true, fontSize: 96, buffer: 14, radius: 22, cutoff: 0.22, smoothing: 0.12 } }),
  ];
  return out;
}
export function render() { if (deckgl) deckgl.setProps({ layers: layers() }); }

function tip(i, x, y) {
  const el = document.getElementById("tip");
  if (i < 0) { el.hidden = true; return; }
  const g = state.grid, k = state.step, p = fcv(state.year, k, 0, i), lo = fcv(state.year, k, 1, i), hi = fcv(state.year, k, 2, i);
  const name = state.meta.ccs[g.ccs[i]] ? state.meta.ccs[g.ccs[i]].name : "";
  el.hidden = false;
  el.style.left = x + 14 + "px"; el.style.top = y + 14 + "px";
  el.innerHTML = `<b>${name}</b><span>${k === FINAL ? "Grew" : "Forecast"} <i style="color:${css(colour(p))}">${p >= 255 ? "–" : p + "%"}</i> of normal${k < FINAL && lo < 255 ? ` <em>(${lo}–${hi}%)</em>` : ""}</span><small>${fmtHa(g.ha[i])} of pasture · click for the season</small>`;
}

function select(i) {
  state.selected = i; render(); openCell(state, i);
  const u = new URL(location.href); u.searchParams.set("c", i); history.replaceState(null, "", u);
}
export function deselect() { state.selected = -1; render(); const u = new URL(location.href); u.searchParams.delete("c"); history.replaceState(null, "", u); }

function play() {
  state.playing = true; document.getElementById("play").classList.add("playing");
  if (state.step >= FINAL) setStep(0);
  const tick = () => {
    if (!state.playing) return;
    if (state.step >= FINAL) { pause(); return; }
    setStep(state.step + 1);
    state.timer = setTimeout(tick, 1500);
  };
  state.timer = setTimeout(tick, 1300);
}
export function pause() { state.playing = false; clearTimeout(state.timer); document.getElementById("play").classList.remove("playing"); }

export function flyTo(lon, lat, zoom) {
  deckgl.setProps({ initialViewState: { longitude: lon, latitude: lat, zoom, transitionDuration: 1200, transitionInterpolator: new deck.FlyToInterpolator() } });
}

document.getElementById("drawer-close").addEventListener("click", () => { closeDrawer(); deselect(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && state.selected >= 0) { closeDrawer(); deselect(); } });
main().catch((e) => { console.error(e); document.getElementById("loading").innerHTML = "<span>Could not load the map data</span>"; });
