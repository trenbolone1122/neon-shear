#!/usr/bin/env bash
# Worker-side activation of a local snapshot. All prior build inputs and
# generated outputs remain intact; only these private build paths change.
# Invoke the new copy shipped inside the incoming snapshot, for example
# bash out/staging/rig_animator/release/snapshot-rc1/bootstrap.sh rc1
set -euo pipefail
cd /workspace/rig
id=${1:?candidate id required}
[[ "$id" =~ ^[a-z0-9-]{1,34}$ ]] || exit 64
stage=out/staging/rig_animator/release
incoming="$stage/snapshot-$id"
past="$stage/previous-$id"
date -u
(cd "$incoming" && sha256sum --check --status bundle.sha256)
for part in game art runtime; do tar -tzf "$incoming/$part.tar.gz" >/dev/null; done
for name in game game/node_modules game/public game/dist refs/kiln/cli \
    pipeline pipeline/blender/node_modules; do
  [[ -d "$name" && ! -L "$name" ]] || { printf 'Unusable private path: %s\n' "$name"; exit 74; }
done
mkdir "$past"
# Keep the old trees intact except for installed dependencies, the
# separately audited public payload and dist. Quarantining the whole
# tree also excludes legacy configs, scripts and alternative entries
# not known to the current release. Bootstrapping outside pipeline/
# lets us move that entire directory safely in the same transaction.
mv game "$past/game"
mv pipeline "$past/pipeline"
mv refs/kiln/cli "$past/cli"
mkdir -p game pipeline/blender
for name in node_modules public dist; do
  mv "$past/game/$name" "game/$name"
done
mv "$past/pipeline/blender/node_modules" pipeline/blender/node_modules
for cache in .vite .vite-temp .cache; do
  if [[ -e "game/node_modules/$cache" ]]; then
    mv "game/node_modules/$cache" "$past/$cache"
  fi
done
for file in out/staging/rig_animator/{route/card,slates/all}.json "$stage"/{source,recipe}.json; do
  if [[ -f "$file" ]]; then mv "$file" "$past/"; fi
done
tar -xzf "$incoming/game.tar.gz"
tar -xzf "$incoming/art.tar.gz"
tar -xzf "$incoming/runtime.tar.gz"
cmp -s "$incoming/bootstrap.sh" pipeline/blender/cine_receive.sh
for kind in recipe source; do cmp -s "$incoming/$kind.json" "$stage/$kind.json"; done
node pipeline/blender/cine_copy.mjs compare recipe
# The cache may not be co-located with the browser image. Extract just
# the vendored engine to avoid pruning a peer such as Playwright. Check
# the archive integrity and actual peer versions before starting Vite.
pin=$(node --input-type=module -e '
  import {readFileSync} from "node:fs";
  import {createHash} from "node:crypto";
  const json=f=>JSON.parse(readFileSync(f,"utf8"));
  const locks=json("game/package-lock.json").packages;
  for(const p of ["three","vite","typescript","@dimforge/rapier3d-compat"]) {
    if(json("game/node_modules/"+p+"/package.json").version!==locks["node_modules/"+p].version)
      throw Error("Dependency drift: "+p);
  }
  const tools=json("pipeline/blender/package-lock.json").packages;
  for(const p of ["sharp"]) {
    if(json("pipeline/blender/node_modules/"+p+"/package.json").version!==tools["node_modules/"+p].version)
      throw Error("Capture dependency drift: "+p);
  }
  const lock=locks["node_modules/kiln-engine"];
  const tgz=lock.resolved.replace(/^file:/,"");
  if(!/^vendor\/kiln-engine-[0-9.]+\.tgz$/.test(tgz))throw Error("Not a local engine pin");
  const data=readFileSync("game/"+tgz);
  if("sha512-"+createHash("sha512").update(data).digest("base64")!==lock.integrity)
    throw Error("Engine checksum mismatch");
  process.stdout.write("game/"+tgz);
')
mv game/node_modules/kiln-engine "$past/installed"
mkdir game/node_modules/kiln-engine
tar -xzf "$pin" --strip-components=1 -C game/node_modules/kiln-engine
# npm's normal bin-link step grants +x to the declared executable.
# The packed CLI is a regular 0644 source file in the signed archive.
chmod 755 game/node_modules/kiln-engine/cli/kiln.mjs
test -x game/node_modules/.bin/kiln
node pipeline/blender/cine_copy.mjs reuse source
node pipeline/blender/cine_copy.mjs compare source
date -u
