import type {Finish,Islands} from '../enemies/data';

// Shared between the original inspector and the isolated chassis worker.
// Pure numeric transformation only; the worker need not import any scene,
// renderer, material graph or game state.
export const SECTION_BLOCK=24;
/** Build the section accelerator only for the master. Skinning, clipping and
 * reconstruction all use the same bind points; no hidden proxy cut mesh. */
export function crossFinish(surface:Finish|undefined):number {
  if (!surface) return 0;
  switch (surface.name) {
    case 'fluid': case 'ice': case 'field': return 4;
    case 'cable': case 'tendon': case 'bronze': return 3;
    case 'fibre': return 2;
    case 'glass': case 'ruby': return 7;
    case 'ceramic': case 'frost': case 'ink': return 5;
    default: return surface.class==='emissive' ? 6 :
      surface.class==='rubber' || surface.class==='carbon' ? 1 : 0;
  }
}

export function buildIslands(p: Float32Array, indices: Uint32Array, kit: Uint8Array,
  spans: number[], count: number, palette:readonly Finish[]=[]): Islands {
  const boxes=new Float32Array(spans.length*6);
  const finish=new Uint8Array(spans.length);
  const cross=new Uint8Array(spans.length);
  const pieces=new Uint32Array(spans.length+1);
  const range=new Uint32Array(count*2);
  const blockFirst=new Uint32Array(spans.length);
  let totalBlocks=0;
  for (let i=0;i<spans.length;i++) {
    blockFirst[i]=totalBlocks;
    if (spans[i]>SECTION_BLOCK) totalBlocks+=Math.ceil(spans[i]/SECTION_BLOCK);
  }
  const blockBoxes=new Float32Array(totalBlocks*6);
  let cursor=0, last=-1;
  for (let i=0; i<spans.length; i++) {
    const joint=kit[indices[cursor]*4];
    finish[i]=kit[indices[cursor]*4+1];
    cross[i]=crossFinish(palette[finish[i]]);
    if (joint!==last) {
      if (joint!==last+1) throw new Error('Non-contiguous island family: '+joint);
      range[2*joint]=i;
      last=joint;
    }
    range[2*joint+1]=i+1;
    let lx=Infinity,ly=Infinity,lz=Infinity,hx=-Infinity,hy=-Infinity,hz=-Infinity;
    const end=cursor+spans[i]*3;
    pieces[i]=cursor;
    let at=blockFirst[i]*6;
    while (cursor<end) {
      const stop=Math.min(cursor+3*SECTION_BLOCK,end);
      let x0=Infinity,y0=Infinity,z0=Infinity,x1=-Infinity,y1=-Infinity,z1=-Infinity;
      while (cursor<stop) {
        const n=indices[cursor++]*3;
        const x=p[n],y=p[n+1],z=p[n+2];
        x0=Math.min(x0,x); y0=Math.min(y0,y); z0=Math.min(z0,z);
        x1=Math.max(x1,x); y1=Math.max(y1,y); z1=Math.max(z1,z);
      }
      lx=Math.min(lx,x0);ly=Math.min(ly,y0);lz=Math.min(lz,z0);
      hx=Math.max(hx,x1);hy=Math.max(hy,y1);hz=Math.max(hz,z1);
      if (spans[i]>SECTION_BLOCK) {
        blockBoxes[at]=(x1+x0)*.5;blockBoxes[at+1]=(y1+y0)*.5;blockBoxes[at+2]=(z1+z0)*.5;
        blockBoxes[at+3]=(x1-x0)*.5;blockBoxes[at+4]=(y1-y0)*.5;blockBoxes[at+5]=(z1-z0)*.5;
        at+=6;
      }
    }
    const o=i*6;
    boxes[o]=(hx+lx)*.5; boxes[o+1]=(hy+ly)*.5; boxes[o+2]=(hz+lz)*.5;
    boxes[o+3]=(hx-lx)*.5; boxes[o+4]=(hy-ly)*.5; boxes[o+5]=(hz-lz)*.5;
  }
  pieces[spans.length]=cursor;
  if (cursor!==indices.length || last!==count-1) throw new Error('Incomplete surface accelerator');
  return {p,indices,pieces,boxes,range,cross,finish,blockFirst,blockBoxes};
}
