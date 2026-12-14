// A scan for things that should not be committed or shipped. Two kinds of finding:
//
//   secret      a credential: keys, tokens, private keys, passwords in URLs. Always a failure.
//   identifier  not a credential, but tied to one person or account: credential-store handles,
//               account and database ids, personal e-mail addresses, home folder paths.
//               Reported; a failure only with --strict.
//
// Findings never include the matched text in full: the middle is masked, so the report itself
// can be pasted into a chat or a ticket.

import fs from 'node:fs';
import path from 'node:path';
import { walk } from './files.mjs';

const SECRET_RULES = [
  ['private-key', /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY-----/g],
  ['aws-access-key', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g],
  ['github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/g],
  ['openai-style-key', /\bsk-(?:proj-|ant-|or-)?[A-Za-z0-9_-]{24,}\b/g],
  ['google-api-key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['slack-token', /\bxox[abeprs]-[A-Za-z0-9-]{10,}\b/g],
  ['stripe-key', /\b(?:sk|rk)_(?:live|test)_[0-9a-zA-Z]{16,}\b/g],
  ['huggingface-token', /\bhf_[A-Za-z0-9]{30,}\b/g],
  ['npm-token', /\bnpm_[A-Za-z0-9]{36}\b/g],
  ['key-pair', /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{32}\b/g],
  ['jwt', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g],
  ['url-with-password', /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"`]{1,64}:([^\s/:@'"`]{3,})@[^\s/'"`]+/gi],
  ['webhook-url', /https:\/\/(?:hooks\.slack\.com\/services|discord(?:app)?\.com\/api\/webhooks)\/[A-Za-z0-9/_-]{20,}/g],
  ['assigned-secret', /\b(?:api[_-]?key|secret(?:[_-]?key)?|access[_-]?token|auth[_-]?token|password|passwd|bearer)\b["']?\s*[:=]\s*["'`]([^"'`\s]{16,})["'`]/gi],
];

const IDENTIFIER_RULES = [
  ['credential-store-handle', /\bcustom-cred:[0-9a-f][0-9a-f-]{7,}(?:@[A-Za-z0-9.-]+)?/g],
  ['account-id', /\b(?:account|database|zone|project|tenant|org)[_-]?id\b["']?\s*[:=]\s*["'`]?([0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/gi],
  ['personal-subdomain', /\b[a-z0-9-]+\.[a-z0-9-]+\.(?:workers\.dev|pages\.dev)\b/gi],
  ['email-address', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/g],
  ['home-path', /(?:\/home\/|\/Users\/|[A-Z]:\\Users\\)[A-Za-z0-9._-]+[\\/]/g],
];

// Values that are obviously stand-ins.
const PLACEHOLDER = /^(?:x+|\*+|\.+|<[^>]+>|\$\{[^}]+\}|your[_-].*|.*(?:example|placeholder|changeme|redacted|dummy|sample|xxxx).*)$/i;
const SAFE_EMAIL = /@(?:example\.(?:com|org|net)|users\.noreply\.github\.com|noreply\.[a-z.]+|localhost)$|^(?:noreply|no-reply|git)@/i;
const SAFE_HOME = /^(?:\/home\/(?:user|runner|node|ubuntu|app|vscode)\/|\/Users\/(?:runner|Shared)\/)/;

const TEXT_EXT = /\.(?:[cm]?[jt]sx?|json|jsonc|md|txt|html?|css|ya?ml|toml|ini|env|sh|bash|zsh|py|rb|go|rs|glsl|wgsl|vert|frag|svg|xml|csv|cfg|conf|lock|map)$|(?:^|\/)(?:\.env[^/]*|Dockerfile|Makefile|\.npmrc|\.netrc)$/i;

export function mask(text) {
  const t = text.replace(/\s+/g, ' ');
  if (t.length <= 12) return t.slice(0, 2) + '...' + ` (${t.length} chars)`;
  return `${t.slice(0, 6)}...${t.slice(-2)} (${t.length} chars)`;
}

export function scanText(text, file = '') {
  const findings = [];
  const lineAt = (index) => {
    let line = 1;
    for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) line++;
    return line;
  };
  // Spans already reported, so one string is not reported twice under a weaker rule (the host
  // part of a credential handle also looks like an e-mail address).
  const spans = [];
  const overlaps = (m) => spans.some(([a, b]) => m.index < b && m.index + m[0].length > a);
  const push = (kind, rule, m, value) => {
    spans.push([m.index, m.index + m[0].length]);
    findings.push({ kind, rule, file, line: lineAt(m.index), match: mask(value) });
  };
  for (const [rule, re] of SECRET_RULES) {
    re.lastIndex = 0;
    for (let m; (m = re.exec(text)); ) {
      const value = m[1] ?? m[0];
      if (PLACEHOLDER.test(value)) continue;
      if (rule === 'assigned-secret' && (/^(?:process\.env|import\.meta|os\.environ)/.test(value) || !/[0-9]/.test(value) || !/[A-Za-z]/.test(value))) continue;
      if (rule === 'url-with-password' && /^(?:\$\{|<|%s|\{\{|password$|pass$|secret$|token$|pwd$)/i.test(value)) continue;
      push('secret', rule, m, value);
    }
  }
  for (const [rule, re] of IDENTIFIER_RULES) {
    re.lastIndex = 0;
    for (let m; (m = re.exec(text)); ) {
      const value = m[1] ?? m[0];
      if (PLACEHOLDER.test(value)) continue;
      if (rule === 'email-address' && (SAFE_EMAIL.test(value) || /\.(?:png|jpe?g|webp|gif|svg|js|css|json|glb|ktx2)$/i.test(value) || /@[0-9]/.test(value))) continue;
      if (rule === 'home-path' && SAFE_HOME.test(value)) continue;
      if (overlaps(m)) continue;
      push('identifier', rule, m, value);
    }
  }
  return findings;
}

/** Scans the text files under `dir`. Binary and very large files are skipped and counted. */
export function scanDir(dir, options = {}) {
  const maxBytes = options.maxBytes ?? 5 * 1024 * 1024;
  const findings = [];
  let scanned = 0;
  let skipped = 0;
  for (const rel of walk(dir, { skip: options.skip ?? ['node_modules', '.git', 'dist'] })) {
    const abs = path.join(dir, rel);
    const size = fs.statSync(abs).size;
    if (!TEXT_EXT.test(rel) || size > maxBytes) {
      skipped++;
      continue;
    }
    const text = fs.readFileSync(abs, 'utf8');
    if (text.includes('\u0000')) {
      skipped++;
      continue;
    }
    scanned++;
    for (const f of scanText(text, rel)) findings.push(f);
  }
  return {
    scanned,
    skipped,
    secrets: findings.filter((f) => f.kind === 'secret'),
    identifiers: findings.filter((f) => f.kind === 'identifier'),
  };
}
