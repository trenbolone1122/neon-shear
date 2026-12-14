// Output. Every command returns a plain object. With --json that object is the only thing on
// stdout, one line, so another program can read it; progress goes to stderr either way.

export const EXIT = { ok: 0, failed: 1, usage: 2, busy: 75 };

let jsonMode = false;
export function setJson(on) {
  jsonMode = !!on;
}
export function isJson() {
  return jsonMode;
}

export function note(message) {
  process.stderr.write(message + '\n');
}

export function finish(result, human) {
  if (jsonMode) process.stdout.write(JSON.stringify(result) + '\n');
  else if (human) process.stdout.write(human(result).replace(/\n*$/, '\n'));
  else process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  return result.ok === false ? EXIT.failed : EXIT.ok;
}

export function bytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export function table(rows) {
  if (!rows.length) return '';
  const widths = rows[0].map((_, c) => Math.max(...rows.map((r) => String(r[c] ?? '').length)));
  return rows.map((r) => r.map((cell, c) => String(cell ?? '').padEnd(widths[c])).join('  ').trimEnd()).join('\n');
}
