import type { Chassis } from './data';
import type { Joints } from './joints';

const mm=(metres:number)=>Math.round(metres*1000)/1000;
const across=/^(pauldron|shoulder)_[LR]$/;
const contact=/^(toe|ankle)_[LR]$/;

/** Witness measurements for the inspection page. This is deliberately not
 * derived from the designer's reference height, a collider or an AABB of
 * the static GLB. Visit the actual transformed L0 triangles, in the same
 * pose as the frame, with the actor's yaw removed for a true shoulder span.
 * Separate the ceramic head from crown fittings and the radio aerial. */
export function measure(kit:Chassis,body:Joints) {
  const {p,indices,range,pieces}=kit.islands;
  const theta=body.yaw-Math.PI;
  const c=Math.cos(theta),s=Math.sin(theta);
  let top=-Infinity,helm=-Infinity,shell=-Infinity,base=Infinity;
  let left=Infinity,right=-Infinity,j=-1;
  for (let i=0;i<body.count;i++) {
    const e=body.origins[i].skin.elements;
    const name=kit.spec.joints[i].name;
    const start=pieces[range[i*2]],end=pieces[range[i*2+1]];
    const shoulder=across.test(name),sole=contact.test(name);
    let hi=-Infinity,low=Infinity;
    for (let k=start;k<end;k++) {
      const index=indices[k]*3;
      const a=p[index],b=p[index+1],d=p[index+2];
      const y=e[1]*a+e[5]*b+e[9]*d+e[13]-body.foot.y;
      if (y>hi) hi=y;
      if (sole && y<low) low=y;
      if (shoulder) {
        const x=e[0]*a+e[4]*b+e[8]*d+e[12]-body.foot.x;
        const z=e[2]*a+e[6]*b+e[10]*d+e[14]-body.foot.z;
        const local=x*c-z*s;
        if (local>right) right=local;
        if (local<left) left=local;
      }
    }
    if (hi>top) {top=hi;j=i;}
    if (name==='head') helm=hi;
    if (name!=='aerial' && hi>shell) shell=hi;
    if (low<base) base=low;
  }
  return {role:kit.spec.role,serial:kit.spec.seed,multiplier:body.size,
    helmet:mm(helm),shell:mm(shell),height:mm(top),sole:mm(base),shoulders:mm(right-left),
    highest:kit.spec.joints[j].name,faces:indices.length/3};
}
