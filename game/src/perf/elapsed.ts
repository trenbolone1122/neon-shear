// Physical clocks exclusively for non-simulation measurements and I/O.
// A deadline can postpone network or upload work but cannot advance a
// pose, skip an input, consume fixed steps or grant encounter admission.
export const elapsedMs=()=>performance.now(); // kiln-allow: wall-clock deadline for actual transfer work
export const cacheEpoch=()=>Date.now(); // kiln-allow: wall-clock cache invalidation across boots
