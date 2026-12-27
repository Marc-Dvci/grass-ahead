// One ranch through 2021: seven steps on the live map. The visitor makes the choices; every figure is read from the forecast files.
import { state, fcv, FINAL, loadYear, setYear, setStep, setRegion, flyTo, goHome, pause, pickCell } from "./app.js";
import { closeDrawer } from "./drawer.js";
import { plan, tonnes, loadPrices } from "./planner.js";

const WHERE = [-106.724, 49.089], COWS = 200, SOLD = 20, HAY = 225;          // Waverley No. 44, Saskatchewan; the planner's default herd and hay price
const $ = (s) => document.querySelector(s), n0 = (v) => Math.round(v).toLocaleString("en-CA"), usd = (v) => "$" + (Math.round(v / 100) * 100).toLocaleString("en-CA");
const box = $("#tour"), tool = $("#map-tool");
let at = -1, cell, F, prices, value, choice;

const near = () => { const g = state.grid; let b = 0, d = 1e9; for (let i = 0; i < g.n; i++) { const e = (g.lon[i] - WHERE[0]) ** 2 + (g.lat[i] - WHERE[1]) ** 2; if (e < d) { d = e; b = i; } } return b; };
// hay, in tonnes: the shortfall at p% of normal, what the two early steps of 1 July cover, and what is left to book
function hay(p) {
  const a = plan(p, 1, { cows: COWS, cull: choice.sell ? 100 * SOLD / COWS : 0, wean: choice.wean, hay: HAY });
  const r = Math.round, sell = r(tonnes(a.cull));      // whole tonnes that add up on the screen
  return { short: tonnes(a.short), sell, wean: r(tonnes(a.cull) + tonnes(a.wean)) - sell, left: tonnes(a.left) };
}
const moved = () => choice.sell || choice.wean;
const place = () => state.meta.ccs[state.grid.ccs[cell]].name;

const STEPS = [
  { y: 2021, k: 0, when: "15 June 2021", big: () => [F[0].p + "%", "of normal grass forecast"],
    text: () => `<p>Say you run ${COWS} cow-calf pairs here, in ${place()}, Saskatchewan. Rain since 1\u00a0April is ${F[0].rain}% of normal.</p><p>Each forecast uses only data from before its date.</p>` },
  { y: 2021, k: 1, when: "1 July 2021", big: () => [F[1].p + "%", "of normal grass forecast"],
    text: () => `<p>The chance of a poor season is now ${F[1].poor}%. The first public drought relief list is three weeks away.</p>` },
  { y: 2021, k: 1, when: "1 July: what would you do?", bar: 1, big: () => [n0(hay(F[1].p).short) + " t", "of hay short at " + F[1].p + "% of normal"],
    text: () => `<div class="t-choice"><label><input type="checkbox" data-c="sell" ${choice.sell ? "checked" : ""}> Sell ${SOLD} cull cows with their calves now</label>
      <label><input type="checkbox" data-c="wean" ${choice.wean ? "checked" : ""}> Wean the other calves two months early, on 1\u00a0September</label></div>` },
  { y: 2021, k: 2, when: "22 July 2021", bar: 2, big: () => [F[2].p + "%", "of normal in the 15 July forecast"],
    text: () => `<p>The first drought relief list comes out, with ${place()} on it. ${choice.sell ? `Your ${SOLD} cows left three weeks ago.` : `Your ${SOLD} cull cows are still on the grass.`}</p>` },
  { y: 2021, k: 3, when: "1 August 2021", bar: 3, big: () => [F[3].p + "%", "of normal grass forecast"],
    text: () => `<p>The last forecast of the season. You know how much hay to look for, with three months of grazing left.</p>` },
  { y: 2021, get k() { return FINAL; }, when: "The season ends", bar: 4, big: () => [F[4].p + "%", `of normal grew: ${n0(hay(F[4].p).short)}\u00a0t of hay short`],
    text: () => {
      const h = hay(F[4].p), c = prices.cow.Saskatchewan[2021], more = SOLD * 14 * (c[0] - c[1]);
      return (moved() ? `<p>Your early steps covered ${n0(h.sell + h.wean)}\u00a0t of it, worth ${usd((h.sell + h.wean) * HAY)}${choice.wean ? " before feed for the weaned calves" : ""}.</p>` : `<p>With no early step, all ${n0(h.short)} t of hay are left to buy, for ${usd(h.short * HAY)}.</p>`)
        + `<p>${choice.sell ? `At Saskatchewan prices, your ${SOLD} cows brought ${usd(more)} more than in the fall.` : `Sold in the fall, your ${SOLD} cows bring ${usd(more)} less than in July.`}</p>`;
    } },
  { y: 2025, k: 1, when: "And when the forecast is wrong?", big: () => [`${F.r.p}% <i>then</i> ${F.r.out}%`, "of normal on this pasture: the 1\u00a0July 2025 forecast, then what grew"],
    text: () => {
      const c = prices.cow.Saskatchewan[2025], j = value.ratio.findIndex((r) => Math.abs(r - .2) < 1e-6), v = value.issues[1];
      return `${Math.abs(c[0] / c[1] - 1) < .02 ? "<p>Cull cows sold early that summer brought the same price as in the fall.</p>" : ""}
        <p>Over ${state.meta.years.length} seasons, false alarms counted, acting on 1\u00a0July kept ${Math.round(100 * v.fc[j])}% of the best possible saving, for a step that costs a fifth of the loss it avoids. The best weather forecast kept ${Math.round(100 * v.wx[j])}%.</p>`;
    } },
];

function bar(j) {
  const h = hay(F[j].p), w = (v) => (100 * v / tonnes(plan(F[4].p, 1, { cows: COWS, cull: 0, wean: false, hay: HAY }).short)).toFixed(1) + "%", sell = Math.min(h.sell, h.short), wean = Math.min(h.wean, h.short - sell);
  return `<div class="pl-bar" role="img" aria-label="Hay the herd is short of, and what covers it"><i class="c" style="width:${w(sell)}"></i><i class="w" style="width:${w(wean)}"></i><i class="h" style="width:${w(h.left)}"></i></div>
    <ul class="pl-list">${h.sell ? `<li class="c">Covered by selling cows <b>${n0(h.sell)} t</b></li>` : ""}${h.wean ? `<li class="w">Covered by weaning early <b>${n0(h.wean)} t</b></li>` : ""}
    <li class="h">${j === 4 ? "Hay still needed" : "Hay to book"} <b>${n0(h.left)} t, ${usd(h.left * HAY)}</b></li></ul>`;
}
function draw() {
  const s = STEPS[at], [big, unit] = s.big(), end = at === STEPS.length - 1;
  $("#t-when").textContent = s.when; $("#t-big").innerHTML = `<b>${big}</b><span>${unit}</span>`; $("#t-text").innerHTML = s.text();
  const b = $("#t-bar"), old = b.querySelectorAll(".pl-bar i"), from = [...old].map((i) => i.style.width);
  b.innerHTML = s.bar ? bar(s.bar) : ""; b.hidden = !s.bar;
  b.querySelectorAll(".pl-bar i").forEach((i, k) => { const to = i.style.width; if (from[k]) { i.style.width = from[k]; i.getBoundingClientRect(); i.style.width = to; } });     // the bar grows from its last length
  $("#t-n").textContent = `${at + 1} of ${STEPS.length}`; $("#t-back").disabled = at === 0; $("#t-next").textContent = end ? "Try your own pasture" : "Next"; $("#t-ins").hidden = !end;
}
async function go(i) {
  at = Math.max(0, Math.min(STEPS.length - 1, i)); const s = STEPS[at];
  if (state.year !== s.y) await setYear(s.y);
  setStep(s.k); draw(); $(".t-step").scrollTop = 0; if (innerWidth <= 900) tool.scrollIntoView({ block: "start" });
}

export async function startTour() {
  pause(); closeDrawer(); if (state.region !== "ca") await setRegion("ca", false);
  prices = await loadPrices(); value = value || (await (await fetch("data/evidence.json")).json()).value;
  await Promise.all([loadYear(2021), loadYear(2025)]);                          // both seasons, before anything changes on the page
  choice = { sell: true, wean: true }; cell = near(); state.touring = true;
  await setYear(2025); F = { r: { p: fcv(2025, 1, 0, cell), out: fcv(2025, FINAL, 0, cell) } };
  await setYear(2021); for (let k = 0; k <= FINAL; k++) F[k] = { p: fcv(2021, k, 0, cell), rain: fcv(2021, k, 3, cell), poor: fcv(2021, k, 6, cell) };
  tool.classList.add("touring"); box.hidden = false; tool.scrollIntoView({ block: "start" }); window.dispatchEvent(new Event("resize"));
  pickCell(cell); await go(0); box.focus({ preventScroll: true });
  requestAnimationFrame(() => flyTo(state.grid.lon[cell], state.grid.lat[cell] + (innerWidth > 900 ? .66 : .3), innerWidth > 900 ? 7 : 6.7, 1600));
}
export function endTour(home = true) {
  if (!state.touring) return;
  state.touring = false; at = -1; tool.classList.remove("touring"); box.hidden = true; pickCell(-1);
  if (home) { goHome(); if (state.year !== 2021) setYear(2021); }
}

document.querySelectorAll(".tour-start").forEach((b) => b.addEventListener("click", startTour));
$("#t-next").addEventListener("click", () => { if (at < STEPS.length - 1) return go(at + 1); endTour(); $("#find-in").focus({ preventScroll: true }); });
$("#t-back").addEventListener("click", () => go(at - 1));
$("#t-exit").addEventListener("click", () => endTour());
$("#t-ins").addEventListener("click", () => endTour());
$("#t-text").addEventListener("change", (e) => { const k = e.target.dataset.c; if (k) { choice[k] = e.target.checked; $("#t-big").querySelector("b").textContent = STEPS[at].big()[0]; const b = $("#t-bar"); b.innerHTML = bar(STEPS[at].bar); } });
box.addEventListener("keydown", (e) => { if (e.target.matches("input")) return; if (e.key === "ArrowRight" && at < STEPS.length - 1) go(at + 1); if (e.key === "ArrowLeft") go(at - 1); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && state.touring && !document.querySelector("dialog[open]")) endTour(); });
// using the map's own controls leaves the tour where it stands
for (const s of [".timeline", ".seasons", ".find", ".regions"]) $(s).addEventListener("pointerdown", () => endTour(false), true);

// the film opens over the page and stops when it closes
const film = $("#film"), v = film && film.querySelector("video");
document.querySelectorAll(".film-open").forEach((b) => b.addEventListener("click", () => { pause(); film.showModal(); v.play().catch(() => 0); }));
if (film) { film.addEventListener("close", () => v.pause()); film.addEventListener("click", (e) => { if (e.target === film) film.close(); }); $("#film-close").addEventListener("click", () => film.close()); }
