# NEON SHEAR

First-person cyberpunk slasher that runs in the browser. Three.js 0.187 with a WebGPU renderer and a WebGL2 fallback, Rapier physics, and the Kiln engine (vendored in `game/vendor`).

One linear run through 104 streamed sections and 14 arenas with 69 enemies of six types. Enemies are built from parts and break where the blade lands. Wall-run, surf, dash, grapple, parry, katana inspect.

## Status: not performance optimised

This is release candidate 2. It is feature complete and tested, but frame rate has not been optimised yet.

Measured at 1920x1080 on an NVIDIA RTX A4500 (20 GB) with an AMD EPYC 7352, Chrome 156, WebGPU, real-time run over a 23-leg route:

| Preset | GPU time per frame | CPU time per frame | Peak GPU memory |
|---|---|---|---|
| High | 30.1 ms | about 25 ms | about 5.2 GB |

That is about 30 frames per second on that card. Expect lower on laptop GPUs. A GPU with at least 6 GB of memory is needed. The Medium and Low presets lower memory and shading cost but submit the same geometry.

Most of the cost is geometry: about 32 million triangles are submitted per frame across the main view, the floor reflection and three shadow passes, and the first-person arms and katana alone are 6.2 million triangles.

## Play the prebuilt game

`dist/` is a complete static build (200 files, about 1.04 GB). Serve it with any static file server and open it in a recent Chrome or Edge:

```
python3 -m http.server --directory dist 8080
```

Then open http://localhost:8080/. The first load downloads between about 610 MB and 790 MB depending on the preset.

## Repository layout

| Path | Contents |
|---|---|
| `game/src` | Game source (TypeScript) |
| `game/test` | Tests (Vitest) |
| `game/public/assets` | Source assets: enemy and first-person meshes, textures, motion data |
| `game/vendor` | Kiln engine package used by the build |
| `pipeline/` | Capture, packaging and performance scripts used for the release |
| `refs/kiln/cli` | Kiln command line files used by the pipeline |
| `out/staging` | Release recipe and route data referenced by the pipeline |
| `dist/` | Prebuilt static game |
| `tools/` | Helper to restore the source assets that are stored in parts |

## Working from source

Source assets larger than 30 MB (the first-person arms and katana, the inspect room and the six full-detail enemy meshes) are stored in 24 MB parts because of upload limits. Join them first:

```
node tools/join-assets.mjs
```

This rebuilds each file listed in `tools/large-assets.json` next to its parts and checks its SHA-256.

The package scripts in `game/` are `npm run dev`, `npm run build`, `npm run check` and `npm test`. The release in `dist/` was produced with the additional packaging scripts in `pipeline/`. A build from a fresh clone of this repository has not been re-verified.
