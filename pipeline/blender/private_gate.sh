#!/usr/bin/env bash
# Keep real-time benches and capture duties completely exclusive. No
# PID search, administrator action or deletion of anyone else's lease.
set -eu
cd /workspace/rig
seat=/workspace/.gpu_bench.lock
if ! mkdir "$seat" 2>/dev/null; then
  printf 'GPU seat in use; did not launch.\n'
  exit 75
fi
release() {
  trap - EXIT HUP INT TERM
  if [ "$(head -1 "$seat/owner" 2>/dev/null || true)" = rig_animator ]; then
    rm -f "$seat/owner"
    rmdir "$seat"
  fi
  date -u
}
trap release EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
printf 'rig_animator\n' > "$seat/owner"
date -u
case "$1" in
  rehearsal)
    # Only the separate laboratory copy can run this preflight. A
    # candidate cannot substitute a trial for any clock or optical gate.
    lab=out/staging/rig_animator/release/lab-frame01
    [ "$#" = 1 ] && [ "$0" = "$lab/pipeline/blender/private_gate.sh" ] || exit 64
    (
      cd "$lab"
      export UV_THREADPOOL_SIZE=2 OMP_NUM_THREADS=2 VIPS_CONCURRENCY=1
      exec nice -n 15 timeout --signal=TERM --kill-after=4s 285s bash run.sh rehearse
    )
    ;;
  boundary) nice -n 15 node pipeline/blender/frame_boundary.mjs "$2";;
  district)
    if [ "${3-}" = stock ]; then
      [ "$#" = 3 ] || exit 64
      nice -n 15 node pipeline/blender/district_stock.mjs "$2"
    else
      shift
      nice -n 15 node pipeline/blender/run_district.mjs "$@"
    fi
    ;;
  inputs) nice -n 15 node pipeline/blender/live_input.mjs "$2";;
  film) shift; nice -n 15 node pipeline/blender/foley_replay.mjs "$@";;
  demo) shift; nice -n 15 node pipeline/blender/cine_capture.mjs "$@";;
  plates) shift; nice -n 15 node pipeline/blender/cine_plates.mjs "$@";;
  review) nice -n 15 node pipeline/blender/cine_inspect.mjs "$2";;
  eyes) shift; nice -n 15 node pipeline/blender/cine_eyes.mjs "$@";;
  models) nice -n 15 node pipeline/blender/cine_hero.mjs "$2";;
  fit) shift; nice -n 15 node pipeline/blender/cine_fit.mjs "$@";;
  match) shift; nice -n 15 node pipeline/blender/cine_match.mjs "$@";;
  probe|shoot)
    case "${2-}" in
      ""|*[!a-zA-Z0-9-]*) printf 'Bad evidence directory\n'; exit 64;;
    esac
    report="$PWD/out/progress/rig_animator/$2"
    mkdir "$report"
    nice -n 15 node pipeline/blender/cine_stamp.mjs begin "$1" "$2"
    cd game
    if [ "$1" = probe ]; then
      nice -n 15 npx kiln probe --gpu vulkan --json > "$report/probe.json"
    else
      nice -n 15 npx kiln shoot --gpu vulkan --out "$report/frames" --json > "$report/shoot.json"
    fi
    cd /workspace/rig
    nice -n 15 node pipeline/blender/cine_stamp.mjs end "$1" "$2"
    ;;
  *) printf 'Unknown cue\n'; exit 64;;
esac
