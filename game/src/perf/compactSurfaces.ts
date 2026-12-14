import {BufferAttribute,Vector4,type BufferGeometry,type Group,type Mesh,type WebGPURenderer} from 'three/webgpu';
import * as nodes from 'three/tsl';
import {installedTier} from './quality';

// An explicitly non-lossless alternative to the full-precision material
// dictionary, for a PRIVATE Medium / Low build only. There is no look-up
// texture. Positions, indices, material IDs, direction flags, transforms
// and every source instance range keep the original data and ordering.
//
// A common error is to test the unit-square UV against the base colour
// array only. The text sheet is 4096, not the size of a reduced laminate;
// bark can additionally multiply the coordinates by 4.11 and the detail
// sample by 5.822. Gate against that combination even for other surfaces.
export const coordinateBound=4096*4.11*5.822;
const tolerance=.24;
const indexMax=16777215;
const nMax=32767;
const signed=(x:number)=>x<0?-1:1;

type ChannelRange={origin:number;step:number};
type Record3=[number,number,number];
type ErrorSite={mesh:string;vertex:number;point:Record3};
type Layout={geometry:BufferGeometry;mesh:string;normal:Float32Array;uv:Float32Array;pigment:Float32Array};

/** Octahedral mapping keeps two signed 16-bit components. Never discard
 * the old third coordinate by assuming all surfaces face the camera. An
 * otherwise ambiguous copy of the south pole encodes a source zero vector.
 * A real near-pole direction that rounds to that pair moves one count. */
export function compactNormal(source:Float32Array) {
  if(source.length%3)throw Error('Invalid surface normal shape');
  const data=new Int16Array(source.length/3*2);
  let worst=1,vertex=0,zeros=0;
  for(let p=0,k=0;p<source.length;p+=3,k+=2) {
    const x=source[p],y=source[p+1],z=source[p+2];
    const length=Math.abs(x)+Math.abs(y)+Math.abs(z);
    if(length===0) {
      data[k]=data[k+1]=-nMax;
      zeros++;
      continue;
    }
    const u=x/length,v=y/length;
    const a=Math.round((z<0?(1-Math.abs(v))*signed(x):u)*nMax);
    let b=Math.round((z<0?(1-Math.abs(u))*signed(y):v)*nMax);
    if(a===-nMax&&b===-nMax)b++;
    data[k]=a;data[k+1]=b;
    // Reproduce the float32 input conversion and projected direction,
    // before normalization. The final angle is reported in degrees; a
    // per-component bound could hide a much bigger oblique error.
    const ux=Math.fround(a/nMax),uy=Math.fround(b/nMax);
    const uz=Math.fround(Math.fround(1-Math.abs(ux))-Math.abs(uy));
    const inverse=Math.max(0,-uz);
    const dx=Math.fround(ux-signed(ux)*inverse);
    const dy=Math.fround(uy-signed(uy)*inverse);
    const dot=dx*x+dy*y+uz*z;
    const denom=(x*x+y*y+z*z)*(dx*dx+dy*dy+uz*uz);
    if(!(dot>0&&denom>0))throw Error('Malformed surface normal');
    const cos2=dot*dot/denom;
    if(cos2<worst){worst=cos2;vertex=p/3;}
  }
  const degrees=Math.acos(Math.sqrt(worst))*180/Math.PI;
  if(!(degrees<.095))throw Error('Normal bound exceeded');
  return {data,vertex,degrees,zeros};
}

function span(lo:number,hi:number):ChannelRange {
  if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo>hi)throw Error('Non-finite district UV');
  // A power-of-two stride is exact in binary32, as is every encoded
  // 24-bit index and the product with the stride. Prefer a zero origin
  // on positive meshes; for other ranges use an exactly representable
  // integer boundary. Round only once and never wrap a far tiled face.
  const origin=Math.floor(lo);
  const step=Math.max(2**-24,2**Math.ceil(Math.log2((hi-origin)/indexMax)));
  return {origin,step};
}
/** Quantize the local U and V ranges independently. The top two bytes
 * of each component form one UNORM16x2 attribute. The remaining two
 * bytes share the padding lane in the 8 B pigment vertex input. This
 * extra precision costs no additional texture, vertex fetch or buffer.
 * A range too wide for the gate keeps the original FP32 UV stream. */
export function compactCoordinates(uv:Float32Array,pigment:Float32Array) {
  if(uv.length%2||uv.length/2*3!==pigment.length||!uv.length)throw Error('Invalid surface channel shape');
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(let i=0;i<uv.length;i+=2) {
    x0=Math.min(x0,uv[i]);x1=Math.max(x1,uv[i]);
    y0=Math.min(y0,uv[i+1]);y1=Math.max(y1,uv[i+1]);
  }
  const u=span(x0,x1),v=span(y0,y1),records=uv.length/2;
  const range=new Vector4(u.origin,v.origin,u.step,v.step);
  // Some authored HDR finishes exceed the linear UNORM gamut. There is
  // no safe clipping operation. Keep their entire pigment buffer, and the
  // FP32 UV buffer whose residuals would otherwise occupy the fourth lane
  // of the reduced pigment. Infinities and NaNs remain invalid even after
  // the first out-of-gamut sample; inspect the complete source.
  let outside=false;
  for(let i=0;i<pigment.length;i++) {
    const x=pigment[i];
    if(!Number.isFinite(x))throw Error('Non-finite district pigment');
    if(x<0||x>1)outside=true;
  }
  if(outside)return {uv:null,range,colors:null,colorError:0,colorSite:0,uvSite:0,error:0,texels:0};
  const colors=new Uint16Array(records*4);
  let colorError=0,colorSite=0;
  for(let i=0,d=0,p=0;i<records;i++,d+=4) {
    for(let j=0;j<3;j++) {
      const x=pigment[p++];
      const q=Math.round(x*65535);
      colors[d+j]=q;
      const e=Math.abs(x-Math.fround(q/65535));
      if(e>colorError){colorError=e;colorSite=i;}
    }
  }
  const fallback={uv:null,range,colors,colorError,colorSite,uvSite:0,error:0,texels:0};
  // Reject the whole *mesh*, not individual vertices in a triangle.
  if(Math.max(u.step,v.step)*coordinateBound*.5>=tolerance)return fallback;
  const packed=new Uint16Array(uv.length);
  let error=0,uvSite=0;
  for(let i=0,d=3;i<uv.length;i+=2,d+=4) {
    const x=uv[i],y=uv[i+1];
    const a=Math.round((x-u.origin)/u.step),b=Math.round((y-v.origin)/v.step);
    if(a<0||b<0||a>indexMax||b>indexMax)return fallback;
    packed[i]=a>>>8;packed[i+1]=b>>>8;
    colors[d]=((a&255)<<8)|(b&255);
    const rx=Math.fround(a*u.step+u.origin),ry=Math.fround(b*v.step+v.origin);
    const e=Math.max(Math.abs(x-rx),Math.abs(y-ry));
    if(e>error){error=e;uvSite=i/2;}
  }
  const texels=error*coordinateBound;
  if(!(texels<tolerance))return fallback;
  return {uv:packed,range,colors,colorError,colorSite,uvSite,error,texels};
}

function collect(root:Group) {
  const rows:Layout[]=[],seen=new Set<BufferGeometry>();
  root.traverse(node=>{
    const g=(node as Mesh).geometry;
    if(!g||seen.has(g)||!g.hasAttribute('pigment')&&!g.hasAttribute('alloy'))return;
    const n=g.getAttribute('normal'),uv=g.getAttribute('uv'),p=g.getAttribute('pigment');
    const count=g.getAttribute('position')?.count;
    if(!count||!n||!uv||!p||n.itemSize!==3||uv.itemSize!==2||p.itemSize!==3||
      n.count!==count||uv.count!==count||p.count!==count||
      !(n.array instanceof Float32Array)||!(uv.array instanceof Float32Array)||
      !(p.array instanceof Float32Array))throw Error('Unexpected surface layout: '+node.name);
    rows.push({geometry:g,mesh:node.name,normal:n.array,uv:uv.array,pigment:p.array});
    seen.add(g);
  });
  return rows;
}
function site(g:BufferGeometry,mesh:string,vertex:number):ErrorSite {
  const p=g.getAttribute('position');
  return {mesh,vertex,point:[p.getX(vertex),p.getY(vertex),p.getZ(vertex)]};
}

// The renderer's public TSL attribute context is visible in the main
// pass, reflected camera and generated shadow materials. Recompute the
// direction BEFORE instancing, and the UV BEFORE interpolation. Merely
// changing the colour graph would give the tangent frame and alpha-caster
// stencil a different UV from the wet sign itself.
export function surfaceContext(renderer:WebGPURenderer) {
  const {attribute,uniform,vec3,vec2,floor,abs,max,normalize,varying,step}=nodes as Record<string,any>;
  const source=attribute('districtOct','vec2');
  const z=source.x.abs().oneMinus().sub(abs(source.y));
  const directions=step(vec2(0),source).mul(2).sub(1);
  const unfold=source.sub(directions.mul(max(z.negate(),0)));
  const hasVector=max(source.x,source.y).greaterThan(-.99999);
  const normal=hasVector.select(normalize(vec3(unfold,z)),vec3(0));
  const hue=attribute('districtHue','vec4');
  const pigment=hue.xyz;
  const bound=uniform(new Vector4()).onObjectUpdate(({object}:{object:Mesh})=>
    object.geometry.userData.districtRange);
  const top=floor(attribute('districtUv','vec2').mul(65535).add(.5));
  const bottom=floor(hue.w.mul(65535).add(.5));
  const u=floor(bottom.mul(1/256)),v=bottom.sub(u.mul(256));
  const uv=varying(top.mul(256).add(vec2(u,v)).mul(bound.zw).add(bound.xy));
  type Builder={geometry?:BufferGeometry};
  type Get=(name:string,builder:Builder)=>any;
  const context=(renderer as any).contextNode.value as {getAttribute?:Get};
  const previous=context.getAttribute;
  const read=(name:string,builder:Builder)=>{
    const g=builder.geometry;
    if(g?.hasAttribute('districtOct')){
      if(name==='normal')return normal;
      if(name==='pigment'&&g.hasAttribute('districtHue'))return pigment;
      if(name==='uv'&&g.hasAttribute('districtUv'))return uv;
    }
    return previous?.(name,builder)??null;
  };
  context.getAttribute=read;
  return ()=>{
    if(context.getAttribute!==read)return;
    if(previous)context.getAttribute=previous;
    else delete context.getAttribute;
  };
}
export function packSurfaceData(root:Group) {
  const rows=collect(root),draws=rows.length;
  const exceptions:Array<{mesh:string;vertices:number;range:number[];reason:'pigment'|'uv'}>=[];
  let vertices=0,original=0,packed=0,exactUv=0,exactPigment=0,zeros=0;
  let normal:ErrorSite|undefined,uv:ErrorSite|undefined,pigment:ErrorSite|undefined;
  let degrees=0,texels=0,colorError=0;
  while(rows.length) {
    const source=rows.pop()!,{geometry:g,mesh}=source;
    const n=compactNormal(source.normal);
    const c=compactCoordinates(source.uv,source.pigment);
    if(!normal||n.degrees>degrees){degrees=n.degrees;normal=site(g,mesh,n.vertex);}
    if(!uv||c.texels>texels){texels=c.texels;uv=site(g,mesh,c.uvSite);}
    if(!pigment||c.colorError>colorError){colorError=c.colorError;pigment=site(g,mesh,c.colorSite);}
    zeros+=n.zeros;
    const count=source.uv.length/2;
    vertices+=count;
    original+=source.normal.byteLength+source.uv.byteLength+source.pigment.byteLength;
    packed+=n.data.byteLength+(c.colors??source.pigment).byteLength+(c.uv??source.uv).byteLength;
    const oct=new BufferAttribute(n.data,2,true);
    // The alias preserves Three's hasGeometryAttribute('normal') check
    // for instancing without an additional upload or second attribute
    // in the pipeline. The context reads only 'districtOct'.
    g.setAttribute('normal',oct);
    g.setAttribute('districtOct',oct);
    if(c.colors){
      g.deleteAttribute('pigment');
      g.setAttribute('districtHue',new BufferAttribute(c.colors,4,true));
    } else exactPigment+=count;
    if(c.uv) {
      g.deleteAttribute('uv');
      g.setAttribute('districtUv',new BufferAttribute(c.uv,2,true));
      g.userData.districtRange=c.range;
    } else {
      exactUv+=count;
      exceptions.push({mesh,vertices:count,range:c.range.toArray(),reason:c.colors?'uv':'pigment'});
    }
  }
  if(!vertices||original-packed!==vertices*16-exactUv*4-exactPigment*4||exactPigment>exactUv)
    throw Error('Surface packing accounting');
  return {vertices,draws,original,packed,texture:0,style:'compact',exactUv,exactPigment,zeros,
    limits:{degrees:.095,texels:tolerance,largestSheet:4096,frequency:coordinateBound},
    maximum:{degrees,texels,colorError,normal,uv,pigment},
    exceptions:exceptions.sort((a,b)=>b.vertices-a.vertices).slice(0,8),exceptionCount:exceptions.length};
}
export function compactSurfaces(root:Group,renderer:WebGPURenderer) {
  const tier=installedTier('high');
  if(tier!=='medium'&&tier!=='low')return;
  return {stats:packSurfaceData(root),release:surfaceContext(renderer)};
}
