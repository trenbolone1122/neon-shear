# NEON SHEAR

First-person cyberpunk slasher that runs in the browser. Three.js 0.187 with a WebGPU renderer and a WebGL2 fallback, Rapier physics, and the Kiln engine (vendored in `game/vendor`).

One linear run through 104 streamed sections and 14 arenas with 69 enemies of six types. Enemies are built from parts and break where the blade lands. Wall-run, surf, dash, grapple, parry, katana inspect.

## Status: release candidate 3, optimised

This is the optimised build. It replaces release candidate 2, which was published here as not performance optimised. The picture is unchanged by the optimisation work: the optimised renderer was compared against the unoptimised one on 19 fixed cameras at High and at Ultra and every pixel matched (0 of 39,398,400 changed at each preset) when both draw the full arms mesh. The shipped build additionally swaps the arms and katana to a lighter mesh during play; that swap was reviewed in stills and in motion but is not pixel identical.

Measured at 1920x1080 on an NVIDIA RTX A4500 (20 GB) with an AMD EPYC 7352, Chrome 156, WebGPU, real-time run over the same 23-leg route. GPU time comes from GPU timestamp queries and CPU time from the main thread clock; these are not measurements at a physical display.

| Build and preset | GPU time per frame | CPU time per frame | Peak GPU memory |
|---|---|---|---|
| Candidate 2, High | 30.1 ms | 25.5 ms | 5,167 MiB |
| Candidate 3 stack, High (see note) | 17.2 ms | 19.9 ms | 4,632 MiB |

Note: the candidate 3 row was measured on the same optimisation stack immediately before the rebuilt cherry trees were merged. Timing of this exact build, including the Medium preset and presented frame intervals, is being re-measured and this section will be updated. Medium measured 12.4 ms of GPU time on the stack before the CPU upload work.

The server CPU used for these runs is slow per core, so CPU time, not GPU time, limits the frame rate on that machine. Laptop GPUs will be slower than the A4500. A GPU with at least 6 GB of memory is needed for High.

What changed since candidate 2:

- A depth pre-pass for the main view and the floor reflection, so hidden surfaces are no longer shaded.
- Per-view culling of streamed district geometry in the main, reflection and shadow passes.
- Shared material and texture tables, fewer uniform uploads, a start-up warm-up, and reuse of spot shadow maps that did not change.
- During play the first-person arms and katana use a 1.6 million triangle mesh baked from the full 6.2 million triangle mesh. The full mesh is still used for the katana inspect views.
- Per-frame instance data is uploaded in consolidated batches, and the texture transcoder is fetched once instead of twice.
- The cherry trees were rebuilt from photographs of Somei Yoshino cherries: five-petal flowers in clusters, buds, bark with lenticels, falling and settled petals.

Known issues:

- Final timing and smoothness acceptance of this exact build is still in progress.
- Occasional long frames occur. The worst frame interval in an instrumented High run was 267 ms.
- Intermittent stalls can occur in the first minute after loading, inside the browser GPU process. The cause has not been identified. Candidate 2 showed the same behaviour.

## Play the prebuilt game

`dist/` is a complete static build (209 files, about 1.10 GB). Serve it with any static file server and open it in a recent Chrome or Edge:

```
python3 -m http.server --directory dist 8080
```

Then open http://localhost:8080/. The first load downloads several hundred megabytes, depending on the preset.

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

The package scripts in `game/` are `npm run dev`, `npm run build`, `npm run check` and `npm test`. A normal build uses the 1.6 million triangle arms during play; setting `VITE_SHEAR_FIT=master` builds the variant that keeps the full mesh at all times. The release in `dist/` was produced with the additional packaging scripts in `pipeline/`. A build from a fresh clone of this repository has not been re-verified.
