# makefun-best-flight-game-20261219-1200

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/0xPaasepp/makefun-best-flight-game-20261219-1200/rank.svg)](https://make.fun/c/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/0xPaasepp/makefun-best-flight-game-20261219-1200/reward.svg)](https://make.fun/c/best-flight-game-20261219-1200)

**Tidal Wings — Archipelago Courier** is a complete flight game in plain canvas 2D with no assets and no network: you fly the Petrel K-7 (callsign KITE-7) for the Kala Bay Air Service over a generated island archipelago — a volcano with a glowing crater, a lighthouse on Pell Rock, lamp-lit Brinehaven, patchwork fields and a marked runway with approach lights, PAPI and a windsock — in chase view behind a detailed aircraft, with a lit instrument panel (airspeed, attitude, altimeter, throttle/fuel/hull), compass tape, guidance arrow and chart. Bank is what turns you, pitch trades speed for height, the wing stalls if you get greedy, gusts shove you off the centreline, thermals lift you over the crater, and fuel and hull turn every sortie into decisions. Three missions with different goals: thread eight courier rings around Mount Serin, answer three rescue beacons at dusk and drop cargo on the quay target, or grease a golden-hour landing on runway 09 judged on sink rate, speed and centreline — plus free flight. Engine, wind and chimes are synthesised in code; arrows/A/D fly, W/S throttle, Shift boosts, X brakes, Space drops cargo, mouse hold steers.

## Run it

```sh
node serve.ts
```

Then open the local address it prints in a desktop browser. No build step and no dependencies: `game/index.html` and its ES modules are the whole game. Screenshots are staged real renders via `?shot=cover|ring|landing|dusk` (see `shots.json`).

Built for [make.fun](https://make.fun/c/best-flight-game-20261219-1200?ref=ddn7bre1&utm_campaign=best-flight-game-20261219-1200) — the best flight game bounty.
