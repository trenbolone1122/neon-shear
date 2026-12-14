# NEON SHEAR

First-person cyberpunk slasher that runs in the browser. Three.js 0.187 with a WebGPU renderer and a WebGL2 fallback, Rapier physics, and the Kiln engine (vendored in `game/vendor`).

One linear run through 104 streamed sections and 14 arenas with 69 enemies of six types. Enemies are built from parts and break where the blade lands. Wall-run, surf, dash, grapple, parry, katana inspect.

## Status: release candidate 3, optimised

This is the optimised build. It replaces release candidate 2, which was published here as not performance optimised. The picture is unchanged by the optimisation work: the optimised renderer was compared against the unoptimised one on 19 fixed cameras at High and at Ultra and every pixel matched (0 of 39,398,400 changed at each preset) when both draw the full arms mesh. At Ultra the shipped build is pixel identical. At High and Medium the shipped build swaps the arms and katana to a lighter mesh during play; that swap was reviewed in stills and in motion and changes 1.58 percent of the pixels on the same cameras at High, on and around the arms.

Measured at 1920x1080 on an NVIDIA RTX A4500 (20 GB) with an AMD EPYC 7352, Chrome 156, WebGPU, real-time run over the same 23-leg route. GPU time comes from GPU timestamp queries and CPU time from the main thread clock; these are not measurements at a physical display.

| Build and preset | GPU time per frame | CPU time per frame | Peak GPU memory |
|---|---|---|---|
| Candidate 2, High | 30.1 ms | 25.5 ms | 5,167 MiB |
| Candidate 3, High | 17.3 ms | 19.5 ms | 4,431 MiB |
| Candidate 3, Medium | 12.6 ms | 18.0 ms | 4,085 MiB |

Frames presented by the game in those instrumented, headless runs: High averaged 35.1 frames per second (frame interval median 33.3 ms, 95th percentile 33.4 ms, 99th percentile 50.0 ms, worst 66.7 ms). Medium averaged 40.4 frames per second (median 16.7 ms, 95th percentile 33.4 ms, 99th percentile 50.0 ms, worst 66.8 ms). A frame that takes longer than 16.7 ms waits for the next 60 Hz refresh, which is why the median at High sits at 33.3 ms. The unmodified release without any profiling, started as early as the title screen allows, presented 35.3 frames per second at High, 34.4 at Ultra and 43.9 at Medium over the same route.

On that machine CPU time per frame is higher than GPU time per frame at both presets, so the CPU sets the pace there. Laptop GPUs will be slower than the A4500. A GPU with at least 6 GB of memory is needed.

What changed since candidate 2:

- A depth pre-pass for the main view and the floor reflection, so hidden surfaces are no longer shaded.
- Per-view culling of streamed district geometry in the main, reflection and shadow passes.
- Shared material and texture tables, fewer uniform uploads, a start-up warm-up, and reuse of spot shadow maps that did not change.
- During play the first-person arms and katana use a 1.6 million triangle mesh baked from the full 6.2 million triangle mesh. The full mesh is still used for the katana inspect views.
- Per-frame instance data is uploaded in consolidated batches, and the texture transcoder is fetched once instead of twice.
- The cherry trees were rebuilt from photographs of Somei Yoshino cherries: five-petal flowers in clusters, buds, bark with lenticels, falling and settled petals.

Known issues:

- No frame rate is guaranteed. On the test machine the game presented about 35 frames per second at High and Ultra and 40 to 44 at Medium. No laptop and no physical display were tested.
- Loading is long. On the test machine the title screen appeared after about 60 seconds, Start became available after about 66 to 69 seconds, and the last enemy meshes finished uploading after about 93 to 96 seconds.
- Around the moment Start is pressed there are frame gaps of up to about 158 ms.
- After the first second of play, the High and Ultra test runs had no frame gap of 100 ms or more (worst 78 ms). One Medium run had a single hitch during the first fight (gaps of 167 ms and 133 ms on two adjoining frames).
- Outside Ultra, the lighter arms and katana mesh used during play is not pixel identical to the full mesh.
- The WebGL2 fallback renderer, running embedded inside another page, and the dedicated input, audio and preferences tests were checked on candidate 2 but were not re-run on this build.

## Play the prebuilt game

`dist/` is a complete static build (209 files, about 1.10 GB). Serve it with any static file server and open it in a recent Chrome or Edge:

```
python3 -m http.server --directory dist 8080
```

Then open http://localhost:8080/. The first load downloads about 725 MB at Medium, about 801 MB at Ultra and about 876 MB at High.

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
