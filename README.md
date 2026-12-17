# GameTestDev

A test bed for developing character physics. It starts from the open-world character template
(milestone 1): one skeleton and two bodies (female and male), every person made from a seed, shown
on a plain with a height ruler and a crowd walking around. Built with three.js, TypeScript and Vite.

The plan for the physics, and the research behind it, are in [`docs/PLAN.md`](docs/PLAN.md) and
[`docs/RESEARCH.md`](docs/RESEARCH.md).

## The character template

Every person is made from a seed: height (1.55 to 1.95 m), build, muscle, shoulders, legs, arms,
head size, skin tone and clothes. Mass comes from height and build, ready for the physics in
milestone 2.

The page is a plain area with a height ruler, a person in the middle you can edit with the panel,
and a crowd walking around. Click anyone to see and change them; "Line up by height" puts the crowd
in a row. The panel can also play any animation clip and slow time down.

## Running it

Needs Node 20.19 or later.

```bash
npm install
```

```bash
npm run dev
```

Then open <http://localhost:5181>.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 5181 |
| `npm test` | Unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Typecheck and build into `dist/` |
| `npm run check` | Typecheck, tests and build |
| `npm run characters -- <folder>` | Rebuild the character files from the Quaternius packs (see [`ASSETS.md`](ASSETS.md)) |

## Layout

| Path | What's in it |
| --- | --- |
| `src/main.ts` | The scene: renderer, camera, the person in the middle, the crowd, picking and the loop |
| `src/character/` | Loading the bodies and clips (`assets.ts`), the seeded body parameters and mass (`params.ts`), body shapes (`bodyShapes.ts`), clothes (`outfit.ts`) and `Character`, which puts them together |
| `src/crowd/Crowd.ts` | The walking crowd and the line-up |
| `src/world/plain.ts` | The ground, the height ruler, sky and lights |
| `src/ui/panel.ts` | The side panel for editing the chosen person |
| `tests/` | Tests for the body parameters |
| `tools/build-characters.mjs` | Builds `public/assets/characters/` from the source packs |
| `public/assets/characters/` | The two bodies and the animation clips (CC0, see [`ASSETS.md`](ASSETS.md)) |

Copied from `games/open-world` in [she1bys/J-web](https://github.com/she1bys/J-web) and made to
run on its own.
