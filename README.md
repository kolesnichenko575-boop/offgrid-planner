# Off-Grid Planner

How many days will a camper van, boat or off-grid cabin battery last with the solar you have? Off-Grid Planner works it out day by day in plain, tested code in your browser. Your numbers stay in the browser, and the page works offline once opened.

It is an open agentic website. Its assistant fills the page in from what you write, in any language, and explains the result. The numbers always come from the page's code (`js/core.js`). Every change the assistant makes can be undone with one tap. With your OK on a consent card, the assistant can ask two partner sites on other origins:

- [Svitlo Planner](https://kolesnichenko575-boop.github.io/svitlo-planner/), for how long one battery runs one load for a single night or outage.
- [Power Corner](https://power-corner.mddatatools.com/), a demo shop, for portable power stations to add.

Other sites can call its read-only actions (`estimate_days`, `typical_loads`) through `bridge/action-bridge.html`.

How it's worked out: usable battery = capacity × 90 % (LiFePO4) or 50 % (lead-acid). Daily use = Σ watts × hours ÷ 0.9. Solar = panel W × peak sun hours × 0.75. Each day: stored + solar + charging − use, clamped between empty and full. For your place's sun hours, see [PVGIS](https://re.jrc.ec.europa.eu/pvg_tools/en/).

Made in Odesa, Ukraine, by the author of Svitlo Planner. Tests: `node --test tests/*.test.mjs`. Network: `offgrid_planner.hocon` → `offgrid_planner.network.json`.

MIT. The browser runtime in `runtime/` is Cognizant AI Lab's nsdeploy runtime under Apache 2.0.
