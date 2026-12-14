import * as T from 'three/webgpu';
import type { WorldApi } from '../shared/contracts';
import { measure } from './measure';
import type { Battalion,Poses } from './armour';
import type { Fields } from './field';
import type { StudioView } from './studio';
import type { Role } from './data';
import { Joints } from './joints';
import { Articulation } from './motion';

const width=7.36,high=3.68,ground=.29;
const up=new T.Vector3(0,1,0);
const set:readonly [Role,number,number][]=[
  ['blade',-2.03,.06],['shield',-.31,.278],['brute',1.954,-.089],
];
const complete:readonly [Role,number,number][]=[
  ['leaper',-4.59,.133],['gunner',-2.91,.061],['shield',-1.152,.173],
  ['brute',1.063,-.151],['blade',3.016,-.052],['sniper',4.689,-.167],
];
type Row=ReturnType<typeof measure>;

/**
 * An inspection ruler with real world dimensions, part of the same scene
 * as the characters. It is not a screen-space caption or post-capture
 * overlay. The foot line, reference and scales are in the plane of the
 * characters' origins. A level camera looks straight at this plane.
 */
class Survey {
  readonly canvas=document.createElement('canvas');
  readonly context=this.canvas.getContext('2d')!;
  readonly texture=new T.CanvasTexture(this.canvas);
  readonly plate=new T.PlaneGeometry(width,high);
  readonly paint=new T.MeshBasicMaterial({map:this.texture,transparent:true,
    depthTest:true,depthWrite:false,fog:false,side:T.FrontSide});
  readonly mesh=new T.Mesh(this.plate,this.paint);
  constructor(readonly scene:T.Scene) {
    this.canvas.width=4096;this.canvas.height=2048;
    this.texture.colorSpace=T.SRGBColorSpace;
    this.texture.anisotropy=4;
    this.mesh.name='Inspection / reference 1800 mm';
    this.mesh.visible=false;this.mesh.renderOrder=94;
    scene.add(this.mesh);
  }
  mark(origin:T.Vector3,heading:number,data:readonly Row[]):void {
    const ctx=this.context;
    ctx.clearRect(0,0,4096,2048);
    const X=(x:number)=>Math.round(2048+x*4096/width);
    const Y=(y:number)=>Math.round(2048-(y+ground)*2048/high);
    const stroke=(x:number,y:number,r:number,h:number,weight:number,c:string)=>{
      ctx.beginPath();ctx.strokeStyle=c;ctx.lineWidth=weight;
      ctx.moveTo(X(x),Y(y));ctx.lineTo(X(r),Y(h));ctx.stroke();
    };
    const cyan='#76fafa',white='#effaff',ink='rgba(4,13,21,.91)';
    const label=(x:number,y:number,id:string,value:string)=>{
      const middle=X(x),top=Y(y);
      ctx.font='600 43px monospace';ctx.textBaseline='middle';
      ctx.textAlign='left';
      const first=ctx.measureText(id).width;
      const total=first+ctx.measureText(value).width+94;
      ctx.fillStyle=ink;ctx.fillRect(middle-total/2,top-42,total,84);
      ctx.fillStyle=cyan;ctx.fillRect(middle-total/2,top-42,6,84);
      ctx.fillStyle=white;ctx.fillText(id,middle-total/2+26,top+2);
      ctx.fillStyle=cyan;ctx.fillText(value,middle-total/2+first+66,top+2);
    };
    const pole=-3.127;
    stroke(pole,.006,pole,1.8,12,ink);
    stroke(pole,.006,pole,1.8,5,cyan);
    stroke(pole-.163,.006,pole+.15,.006,7,cyan);
    for (let i=1;i<=18;i++) {
      const yy=i/10;
      const long=i%5===0||i===18;
      stroke(pole-(long?.133:.065),yy,pole+.012,yy,long?6:3,long?white:cyan);
    }
    stroke(pole-.17,1.8,pole+.243,1.8,7,cyan);
    ctx.setLineDash([27,27]);
    stroke(pole+.243,1.8,3.22,1.8,2,'rgba(151,255,255,.69)');
    stroke(pole+.16,.006,3.22,.006,3,'rgba(163,236,255,.77)');
    ctx.setLineDash([]);
    label(pole,1.966,'','1.80 m');
    for (let i=0;i<set.length;i++) {
      const x=set[i][1],row=data[i];
      label(x,2.948,'K-'+row.serial,row.height.toFixed(3)+' m');
      stroke(x-.14,2.81,x+.14,2.81,4,cyan);
      stroke(x,2.81,x,2.748,4,cyan);
    }
    this.texture.needsUpdate=true;
    this.mesh.position.copy(origin);this.mesh.position.y+=high*.5-ground;
    this.mesh.rotation.y=heading;
    this.mesh.visible=true;
  }
  dispose():void {
    this.scene.remove(this.mesh);
    this.plate.dispose();this.paint.dispose();this.texture.dispose();
  }
}

function arrange(armies:Battalion[]) {
  return (armies.length===6?complete:set).map(([role,x,delta])=>{
    const joints=new Joints();
    return {role,x,delta,joints,rig:new Articulation(joints),
      batch:armies.find(b=>b.kit.spec.role===role)!};
  });
}

/** Only the inspection page instantiates this. No scale correction,
 * material override, local fill lights or second-camera composition. */
export class Lineup {
  private readonly survey:Survey;
  private readonly members:ReturnType<typeof arrange>;
  private readonly lamp=new T.Vector3();
  private readonly spot=new T.Vector3();
  private readonly eye=new T.Vector3();
  private readonly target=new T.Vector3();
  readonly data:Row[]=[];
  active=false;
  distance=0;
  tension=0;
  constructor(readonly view:StudioView,readonly world:WorldApi,
    readonly armies:Battalion[],readonly poses:Poses) {
    this.survey=new Survey(view.scene);
    this.members=arrange(armies);
  }
  frame(origin:T.Vector3,heading:number,tension=.13,ruler=true,distance=8.32,vertical=0) {
    this.distance=distance;this.tension=tension;
    this.data.length=0;
    for (const {x,delta,batch,joints,rig,role} of this.members) {
      this.spot.set(x,0,0).applyAxisAngle(up,heading).add(origin);
      joints.setup(batch.kit,this.spot,heading+Math.PI+delta);
      // Select a phase of the same idle bank the watch uses, never
      // interpolate two offline portrait stills to fake a guard.
      rig.setup(role,tension*Math.PI*2);
      rig.gesture.aim.set(0,-.071,1).normalize().applyAxisAngle(up,heading+delta);
      for (let i=0;i<64;i++) rig.animate(1/120,this.world);
      joints.remember();
      this.data.push(measure(batch.kit,joints));
    }
    this.survey.mesh.visible=false;
    if (ruler&&this.members.length===3) this.survey.mark(origin,heading,this.data);
    const y=vertical>0?1.62:1.372;
    this.eye.set(0,y,distance).applyAxisAngle(up,heading).add(origin);
    this.target.copy(origin);this.target.y+=y;
    const span=ruler?7.87:7.63;
    const fov=vertical>0?vertical:2*Math.atan(span/(2*this.view.camera.aspect*distance))*180/Math.PI;
    this.view.view?.(this.eye.toArray(),this.target.toArray(),fov);
    this.active=true;
  }
  present(fields:Fields,detail:number,coverage=1):void {
    let index=0;
    for (const {batch,joints,role} of this.members) {
      joints.point('waist',this.lamp,0,.3,.044);
      const light=this.world.sampleAmbient(this.lamp);
      joints.pose(index,this.poses,0,light.color,Math.min(.38,light.intensity*.214));
      if(coverage>0) {
        batch.instance(index,detail,false,coverage);
        if (role==='shield') fields.add(joints,coverage);
      }
      index++;
    }
  }
  hide():void {this.active=this.survey.mesh.visible=false;}
  state() {
    return {visible:this.active,measurements:this.data,ruler:this.survey.mesh.visible?1.8:0,
      distance:this.distance,tension:this.tension,look:this.target.toArray(),
      roots:this.members.map(m=>m.joints.foot.toArray()),
      faces:this.armies.reduce((s,a)=>s+a.triangles,0)};
  }
  dispose():void {this.survey.dispose();}
}
