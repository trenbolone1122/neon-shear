import { readFileSync } from 'node:fs';
import { MotionAtlas,type MotionManifest } from '../../src/viewmodel/motion';
const base='public/assets/viewmodel/';
export function testAtlas():MotionAtlas {
  const manifest=JSON.parse(readFileSync(base+'motion.json','utf8')) as MotionManifest;
  return new MotionAtlas(manifest,readFileSync(base+'motion.bin'));
}
