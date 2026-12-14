// Rebuilds the source assets that are stored in parts because they exceed
// the GitHub file size limit. Run from the repository root:
//   node tools/join-assets.mjs
import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const list = JSON.parse(readFileSync(join(root, 'tools', 'large-assets.json'), 'utf8'));
let failed = false;
for (const item of list) {
  const chunks = [];
  for (const part of item.parts) {
    const file = join(root, part.file);
    if (!existsSync(file)) { console.error('missing part: ' + part.file); failed = true; break; }
    const data = readFileSync(file);
    if (data.length !== part.bytes) { console.error('wrong size: ' + part.file); failed = true; break; }
    chunks.push(data);
  }
  if (chunks.length !== item.parts.length) continue;
  const whole = Buffer.concat(chunks);
  const digest = createHash('sha256').update(whole).digest('hex');
  if (whole.length !== item.bytes || digest !== item.sha256) {
    console.error('checksum mismatch: ' + item.file);
    failed = true;
    continue;
  }
  writeFileSync(join(root, item.file), whole);
  console.log('restored ' + item.file + ' (' + whole.length + ' bytes)');
}
process.exit(failed ? 1 : 0);
