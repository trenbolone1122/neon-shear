import type {SurfaceMaterial} from '../shared/contracts';
import {LOCK_ON} from '../combat/front';
import {attack,grip,pulse,ring,rush,tau,type Bank,type Sample} from './foley';

const sine=(hz:number,t:number,phase=0)=>Math.sin(hz*t*tau+phase);
const fall=(t:number,low:number,range:number,k:number)=>Math.sin(tau*(t*low+k*range*attack(t,k)));
const env=(t:number,up:number,down:number)=>attack(t,up)*pulse(t,down);
const spot=(t:number,centre:number,length:number)=>Math.exp(-(((t-centre)/length)**2));

/** One pressure wave arrives through the footbed before the toe clicks.
 * Each floor has a separate material layer; volume is keyed by animation
 * weight, not determined by the loudness of a random grain. */
const stride:Sample=(t,n,l,m,h)=>{
  const heel=fall(t,83,127,.016)*env(t,.0014,.034);
  const toe=env(t-.036,.0019,.031);
  const spring=fall(t-.033,155,391,.007);
  return heel*.47+toe*(spring*.196+m*.35+h*.42)
    +(l*1.52+m*.39+n*.176)*env(t,.002,.039)+h*.352*pulse(t,.0034)
    +(m*.21+l*.57)*env(t-.079,.004,.045);
};
const wet:Sample=(t,g,l,b,a)=>{
  const pad=env(t,.005,.032)+.6*env(t-.052,.013,.047);
  const scatter=spot(t,.073,.005)+spot(t,.107,.0034)+spot(t,.147,.012);
  const splash=sine(2761,t,32*t*t*tau)*.048+sine(1896,t,t*137)*.038;
  return (b*.63+a*.701+l*.252+g*.103)*pad+(splash+a*.173)*scatter;
};
const metal:Sample=(t,g,l,b,a)=>{
  const bell=.22*sine(296,t)+.117*sine(399,t)+.075*sine(740.6,t)+.048*sine(1202.2,t);
  const rebound=.153*sine(632,t)+.071*sine(1472,t)+.049*sine(2918,t);
  const grate=env(t,.0012,.069)+.52*env(t-.041,.001,.043);
  return (a*.562+g*.128)*pulse(t,.014)+(l*.67+b*.36+bell)*grate+
    rebound*env(t-.007,.004,.094);
};
const rubble:Sample=(t,n,l,m,h)=>{
  const burst=pulse(t,.017)+.673*pulse(t-.024,.009)+.352*pulse(t-.059,.019);
  return (l*.81+m*.652+h*.284+n*.083)*burst+(m*.362+h*.282)*env(t-.047,.026,.062);
};
const tread:Sample=(t,g,l,b,a)=>{
  const tap=sine(660,t+Math.sin(t*46)*.00032);
  return (l*.94+b*.631+g*.141)*pulse(t,.026)+tap*.079*env(t-.026,.0012,.046)+
    (a*.51+b*.643)*env(t-.037,.017,.01);
};
const impact:Sample=(t,g,l,b,a)=>{
  const body=fall(t,54.6,161,.019)*env(t,.001,.092);
  const compression=fall(t,83,71,.073)*env(t-.012,.007,.047);
  return stride(t,g,l,b,a)*.81+body*.497+compression*.208+(l*1.03+b*.58)*env(t,.003,.117)+
    grip(t-.034,g,l,b,a)*.396+(a*.24+b*.17)*env(t-.12,.007,.048);
};
const skid:Sample=(t,g,l,b,a)=>{
  const chatter=.69+.24*Math.sin(tau*(71*t-45*t*t))+.148*Math.sin(tau*101*t);
  const chatter2=fall(t,1234,530,.179);
  return ((b*.708+a*.326+g*.047+l*1.03)*chatter+chatter2*.037)*env(t,.011,.228)+
    grip(t,g,l,b,a)*.41;
};

const line:Sample=(t,g,l,b,a)=>{
  const coil=fall(t,698,1446,.084)+.54*fall(t,1203,3301,.065);
  const ratchet=Math.pow(.5+.5*Math.sin(tau*(41*t+38*t*t)),7);
  const guide=sine(237,t)+sine(239.9,t);
  return ((b*.721+a*.41)*(.34+ratchet)+l*.68+coil*.1)*env(t,.004,.114)+
    (a*.768+g*.119)*pulse(t,.011)+guide*.087*env(t-.023,.006,.148)+
    grip(t-.128,g,l,b,a)*.42;
};
const boost:Sample=(t,g,l,b,a)=>{
  const snap=env(t,.001,.021);
  const compression=env(t,.003,.114);
  const blow=env(t-.028,.021,.143);
  const pass=fall(t,52,255,.043);
  const fold=.5+.5*Math.sin(tau*(13*t+63*t*t));
  return (narrowCrack(t)*.16+a*1.08+g*.52)*snap+(pass*.67+l*2.26+b*.356)*compression+
    (l*1.93+b*.622+a*.194*fold)*blow+fall(t,311,1278,.059)*blow*.091;
};
function narrowCrack(t:number):number {
  return sine(2109,t)+sine(3084,t)+sine(4501.4,t)+sine(6709.1,t);
}
const crash:Sample=(t,g,l,b,a)=>{
  const rip=fall(Math.floor(t*2533)/2533,63,597,.031);
  const slice=.5+.5*Math.sign(Math.sin(tau*(13.5*t+94*t*t)));
  return impact(t,g,l,b,a)*.84+((rip*.291+g*.165+a*.34)*slice+l*1.71)*env(t,.003,.1)+
    sine(82,t)*env(t-.025,.002,.056)*.34+grip(t-.078,g,l,b,a)*.31;
};
const reload:Sample=(t,g,l,b,a)=>{
  const rise=Math.sin(tau*(131*t+393*t*t+.032*Math.sin(83*t)));
  const reversal=env(t,.024,.114);
  const tone=sine(311.127,t)+sine(466.164,t)+.39*sine(932.33,t);
  return (l*.78+b*.59+a*.246+rise*.239)*reversal+
    tone*.117*env(t-.128,.015,.154)+grip(t-.144,g,l,b,a)*.82;
};

/** Fictional antagonist states each have an independent, short spectral
 * signature. A telegraph is near the middle of the spectrum to read over
 * the bass and rain; it does not reuse the sound of the resulting event. */
const signal:Sample=(t,_g,l,b,a)=>{
  const a1=env(t,.003,.048),a2=env(t-.068,.0017,.078);
  const first=.261*sine(932.327,t)+.152*sine(1396.913,t)+.059*sine(2793.826,t);
  const reply=.276*sine(1108.73,t)+.104*sine(1661.219,t);
  return a1*first+reply*a2+(b*.43+a*.231+l*.33)*(a1*a1+a2*a2);
};
const warning:Sample=(t,g,l,b,a)=>{
  const rise=sine(349,t,482*t*t)+.39*sine(698,t,981*t*t);
  const step=1-.42*Math.sin(tau*13*t);
  return signal(t,g,l,b,a)*.401+(rise*.207+l*.71+b*.28)*env(t,.033,.254)*step+
    (a*.221+b*.327+fall(t,932,1885,.023)*.143)*env(t-.274,.003,.047);
};
const hammer:Sample=(t,g,l,b,a)=>{
  const riser=sine(127.33,t,279*t*t)+.4*sine(208,t,483*t*t);
  return grip(t,g,l,b,a)*.671+(l*1.1+b*.431+riser*.192)*env(t,.023,.204)+
    .59*metal(t-.139,g,l,b,a)+rush(t,g,l,b,a)*.82;
};
const blink:Sample=(t,g,l,b,a)=>{
  const tail=env(t-.016,.003,.069);
  return (g*.34+a*.98+b*.87)*pulse(t,.0079)+fall(t,97,484,.015)*.552*env(t,.0003,.049)+
    (l*1.189+b*.358+fall(t,749,3610,.018)*.127)*tail+grip(t-.05,g,l,b,a)*.36;
};
const flux:Sample=(t,g,l,b,a)=>{
  const beam=fall(t,596,1761,.111);
  const envelope=env(t,.004,.189);
  return blink(t,g,l,b,a)*.787+((beam+.287*sine(1412,t,beam))*.164+
    b*.368+a*.141+fall(t,71,167,.073)*.319)*envelope;
};
const flare:Sample=(t,g,l,b,a)=>boost(t,g,l,b,a)*.79+
  (l*2.28+b*.572+a*.183+fall(t,59,189,.119)*.438)*env(t,.037,.191);
const shear:Sample=(t,g,l,b,a)=>{
  const blow=env(t,.001,.027);
  const burr=(.5+.5*Math.sin(tau*(217*t-701*t*t)))*env(t-.013,.002,.07);
  const rip=fall(t,136.4,2031,.026)+.43*fall(t,292,3981,.013);
  return (l*1.271+b*.994+a*.712+g*.26+rip*.342)*blow+(b*.83+a*.592+g*.21)*burr
    +fall(t,66,237,.021)*.482*env(t,.003,.068)+.359*metal(t-.045,g,l,b,a);
};
const shatter:Sample=(t,g,l,b,a)=>{
  const tumble=env(t,.002,.086)+.47*env(t-.135,.005,.077)+.16*env(t-.312,.003,.039);
  const glass=.136*sine(2312.5,t)+.128*sine(3188,t)+.145*sine(4922,t)+.099*sine(5217,t);
  const impacts=pulse(t-.115,.013)+.83*pulse(t-.209,.029)+.7*pulse(t-.277,.022)+.41*pulse(t-.408,.03);
  return (g*.32+b*.928+a*.921+l*.806+glass*.463)*tumble+
    (glass+b*.188+a*.411)*impacts+.41*shear(t,g,l,b,a);
};
const core:Sample=(t,g,l,b,a)=>{
  const collapse=fall(t,46,311,.043);
  const echo=env(t-.064,.012,.153);
  return (l*2.74+b*.923+collapse*.553)*env(t,.002,.11)+shear(t,g,l,b,a)*.865+
    (l*1.15+b*.513+a*.23)*echo+.322*grip(t-.152,g,l,b,a);
};
const returnTone:Sample=(t,g,l,b,a)=>.592*shear(t,g,l,b,a)+.773*ring(t,g,l,b,a)+
  (sine(1864.65,t)+.31*sine(2793.83,t))*.179*env(t-.034,.003,.168);
const gate:Sample=(t,g,l,b,a)=>{
  const chord=(x:number,hz:number)=>env(x,.005,.233)*(sine(hz,x)+.24*sine(2.007*hz,x)+.128*sine(3.1*hz,x));
  return .132*chord(t,466.1638)+.123*chord(t-.054,698.4565)+.072*chord(t-.128,932.3275)+
    grip(t,g,l,b,a)*.282;
};
const clear:Sample=(t,g,l,b,a)=>gate(t,g,l,b,a)*.831+
  (sine(155.56,t)+.62*sine(233.082,t)+.267*sine(349.23,t))*env(t,.029,.393)*.173+
  ring(t-.155,g,l,b,a)*.168;
const drop:Sample=(t,_g,l,b,a)=>fall(t,982,1269,.024)*env(t,.001,.046)*.26+
  (a*.827+b*.612+l*.49)*pulse(t,.0096)+sine(826,t)*env(t-.063,.003,.041)*.128;

/** A short, asymmetric air wave and a pitched wake. This is a passing
 * event, not another copy of the emitter's sound. Pan is chosen from the
 * nearest world-space pass, not the much more distant source. */
const whisper:Sample=(t,g,l,b,a)=>{
  const sweep=fall(t,577,2134,.049)+fall(t,1121,3408,.036)*.329;
  const head=env(t,.0027,.041);
  const wake=env(t-.011,.009,.061);
  return (g*.093+b*.582+a*.412+sweep*.123)*head+
    (l*.871+b*.553+fall(t,208,403,.024)*.098)*wake+
    spot(t,.031,.0041)*(a*.429+b*.521);
};
/** Body contact is deliberately separate from the following rebuild
 * glitch. Keep the sub transient short to leave room for the crash. */
const breach:Sample=(t,g,l,b,a)=>{
  const seal=fall(t,76.4,241,.012)*.45+fall(t,143.6,524,.018)*.157;
  const glass=sine(1618,t)+.513*sine(2091.27,t)+.273*sine(3241.55,t);
  const crack=pulse(t,.008)+.418*pulse(t-.016,.009)+.29*pulse(t-.029,.016);
  return (g*.183+b*.617+a*.743)*crack+(l*1.227+seal)*env(t,.001,.069)+
    (glass*.116+b*.303)*env(t-.009,.002,.051)+
    (fall(t,313,109,.091)*.084+a*.129)*env(t-.056,.017,.104);
};
const thrust:Sample=(t,g,l,b,a)=>{
  const air=spot(t,.038,.027)+.348*spot(t,.106,.051);
  const clutch=env(t-.022,.0013,.051);
  return (b*.73+a*.396+g*.055+l*1.566+fall(t,196,723,.062)*.112)*air+
    (l*1.336+fall(t,71.62,127,.021)*.351+g*.12)*clutch+
    grip(t-.082,g,l,b,a)*.32;
};
/** Use the same base before layering a quieter, material-specific
 * return. A wet surface receives a droplet fan, not an extra footstep. */
const ricochet:Sample=(t,g,l,b,a)=>{
  const clink=fall(t,817,3114,.013)+.31*fall(t,1617,3813,.018);
  return (a*.869+b*.765+g*.227+clink*.193)*env(t,.0007,.024)+
    (l*1.1+b*.389+fall(t,103,172,.018)*.183)*env(t-.006,.001,.06)+
    (b*.314+a*.147)*(pulse(t-.086,.017)+.37*pulse(t-.153,.01));
};
const latch:Sample=(t,g,l,b,a)=>{
  const seats=env(t,.0008,.031)+.614*env(t-.061,.0011,.045);
  const damp=sine(198.56,t)+.407*sine(403.92,t)+.174*sine(842.3,t);
  return seats*(g*.182+b*.631+a*.448+l*1.194+fall(t,87,147,.023)*.329)+
    (damp*.136+l*.51)*env(t-.052,.004,.133);
};
/** The lift's short delay and deceleration follow the physical one
 * second travel after the first 100 ms of release. The positive stop
 * is a second event on 'open', never a timer inside the sample. */
const hoist:Sample=(t,g,l,b,a)=>{
  const u=Math.max(0,Math.min(1,t-.1));
  const rate=u*u*(3-2*u);
  const motor=71.72*t+57.3*rate;
  const comb=Math.sin(tau*motor)+.347*Math.sin(tau*2.004*motor)+
    .149*Math.sin(tau*4.011*motor);
  const gate=Math.sin(u*Math.PI);
  const chatter=.717+.241*Math.sin(tau*38*rate);
  return latch(t,g,l,b,a)*.478+gate*chatter*(comb*.186+l*1.29+b*.381+a*.092)+
    (l*.816+b*.41)*env(t-.102,.009,.179);
};

/** Fixed intervals distinguish the two counterplay families regardless
 * of the different playback speeds of the actor's load/scan layers.
 * A short rising fifth is the guard cue. A falling pair of buzzes
 * carries the floor instruction even on small speakers. */
const guard:Sample=(t,_g,l,b,a)=>{
  const p=env(t,.002,.041),q=env(t-.043,.002,.063);
  return p*(.39*sine(879,t)+.109*sine(1762,t)+b*.21)+
    q*(.314*sine(1318.51,t)+.091*sine(2637,t)+a*.113+l*.142);
};
const wave:Sample=(t,g,l,b,a)=>{
  const p=env(t,.007,.11),q=env(t-.191,.009,.196);
  const alarm=(age:number,root:number)=>{
    const h=tau*(age*root+.042*Math.sin(tau*age*27));
    return Math.tanh(1.51*Math.sin(h)+.481*Math.sin(2*h)+.261*Math.sin(4*h));
  };
  return .327*(p*alarm(t,391.995)+q*alarm(t-.191,233.082))+
    (l*1.231+b*.391+g*.069+a*.127)*(p*p+q*q)+
    fall(t-.201,69,173,.026)*.23*env(t-.201,.002,.172);
};
/** Continuous carrier for the sight. A long pre-bent one-shot would
 * commit early if the player slowed time or opened a menu. Let the
 * fixed clock bend this voice and sustain the exact final note. The
 * 1.25 s loop holds an integer cycle count at all three partials. */
export const lockRoot=440;
export const lockHigh=1174.659;
export function sightHz(age:number,duration:number=LOCK_ON.warn):number {
  const span=Math.max(1/120,duration-LOCK_ON.lock);
  const u=Math.max(0,Math.min(1,age/span));
  return lockRoot+(lockHigh-lockRoot)*(u*u*(3-2*u));
}
export const lockLoop:Sample=(t,_grain,l,b,air)=>{
  const phase=tau*lockRoot*t;
  const focus=.891+.109*Math.sin(tau*8*t);
  return focus*(.349*Math.sin(phase)+.053*Math.sin(phase*2+.43)
    +.023*Math.sin(phase*3+.271))+(l*.041+b*.015+air*.006);
};
/** Nearby human-scale Wardens have a lightly sprung cleat. The heavy
 * chassis compresses a piston after the initial impact; two staggered
 * body modes and the locking metallic click keep the weight audible
 * even on small speakers. Film spray is a separate spatial voice so it
 * cannot be mistaken for a third foot or steal the runner's own sole. */
const lightPlant:Sample=(t,g,l,b,a)=>{
  const heel=fall(t,118,128,.012)*env(t,.0017,.033);
  const cleat=env(t-.019,.0014,.046)*(.175*sine(718,t)+b*.593+a*.221);
  return heel*.373+cleat+(b*.375+a*.291+g*.125+l*1.68)*env(t,.0019,.023)+
    (.112*sine(1571,t)+.289*a)*env(t-.055,.0013,.017);
};
const heavyPlant:Sample=(t,g,l,b,a)=>{
  const heel=fall(t,62.41,88.9,.023)*env(t,.0021,.071);
  const body=fall(t,125.87,45.83,.04)*env(t,.003,.082);
  const shaft=env(t-.047,.0032,.065);
  const stop=env(t-.103,.0011,.047);
  const ratchet=(.19*sine(377,t)+.081*sine(751.83,t)+l*.639+b*.412)*shaft;
  return heel*.582+body*.35+ratchet+(.163*sine(1321,t)+.271*b+.141*a)*stop+
    (l*1.41+b*.409+g*.171)*env(t,.001,.029);
};
const splashPlant:Sample=(t,g,l,b,a)=>
  (.573*b+.289*a+.146*g+l*1.341)*env(t,.0034,.033)+
  (b*.379+a*.287)*env(t-.053,.012,.041)+
  (.079*fall(t-.117,833,348,.033)+a*.144)*env(t-.117,.002,.028);
export const districtBank:Bank=[
  ['stride',.231,.384,stride,15,.052],['sole/wet',.239,.212,wet,10,.061],
  ['sole/metal',.422,.254,metal,12,.05],['sole/stone',.321,.262,rubble,10,.051],
  ['sole/rubber',.212,.219,tread,11,.063],['impact',.506,.715,impact,42,.058],
  ['skid',.911,.407,skid,18,.141],['boost',.819,.719,boost,59,.09],
  ['line',.617,.538,line,31,.083],['crash',.401,.751,crash,62,.1],
  ['reload',.822,.461,reload,48,.117],['alert',.461,.391,signal,41,.095,'signal'],
  ['scan',.51,.478,warning,68,.047,'signal'],['load',.561,.593,hammer,68,.048,'signal'],
  ['blink',.319,.709,blink,45,.028],['flux',.814,.591,flux,48,.069],
  ['flare',.921,.711,flare,49,.081],['seam',.366,.84,shear,56,.028],
  ['panel',.731,.723,shatter,43,.05],['core',.874,.741,core,44,.064],
  ['return',1.214,.752,returnTone,74,.063],['gate',1.181,.287,gate,33,.361],
  ['clear',1.856,.405,clear,53,.641],['drip',.264,.136,drop,6,.132,'ambient'],
  ['warning/pass',.352,.565,whisper,75,.044,'signal'],
  ['visor/strike',.452,.681,breach,81,.083],
  ['actor/release',.411,.577,thrust,52,.026],
  ['surface/contact',.331,.472,ricochet,39,.034],
  ['exit/stop',.601,.682,latch,49,.079],['exit/raise',1.12,.638,hoist,48,.16],
  ['warning/guard',.278,.343,guard,79,.053,'signal'],
  ['warning/wave',.822,.531,wave,82,.10,'signal'],
  ['warning/lock',1.35,.251,lockLoop,81,0,'signal',.1],
  ['plant/light',.202,.30,lightPlant,13,.089,'steps'],
  ['plant/heavy',.438,.537,heavyPlant,32,.089,'steps'],
  ['plant/spray',.247,.214,splashPlant,9,.147,'steps'],
];

export function footsteps(surface:SurfaceMaterial|undefined,onWall:boolean):string {
  if (onWall) return 'sole/metal';
  switch(surface) {
    case 'wetAsphalt':return 'sole/wet';
    case 'metal':case 'glass':case 'neon':case 'energy':return 'sole/metal';
    case 'plastic':case 'carbon':case 'flesh':return 'sole/rubber';
    default:return 'sole/stone';
  }
}
