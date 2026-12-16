# Off-Grid Planner

How many days will a camper van, boat or off-grid cabin battery last with the solar you have? Off-Grid Planner works it out day by day in plain, tested code in your browser. Your numbers stay in the browser, and the page works offline once opened.

It is an open agentic website. Its assistant fills the page in from what you write, in any language, and explains the result. The numbers always come from the page's code (`js/core.js`). Every change the assistant makes can be undone with one tap. With your OK on a consent card, the assistant can ask two partner sites on other origins:

- [Svitlo Planner](https://kolesnichenko575-boop.github.io/svitlo-planner/), for how long one battery runs one load for a single night or outage.
- [Power Corner](https://power-corner.mddatatools.com/), a demo shop, for portable power stations to add.

Other sites can call its read-only actions (`estimate_days`, `typical_loads`) through `bridge/action-bridge.html`.

How it's worked out: usable battery = capacity × 90 % (LiFePO4) or 50 % (lead-acid). Daily use = Σ watts × hours ÷ 0.9. Solar = panel W × peak sun hours × 0.75. Each day: stored + solar + charging − use, clamped between empty and full. With "7-day forecast", each day uses its own peak sun hours from [Open-Meteo](https://open-meteo.com/) (daily shortwave radiation on flat ground, MJ/m² ÷ 3.6; only the place name and a position rounded to 0.1° leave the browser). For long-term averages, see [PVGIS](https://re.jrc.ec.europa.eu/pvg_tools/en/).

### Where the numbers come from (checked 16 Dec 2026)
- 90 % usable for LiFePO4, 50 % for lead-acid: [Victron Energy, lithium-ion vs lead-acid](https://www.victronenergy.com/knowledge-articles/2015/3/30/batteries-lithium-ion-vs-agm) gives a safe depth of discharge of 50 % for lead-acid and up to 98 % (80 % preferred) for lithium.
- 75 % of panel output reaches the battery: more cautious than the 14 % default losses in [NREL PVWatts](https://www.nrel.gov/docs/fy14osti/62641.pdf), because van and boat panels lie flat and run hot.
- Typical device watts are labelled typical on the page; the assistant says so when it uses one.

### A real case
The author's flat in Odesa rides out DTEK power cuts on a 5.12 kWh LiFePO4 battery and a 6 kW inverter. A usual day has about 4 hours without power, and the battery gives 2.5–3 kWh in that time (owner's figures, not a logged test). Set to 5,120 Wh LiFePO4 and no sun, the planner counts 4,608 Wh usable: one such outage leaves 1.6–2.1 kWh.

### Partner answers are checked by code
When a partner site answers, `js/verify.js` reads the runtime's trace of that call. Svitlo Planner's runtime is worked out again here with its published formula; every other number with a unit must be in our question or in the partner's tool inputs or results, with the same unit. The chat shows ✓ checked, ◐ partly checked or ✗ does not match.

Made in Odesa, Ukraine, by the author of Svitlo Planner. Tests: `node --test tests/*.test.mjs`. Network: `offgrid_planner.hocon` → `offgrid_planner.network.json`.

MIT. The browser runtime in `runtime/` is Cognizant AI Lab's nsdeploy runtime under Apache 2.0.
