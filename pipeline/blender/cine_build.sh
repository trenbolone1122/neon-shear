#!/usr/bin/env bash
# On the capture worker in tmux, after the coordinated release checks:
#   nice -n 15 bash pipeline/blender/cine_build.sh low all <candidate-id>
# Only the candidate cleared by the producer becomes the master. Build
# it once: accepted game and recording are the same physical release.
set -euo pipefail
cd /workspace/rig
[[ $# == 3 ]] || { printf 'Require a tier, a mesh set and an evidence ID.\n'; exit 64; }
tier=$1
actors=$2
id=$3
[[ "$id" =~ ^[a-z0-9-]{1,34}$ ]] || exit 64
case "$tier" in low|medium|high|ultra) ;; *) exit 64 ;; esac
case "$actors" in all|actors|original) ;; *) exit 64 ;; esac
evidence="$PWD/out/progress/rig_animator/wiring/$id"
stage="$PWD/out/staging/rig_animator/release"
private="$stage/$id"
work="/workspace/perf/lossless"
if [[ -e "$evidence" || -e "$private" || -e "game/dist-$id" || -e "game/dist-$id.assembling" ]]; then
  printf 'A release with that ID was already attempted. Preserve its record.\n'
  exit 73
fi
mkdir -p "$evidence" "$private"
date -u
node pipeline/blender/cine_copy.mjs compare recipe
node pipeline/blender/cine_copy.mjs compare source
cp "$stage/recipe.json" "$stage/source.json" "$private/"
cp "$stage"/{recipe,source}.json "$evidence/.."/{recipe,source}-verified.json "$evidence/"
# Keep the historical fixture and its evidence intact. Vite will create
# an entirely new, empty dist instead of overwriting prior data.
if [[ -d game/dist ]]; then
  mv game/dist "$private/before-release"
fi
(
  cd game
  # Do not substitute an older installed CLI. No registry access.
  node --input-type=module -e '
    import {readFileSync} from "node:fs";
    import {createHash} from "node:crypto";
    const json=f=>JSON.parse(readFileSync(f));
    const pin=json("package-lock.json").packages["node_modules/kiln-engine"];
    const installed=json("node_modules/kiln-engine/package.json");
    const data=readFileSync(pin.resolved.replace(/^file:/,""));
    const checksum="sha512-"+createHash("sha512").update(data).digest("base64");
    if(installed.version!==pin.version||pin.integrity!==checksum)
      throw Error("Use the vendored Kiln package from the verified recipe");
    console.log("Kiln",installed.version,"local package verified");
  '
  npx kiln build --json > "$evidence/build.json"
  node ../pipeline/perf/content.mjs "$PWD/dist" > "$evidence/content.log"
  date -u
  node --expose-gc ../pipeline/perf/pack.mjs "$PWD/dist" "$PWD/dist-$id" "$work" \
    "$evidence/package.json" "$tier" "$actors"
  # Only switch after the packer has independently verified every row
  # and atomically committed its fresh, complete sibling directory.
  mv dist "$private/sealed-source"
  mv "dist-$id" dist
  npx kiln pack --verify --json > "$evidence/parts.json"
  npx kiln audit --strict --json > "$evidence/audit.json"
)
node --expose-gc pipeline/blender/cine_seal.mjs "$tier" "$actors" "$id"
node pipeline/blender/cine_copy.mjs index master
cp "$stage/master.json" "$private/master.json"
cp "$stage/master.json" "$evidence/"
date -u
