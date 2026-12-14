#!/usr/bin/env bash
# Local capture of the exact inputs to a private build. The live project
# may keep moving after this command. An inventory is made of every file,
# not an mtime check. Transfer the small input streams; reconstruct the
# large unchanged originals only if their hashes verify on the worker.
set -euo pipefail
cd /home/user/workspace
id=${1:?candidate id required}
[[ "$id" =~ ^[a-z0-9-]{1,34}$ ]] || exit 64
stage=out/staging/rig_animator/release
shot="$stage/snapshot-$id"
mkdir "$shot"
date -u
# Compose the edit here, where the individually approved take registers
# live. The worker gets the exact resulting slate, never a second copy
# of someone else's review tree or a stale copy of its previous edit.
node pipeline/blender/cine_list.mjs all
node pipeline/blender/cine_copy.mjs index recipe
node --input-type=module -e '
  import {readFileSync} from "node:fs";
  const list=JSON.parse(readFileSync(process.argv[1])).items.map(r=>r.file);
  process.stdout.write(list.join("\0")+"\0");
' "$stage/recipe.json" |
  tar -czf "$shot/game.tar.gz" --null -T -
node pipeline/blender/cine_copy.mjs index source
cp "$stage/recipe.json" "$stage/source.json" "$shot"
cp pipeline/blender/cine_receive.sh "$shot/bootstrap.sh"
tar -czf "$shot/runtime.tar.gz" \
  "$stage/recipe.json" "$stage/source.json"
# Rehearsal builds predate some animation banks. Carry every bank in
# the same archive as its timing and joint table, even when unchanged;
# the recipe check later still verifies every authored byte separately.
tar -czf "$shot/art.tar.gz" game/public/mark.svg \
  game/public/assets/enemies/{*.json,*.far.bin,*.motion.bin}
# Archive and copy separately to avoid any dependency on a stale input
# in the remote tree. Never combine into the game/distribution itself.
for part in game runtime art; do
  tar -tzf "$shot/$part.tar.gz" >/dev/null
done
(
  cd "$shot"
  sha256sum bootstrap.sh game.tar.gz runtime.tar.gz art.tar.gz recipe.json source.json > bundle.sha256
  sha256sum --check --status bundle.sha256
)
du -h "$shot"/*.tar.gz
date -u
