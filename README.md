# Gravity Yard — a physics sandbox game

[![Competition](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![Rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ncanranger/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![Reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/ncanranger/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

**Build · launch · topple.** Gravity Yard is a physics sandbox that runs in a
desktop browser from static files — no build step, no network requests. It has
its own rigid-body engine (circles and oriented boxes, SAT collision,
sequential-impulse solver with friction and restitution, rod / spring / axle
joints, radial explosions), written for this game in plain JavaScript modules.

## Play

Open `game/index.html` in a desktop browser, or serve it locally:

```
node serve.ts        # then open http://localhost:8080
```

- **Free play** — a yard with a crate castle, a ramp, a rocket cart, a balloon
  cargo lift and a crane whose wrecking ball is already swinging.
- **Topple** — knock all three dummies off their tower: ram it, bomb it, or
  drop things on it.
- **Deliver** — get the gold star crate into the glowing ring: build a crane,
  a cart, or a balloon lift.
- **Gap jump** — light the cart's pusher rocket and fly it up the ramp,
  across the pit, to the flag.

## Tools and parts

Move, rod links, spring links, ignite, shove and erase; crates, planks, beams,
steel blocks, wheels, bouncers, rockets, balloons and bombs — each part costs
yard budget, and parts combine: axle wheels to a plank to make a cart, rod a
rocket behind it, hang a crate from balloons, wire bombs to chain. Gravity is
yours to bend (Earth, Moon, zero-G, heavy, reverse), everything can be blown
up with the BOOM button, and every sound is synthesized live with WebAudio —
no audio files.

## Layout

- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to the
  output directory and writes `dossier.json` (Node 22, standard library only).
- `game/` — the playable game: `index.html` plus ES modules under `src/`,
  one job each: `engine.js` (physics), `parts.js` (part factories and hooks),
  `world.js` (scenes, goals, effects), `render.js` (canvas art), `input.js`
  (tools and camera), `ui.js` (toolbar and palette), `audio.js` (synth),
  `shots.js` (the staged scenes behind the screenshots), `config.js`,
  `random.js`, `main.js` (boot and the fixed-step loop).
- `screenshots/` — real renders of the game itself, taken from the `?shot=`
  scenes listed in `shots.json`.
- `vendor/makefun-game.ts` — the make.fun dossier library, vendored unchanged.

## Hand in

```
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

MIT licensed — see `LICENSE`.
