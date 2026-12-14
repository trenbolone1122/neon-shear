import {Vector2,type RenderTarget} from 'three/webgpu';
import {uniform} from 'three/tsl';

/**
 * A reduced mirror can have a scaled active image AND alignment guard
 * bands. Do not divide the coordinates by the requested scale twice.
 * If drawing width W into an A-wide target, project X'=(W/A)*X and
 * sample U'=(W/A)*U + (1-W/A)/2. Rays outside the active picture now
 * fill the guard band with real neighbouring samples. No border clamp,
 * resampling step or post-crop stretch is introduced by alignment.
 */
export class MirrorFootprint {
  readonly fraction=uniform(new Vector2(1,1));
  readonly offset=uniform(new Vector2());
  readonly bias=uniform(0);
  readonly floor=uniform(0);
  private x=0;
  private y=0;
  private alignment=1;
  configure(scale:number,correct:boolean,alignment=1,minLevel=0) {
    if(![1,16,32].includes(alignment)||!(scale>0&&scale<=1)||!(minLevel>=0&&minLevel<=1))
      throw Error('Invalid reflection footprint');
    this.alignment=alignment;
    // LOD is log2 of the radius in texture samples, not the reciprocal
    // of resolution. Half the samples require one level LESS reduction.
    this.bias.value=correct?Math.log2(scale):0;
    this.floor.value=minLevel;
  }
  fit(size:Vector2) {
    const w=size.x,h=size.y,a=this.alignment;
    if(!(w>=2&&h>=2&&Number.isInteger(w)&&Number.isInteger(h)))
      throw Error('Invalid integer mirror grid');
    size.x=Math.ceil(w/a)*a;
    size.y=Math.ceil(h/a)*a;
    const x=w/size.x,y=h/size.y;
    this.fraction.value.set(x,y);
    this.offset.value.set((1-x)*.5,(1-y)*.5);
    this.x=Math.ceil((size.x-w)*.5);
    this.y=Math.ceil((size.y-h)*.5);
  }
  // Scale full clip rows, including offsets for asymmetric frusta. Do
  // this before inverting for the oblique plane; never scale the actual
  // player projection. Depth convention and NDC plane remain unchanged.
  project(e:number[]) {
    const {x,y}=this.fraction.value;
    if(x===1&&y===1)return;
    for(let k=0;k<16;k+=4) {
      e[k]*=x;
      e[k+1]*=y;
    }
  }
  guard(target:RenderTarget) {
    if(!target.scissorTest||!(this.x||this.y))return;
    const s=target.scissor,w=target.width,h=target.height;
    const x=Math.max(0,s.x-this.x),y=Math.max(0,s.y-this.y);
    const right=Math.min(w,s.x+s.z+this.x),bottom=Math.min(h,s.y+s.w+this.y);
    s.set(x,y,right-x,bottom-y);
    target.scissorTest=x>0||y>0||right<w||bottom<h;
  }
}
