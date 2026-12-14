// Argument parsing with no dependencies. Flags are `--name value`, `--name=value` or bare
// `--name` for booleans; everything after `--` is passed through untouched.

export function parseArgs(argv, spec = {}) {
  const flags = {};
  const rest = [];
  let passthrough = [];
  const bools = new Set(spec.bools ?? []);
  const alias = spec.alias ?? {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') {
      passthrough = argv.slice(i + 1);
      break;
    }
    if (a.startsWith('--') || (a.startsWith('-') && a.length === 2 && alias[a.slice(1)])) {
      let name = a.startsWith('--') ? a.slice(2) : alias[a.slice(1)];
      let value;
      const eq = name.indexOf('=');
      if (eq >= 0) {
        value = name.slice(eq + 1);
        name = name.slice(0, eq);
      }
      if (name.startsWith('no-') && bools.has(name.slice(3))) {
        flags[name.slice(3)] = false;
        continue;
      }
      if (value === undefined) {
        if (bools.has(name) || i + 1 >= argv.length || argv[i + 1].startsWith('--')) value = true;
        else value = argv[++i];
      }
      if (flags[name] !== undefined && spec.multi?.includes(name)) flags[name] = [].concat(flags[name], value);
      else flags[name] = spec.multi?.includes(name) ? [value] : value;
    } else rest.push(a);
  }
  return { flags, rest, passthrough };
}

export function num(value, fallback) {
  if (value === undefined || value === true) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) throw new UsageError(`expected a number, got "${value}"`);
  return n;
}

export class UsageError extends Error {}
