// Off-Grid Planner's engine: plain, tested code. The assistant only fills these inputs in
// and explains the result; every number on the page comes from here.

/** Usable share of the rated capacity, by battery type. */
export const CHEMISTRY = {
  lifepo4: { label: "LiFePO4 (lithium)", usable: 0.9 },
  agm: { label: "AGM / lead-acid", usable: 0.5 },
};
/** Inverter or DC converter losses: the battery gives ~10 % more than devices use. */
export const EFFICIENCY = 0.9;
/** Panel watts x peak sun hours x this = Wh into the battery (heat, dirt, angle, controller). */
export const SOLAR_DERATE = 0.75;
/** Rough peak sun hours. Real values for a place: PVGIS (EU Joint Research Centre). */
export const WEATHER = {
  overcast: { label: "Overcast or winter", sunHours: 1 },
  mixed: { label: "Mixed sun and cloud", sunHours: 3 },
  sunny: { label: "Sunny summer day", sunHours: 5 },
  forecast: { label: "7-day forecast for a place", sunHours: null },
};

/** Typical loads, labelled as typical. Average watts, not peak. */
export const TYPICAL = [
  { name: "12 V compressor fridge", watts: 18, hours: 24 },
  { name: "Starlink Mini", watts: 30, hours: 6 },
  { name: "LED lights", watts: 10, hours: 5 },
  { name: "Phone charging", watts: 10, hours: 3 },
  { name: "Laptop", watts: 60, hours: 4 },
  { name: "Water pump", watts: 60, hours: 0.3 },
  { name: "Diesel heater (fan and glow)", watts: 15, hours: 10 },
];

export const PRESETS = {
  van: { label: "Camper van", system: { capacityWh: 2560, chemistry: "lifepo4", socPct: 100, solarW: 400, weather: "mixed", chargeWhPerDay: 0 },
    devices: [TYPICAL[0], TYPICAL[1], TYPICAL[2], TYPICAL[3], TYPICAL[4]] },
  boat: { label: "Sailboat at anchor", system: { capacityWh: 4800, chemistry: "agm", socPct: 100, solarW: 300, weather: "sunny", chargeWhPerDay: 0 },
    devices: [{ name: "Fridge", watts: 35, hours: 24 }, { name: "Anchor light", watts: 3, hours: 10 }, TYPICAL[2], TYPICAL[3], { name: "Chartplotter", watts: 12, hours: 2 }] },
  cabin: { label: "Off-grid cabin", system: { capacityWh: 5120, chemistry: "lifepo4", socPct: 100, solarW: 1200, weather: "overcast", chargeWhPerDay: 0 },
    devices: [{ name: "Fridge (230 V)", watts: 40, hours: 24 }, { name: "Router", watts: 12, hours: 24 }, TYPICAL[2], TYPICAL[4], TYPICAL[5]] },
};

const r1 = (x) => Math.round(x * 10) / 10;
const num = (x, lo, hi) => { const n = Number(x); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo; };

/** Clean a system description, so the assistant cannot put nonsense on the page. */
export function cleanSystem(s = {}) {
  const chemistry = Object.hasOwn(CHEMISTRY, s.chemistry) ? s.chemistry : "lifepo4";
  const sun = cleanSun(s.sun);
  let weather = Object.hasOwn(WEATHER, s.weather) ? s.weather : "mixed";
  if (weather === "forecast" && !sun) weather = "mixed"; // no forecast loaded: fall back
  const out = { capacityWh: num(s.capacityWh, 0, 100000), chemistry, socPct: num(s.socPct ?? 100, 0, 100),
    solarW: num(s.solarW, 0, 20000), weather, chargeWhPerDay: num(s.chargeWhPerDay, 0, 50000) };
  if (sun) out.sun = sun; // kept even when another weather is picked, so it can be picked again
  return out;
}

/** A sun forecast as fetched from Open-Meteo by js/sun.js: place, rounded position, 1-16 days of peak sun hours. */
export function cleanSun(sun) {
  if (!sun || !Array.isArray(sun.hours)) return null;
  // Keep days up to the first bad one, so each day keeps its own date.
  const hours = [];
  for (const h of sun.hours.slice(0, 16)) {
    const n = h === null || h === "" ? NaN : Number(h);
    if (!(Number.isFinite(n) && n >= 0 && n <= 12)) break;
    hours.push(Math.round(n * 100) / 100);
  }
  if (!hours.length) return null;
  const coord = (x, lim) => (x === null || x === undefined || x === "" || !Number.isFinite(Number(x)) ? null : r1(num(x, -lim, lim)));
  return { place: String(sun.place ?? "").slice(0, 80), lat: coord(sun.lat, 90), lon: coord(sun.lon, 180), hours,
    dates: Array.isArray(sun.dates) ? sun.dates.slice(0, hours.length).map((d) => String(d).slice(0, 10)) : [],
    fetchedAt: String(sun.fetchedAt ?? "").slice(0, 30), source: "Open-Meteo" };
}

export function cleanDevices(list = []) {
  return (Array.isArray(list) ? list : []).slice(0, 30).map((d) => ({
    name: String(d?.name ?? "Device").slice(0, 60), watts: num(d?.watts, 0, 5000), hours: num(d?.hours, 0, 24) }))
    .filter((d) => d.watts > 0 && d.hours > 0);
}

/**
 * Day-by-day energy balance. Each day the battery gets solar and any charging from
 * driving or a generator, and gives what the devices use plus converter losses.
 * It is a daily balance: it does not model night-time dips inside a day.
 */
export function plan(systemIn, devicesIn, days = 7) {
  const system = cleanSystem(systemIn), devices = cleanDevices(devicesIn);
  const usableWh = system.capacityWh * CHEMISTRY[system.chemistry].usable;
  const useWh = devices.reduce((s, d) => s + d.watts * d.hours, 0) / EFFICIENCY;
  const forecast = system.weather === "forecast" ? system.sun : null;
  const sunOn = (day) => forecast ? forecast.hours[Math.min(day, forecast.hours.length) - 1] : WEATHER[system.weather].sunHours;
  const netOn = (day) => system.solarW * sunOn(day) * SOLAR_DERATE + system.chargeWhPerDay - useWh;
  const startWh = usableWh * system.socPct / 100;
  let stored = startWh;
  const rows = [];
  let emptyDay = null, autonomyDays = null, sumNet = 0, sumSolar = 0;
  for (let day = 1; day <= days; day++) {
    const start = stored, net = netOn(day);
    sumNet += net; sumSolar += system.solarW * sunOn(day) * SOLAR_DERATE;
    stored = Math.min(usableWh, Math.max(0, stored + net));
    if (stored <= 0 && emptyDay === null) { emptyDay = day; if (useWh > 0 && usableWh > 0) autonomyDays = r1(day - 1 + start / -net); }
    rows.push({ day, sunHours: sunOn(day), date: forecast?.dates[day - 1] ?? null,
      startPct: usableWh ? Math.round(start / usableWh * 100) : 0, endPct: usableWh ? Math.round(stored / usableWh * 100) : 0 });
  }
  const solarWh = sumSolar / days, netWh = sumNet / days, inWh = solarWh + system.chargeWhPerDay;
  // Not empty inside the window: with a fixed weather it is exact; with a forecast,
  // carry on at the week's average.
  if (autonomyDays === null && netWh < 0 && useWh > 0) autonomyDays = forecast ? r1(days + stored / -netWh) : r1(startWh / -netWh);
  const sustainable = useWh > 0 && netWh >= 0 && emptyDay === null;
  if (sustainable) autonomyDays = null;
  const noSunDays = useWh > 0 ? r1(startWh / useWh) : null;
  const biggest = devices.map((d) => ({ ...d, wh: d.watts * d.hours / EFFICIENCY })).sort((a, b) => b.wh - a.wh)[0] ?? null;
  const where = forecast ? `with this week's sun forecast for ${forecast.place || "your place"}` : "in this weather";
  const verdict = useWh === 0 ? "Add the devices you use." : usableWh === 0 ? "Add your battery size."
    : sustainable ? `Sustainable ${where}: solar and charging cover your daily use.`
    : autonomyDays >= days ? `Lasts about ${autonomyDays} days ${where}.`
    : `Battery runs out in about ${autonomyDays} days ${where}.`;
  return { system, devices, usableWh: Math.round(usableWh), useWhPerDay: Math.round(useWh), solarWhPerDay: Math.round(solarWh),
    inWhPerDay: Math.round(inWh), netWhPerDay: Math.round(netWh), sustainable, autonomyDays, noSunDays,
    emptyDay, days: rows, biggest: biggest && { name: biggest.name, whPerDay: Math.round(biggest.wh) }, verdict,
    sunSource: forecast ? { source: "Open-Meteo", place: forecast.place, lat: forecast.lat, lon: forecast.lon, fetchedAt: forecast.fetchedAt } : null,
    assumptions: { efficiency: EFFICIENCY, solarDerate: SOLAR_DERATE, usable: CHEMISTRY[system.chemistry].usable,
      sunHours: forecast ? "per day from the forecast" : WEATHER[system.weather].sunHours } };
}

/** Battery size from amp-hours and volts, as printed on the battery. */
export const ahToWh = (ah, volts = 12.8) => Math.round(num(ah, 0, 100000) * num(volts, 0, 1000));
