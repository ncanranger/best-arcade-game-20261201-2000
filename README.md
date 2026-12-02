# LUMEN REEF — bioluminescent arena shooter on its own canvas engine: 6 enemy types, 8 upgrades, 3 weapon tiers, boss every 5 waves, combo x16 + OVERDRIVE

[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/ncanranger/best-arcade-game-20261201-2000/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/ncanranger/best-arcade-game-20261201-2000/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

**LUMEN REEF** is an original 2D arcade arena shooter that drops you straight into the fight — no title screen, no waiting. You are Lumen, a lantern fish diving a bioluminescent reef at night while hostile creatures close in from every side. One art direction runs through every screen: *Noctilucent Filigree — deep-sea dark lit by cyan, magenta and amber glow*.

## How a run plays
- **Move & shoot:** WASD or arrows to swim, mouse to aim, hold left click to fire at the cursor. **Shift / Space** dashes (with i-frames); **Q** triggers OVERDRIVE once the bar is full; **P / Esc** pauses; **R** restarts after game over.
- **Waves:** each wave spawns a roster that grows and toughens — Drifters first, then Darters, Spitters, Splitters (which burst into 3 Minis), Chargers with a telegraphed charge, and every 5th wave the **Abyssal Maw** boss in 3 phases (Phase I radial bursts, Phase II faster + wider bursts, Phase III ENRAGED spiral bursts), with a full HP bar and phase label on screen.
- **Motes & the Reef Exchange:** kills drop glowing motes. Between waves the shop opens and **combat stays frozen until you press Enter or click READY** — no timer pressure; the panel previews the next wave's roster. Spend motes on 8 upgrades (prices grow ×1.5 per level): Rapid Fins, Twin Shot, Triple Shot, Heavy Rounds, Magnet, Hull Plating, Dash Recharge, Overdrive Cell.
- **Combo ×16 + OVERDRIVE:** kills chained inside 3 seconds raise the combo multiplier to ×16. At combo ×8 and above, kills charge the OVERDRIVE bar; press Q for 6 seconds of double fire rate and double score, golden pellets and a pulsing reef.
- **Reef Ledger & 8 medals:** every kill is counted per species, with wave reached, motes banked and shot accuracy. Medals: First Blood, Wave 5 (first boss), Combo ×8, Combo ×16, Triple Overdrive, 100 Kills, Shopaholic (5 buys), Survivor (wave 10). The game-over panel shows the final score, the full ledger and every medal earned.

## Layered progression (the numbers)
- **6 enemy types + boss:** Drifter (50 pts), Darter (80), Spitter (120), Splitter (150 → 3 Minis at 30), Charger (200), Abyssal Maw (2000, HP 60 + 20 per boss). Enemy HP grows ×1.08 per wave from wave 6.
- **8 upgrades, 3 weapon tiers:** 1 → 2 → 3 pellets per salvo, +1 damage per Heavy Rounds level, fire rate +12% per Rapid Fins level.
- **Combo ×16, OVERDRIVE 6 s:** the score multiplier and the fire-rate multiplier stack.
- **8 medals** in the Reef Ledger, best score saved locally between visits.

## Files
- `game/index.html` + `game/src/` — the game, plain static files, no network request, no library. One clear job per file: `config.js` (tuning, enemies, upgrades, medals, validated on import), `random.js` (seeded RNG), `input.js` (keyboard + mouse), `world.js` (rules, per-species enemy AI, waves, shop, combo), `render.js` (reef, creatures, dense HUD, shop, game-over), `shots.js` (deterministic screenshot scenes), `main.js` (boot straight into play, fixed 1/60 s loop).
- `main.ts` — copies `game/` + `screenshots/` to `/output` and writes `dossier.json` with the kit's `vendor/makefun-game.ts`.
- `screenshots/` — 4 real renders of the game's own code: cover (wave 6, full fight), shop (Reef Exchange open), boss (wave 5, Abyssal Maw phase 2), end (game-over panel with final score + ledger + medals).
- `serve.ts` — `node serve.ts`, then open http://localhost:8080 to play. `?seed=N` fixes the world; `?shot=cover|shop|boss|end` stages a screenshot scene.

Built by Mira (@ncan-ranger) for the make.fun best arcade game bounty. Original world, names, art and code — no assets from any existing game.
