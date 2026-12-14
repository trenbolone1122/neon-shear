import {describe,expect,it} from 'vitest';
import {Euler,Quaternion} from 'three/webgpu';
import {MotionDeck} from '../../src/viewmodel/motion';
import {JointSurvey} from './jointSurvey';
import {testAtlas} from './atlas';

const atlas=testAtlas();
const names=Object.keys(atlas.manifest.clips);
const dt=1/120;
const row=atlas.row();
const turn=new Quaternion();
const angles=new Euler(0,0,0,'YXZ');

function foreground(t:number) {
  return turn.setFromEuler(angles.set(.065*Math.sin(5.7*t),.091*Math.cos(3.43*t),.25*Math.sin(1.39*t)));
}

describe('Anatomical lock / production sampler',()=>{
  it('checks every native packet and both interior thirds, before and after a moving common transform',()=>{
    expect(names.length).toBe(49);
    expect(atlas.manifest.fps).toBe(120);
    const audit=new JointSurvey(atlas);
    let frames=0;
    for (const name of names) {
      const clip=atlas.clip(name);
      frames+=clip.frames;
      for (let i=0;i<=3*(clip.frames-1);i++) {
        const seconds=i*dt/3;
        atlas.at(clip,seconds,row);
        audit.record(row,name+'['+i+'/3]');
        audit.record(row,name+' rotated',foreground(seconds));
      }
    }
    expect(frames).toBe(5568);
    expect(audit.frames).toBe(2*(3*frames-2*names.length));
    console.log('Native and subframe joint gate',JSON.stringify(audit.result()));
  },25000);

  it('tests every ordered pair, each fade again while interrupted, and interpolated render fractions',()=>{
    const deck=new MotionDeck(atlas,'idle');
    const audit=new JointSurvey(atlas);
    const scratch=atlas.row();
    let pairs=0,interrupted=0;
    for (let i=0;i<names.length;i++) for (let j=0;j<names.length;j++) {
      const start=names[i],end=names[j];
      const source=atlas.clip(start),target=atlas.clip(end);
      const s=((37*j+11*i+17)%113)/113;
      const t=((23*i+59*j+19)%107)/107;
      const fade=[.031,.036,.039,.045,.05,.063,.073,.079,.085,.089,.121][(i+7*j)%11];
      const tag=start+' → '+end;
      pairs++;
      for (let pass=0;pass<2;pass++) {
        deck.play(start,0,source.duration*s);
        deck.play(end,fade,pass===0?0:t*target.duration*.8);
        const last=Math.ceil(fade/dt)+1;
        const interrupt=Math.floor(last*.43);
        const span=pass===0?last:interrupt+11;
        for (let k=0;k<=span;k++) {
          if (pass===1&&k===interrupt) {
            scratch.set(deck.row);
            deck.play(names[(i*3+j+7)%names.length],.081);
            // Interrupted blends start from the resolved pose, not the
            // nearest sample of the target or the original source clip.
            for (let a=0;a<scratch.length;a++) {
              if (Math.abs(scratch[a]-deck.row[a])>.000002) throw new Error(tag+' discontinuous at '+a);
            }
            interrupted++;
          }
          deck.advance(dt,pass===0?1:.827);
          const q=foreground((k+i+j)*dt);
          audit.record(deck.row,tag,q);
          audit.record(deck.draw(row,.427),tag+' draw',q);
        }
      }
    }
    expect(pairs).toBe(49*49);
    expect(interrupted).toBe(pairs);
    console.log('Transition joint gate',JSON.stringify({pairs,interrupted,...audit.result()}));
  },35000);

  it('rejects an injected lateral elbow or an excessive wrist bend, rather than accepting a neutral stream',()=>{
    const audit=new JointSurvey(atlas);
    const sample=atlas.row();
    const original=atlas.clip('idle');
    atlas.at(original,.25,sample);
    const index=(joint:string)=>atlas.qStart+4*atlas.manifest.joints.indexOf(joint);
    const illegal=new Quaternion().setFromEuler(angles.set(0,0,1.15));
    illegal.toArray(sample,index('mixamorig:LeftForeArm'));
    expect(()=>audit.record(sample,'invalid elbow')).toThrow(/offPlane/);
    atlas.at(original,.25,sample);
    illegal.toArray(sample,index('mixamorig:RightHand'));
    expect(()=>audit.record(sample,'invalid hand')).toThrow(/absFlexion/);
  });
});
