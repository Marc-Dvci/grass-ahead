// Herd plan for one pasture cell: grass short this season, what culling and weaning early free, hay left to book.
const AU = 1.3, KG_AUM = 354, HAY_DM = 0.85, WEAN = 0.3, CWT = 14;   // sources in the note below and on the page
const LEFT = [4.5, 4, 3.5, 3, 0];                                      // grazing months left to 31 October, by forecast date
export const newHerd = () => ({ cows: 200, cull: 10, wean: true, hay: 225 });
const mapHerd = newHerd();                                             // the map's planner keeps its herd from one pasture to the next
const TAKES = { cows: "a whole number of pairs, 10 to 5,000", hay: "a hay price of $50 to $600" };
let prices;

export async function loadPrices() { if (!prices) prices = await (await fetch("data/prices.json")).json(); return prices; }

export function plan(p, step, h) {
  const need = h.cows * AU * 5, short = Math.max(0, need * (100 - p) / 100);
  const sold = Math.round(h.cows * h.cull / 100), cull = sold * AU * LEFT[step];
  const wean = h.wean ? (h.cows - sold) * AU * WEAN * 2 : 0;
  const left = Math.max(0, short - cull - wean), t = (a) => a * KG_AUM / 1000 / HAY_DM;
  return { need, short, sold, cull, wean, left, hayAll: t(short), hay: t(left) };
}
export const tonnes = (aum) => aum * KG_AUM / 1000 / HAY_DM;
const n0 = (v) => Math.round(v).toLocaleString("en-CA"), usd = (v) => "$" + (Math.round(v / 100) * 100).toLocaleString("en-CA");

export function mountPlanner(el, c, herd = mapHerd) {   // c: { p, lo, step, year, prov, us }
  el.innerHTML = `
    <div class="pl-in">
      <label>Cow-calf pairs<input type="number" data-k="cows" min="10" max="5000" step="10" value="${herd.cows}"></label>
      <label>Hay, ${c.us ? "Canadian $" : "$"} per tonne<input type="number" data-k="hay" min="50" max="600" step="5" value="${herd.hay}"></label>
      <label class="wide"><span class="row">Cull cows sold now <output>${herd.cull}%</output></span><input type="range" data-k="cull" min="0" max="30" value="${herd.cull}"></label>
      <label class="wide chk"><input type="checkbox" data-k="wean" ${herd.wean ? "checked" : ""}> Wean on 1 September, two months early</label>
    </div>
    <div class="pl-out" aria-live="polite"></div>`;
  const out = el.querySelector(".pl-out");
  const draw = () => {
    const a = plan(c.p, c.step, herd), b = plan(c.lo, c.step, herd), q = prices && prices.cow[c.prov] && prices.cow[c.prov][c.year];
    const W = Math.max(a.short, 1), w = (v) => Math.min(100, 100 * v / W).toFixed(1) + "%";
    const gain = q && q[1] != null ? a.sold * CWT * (q[0] - q[1]) : null;
    out.innerHTML = a.short < 1
      ? `<p class="pl-big"><strong>No shortfall</strong>The grass carries ${n0(herd.cows)} pairs to 31 October. At the low end of the range the herd is short of ${n0(b.hayAll)} t of hay.</p>`
      : `<p class="pl-big"><strong>Short of ${n0(a.hayAll)} t of hay, ${usd(a.hayAll * herd.hay)}</strong>${n0(a.short)} of the ${n0(a.need)} animal unit months the herd needs to 31 October</p>
      <div class="pl-bar" role="img" aria-label="Share of the shortfall covered by each step"><i class="c" style="width:${w(a.cull)}"></i><i class="w" style="width:${w(Math.min(a.wean, Math.max(0, a.short - a.cull)))}"></i><i class="h" style="width:${w(a.left)}"></i></div>
      <ul class="pl-list">
        <li class="c">Selling ${n0(a.sold)} cull cows with their calves now frees <b>${n0(a.cull)} AUM</b></li>
        <li class="w">Weaning early frees <b>${n0(a.wean)} AUM</b></li>
        <li class="h">Hay left to book <b>${n0(a.hay)} t, ${usd(a.hay * herd.hay)}</b></li>
      </ul>`;
    if (a.short >= 1) out.innerHTML += `<p class="pl-price">At the low end of the range, ${n0(b.hay)} t of hay to book.${gain != null && a.sold ? ` ${c.prov} cull cows brought $${q[0].toFixed(0)} per cwt in July ${c.year} and $${q[1].toFixed(0)} in October-November, ${usd(Math.abs(gain))} ${gain >= 0 ? "more" : "less"} for these ${a.sold} cows in July.` : ""}</p>`;
  };
  const fits = (i) => i.value !== "" && +i.value >= +i.min && +i.value <= +i.max && (i.dataset.k !== "cows" || Number.isInteger(+i.value)), numbers = [...el.querySelectorAll('input[type="number"]')];
  const refuse = (i) => { i.setAttribute("aria-invalid", true); out.innerHTML = `<p class="pl-big"><strong>Enter ${TAKES[i.dataset.k]}</strong></p>`; };
  let wait;                                                              // a number half typed is left alone for a moment
  el.querySelectorAll("[data-k]").forEach((i) => i.addEventListener("input", () => {
    const v = i.type === "checkbox" ? i.checked : +i.value; clearTimeout(wait);
    if (i.type !== "number" || fits(i)) { herd[i.dataset.k] = v; i.removeAttribute("aria-invalid"); }
    if (i.type === "range") el.querySelector("output").textContent = v + "%";
    const bad = numbers.find((n) => !fits(n)); if (bad) wait = setTimeout(refuse, 600, bad); else draw();
  }));
  loadPrices().then(draw).catch(draw);
}
export const PLAN_NOTE = "Grazing 1 June to 31 October; 1.3 animal units per pair; cull cows leave with their calves; 354 kg of dry matter per AUM; a pair weaned early eats 30% less forage; 1,400 lb cull cows; hay at 85% dry matter. Default hay price: AFSC's 2026 replacement feed price, trucking included. Feed and weight of the early-weaned calves are for the ranch to add.";
