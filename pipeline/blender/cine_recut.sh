#!/usr/bin/env bash
# Optional, explicitly approved medium/low presentation settings only.
# Activate the new clean snapshot with its own bootstrap.sh first. Keep
# the complete accepted release available to roll back at every stage.
set -euo pipefail
cd /workspace/rig
[[ $# == 2 ]] || { printf 'Need an immutable release and a new candidate ID.\n'; exit 64; }
base=$1
id=$2
[[ "$base" != "$id" && "$base" =~ ^[a-z0-9-]{1,34}$ && "$id" =~ ^[a-z0-9-]{1,34}$ ]] || exit 64
stage="$PWD/out/staging/rig_animator/release"
proof="$PWD/out/progress/rig_animator/wiring"
evidence="$proof/$id"
private="$stage/$id"
[[ ! -e "$evidence" && ! -e "$private" && -f "$stage/$base/master.json" ]] || exit 73
mkdir "$evidence" "$private"
date -u
node pipeline/blender/cine_copy.mjs compare recipe
node pipeline/blender/cine_copy.mjs compare source
cp "$stage"/{recipe,source}.json "$private/"
cp "$stage"/{recipe,source}.json "$proof"/{recipe,source}-verified.json "$evidence/"
node pipeline/blender/cine_delta.mjs "$base" "$id"
(
  cd game
  npx kiln pack "dist-$id" --verify --json > "$evidence/parts.json"
  npx kiln audit "dist-$id" --strict --json > "$evidence/audit.json"
)
# Do not point the camera or the player at an unaudited directory.
mv game/dist "$private/before-release"
mv "game/dist-$id" game/dist
node --expose-gc pipeline/blender/cine_seal.mjs low all "$id"
node pipeline/blender/cine_copy.mjs index master
node --input-type=module -e '
  import {readFileSync} from "node:fs";
  const read=path=>JSON.parse(readFileSync(path,"utf8"));
  const a=read(process.argv[1]),b=read(process.argv[2]);
  if(a.digest!==b.output||a.files!==b.files||a.bytes!==b.bytes||a.taggedParts!==b.physicalParts)
    throw Error("Replacement identity changed at activation");
' "$stage/master.json" "$evidence/reuse.json"
cp "$stage/master.json" "$private/"
cp "$stage/master.json" "$evidence/"
date -u
