/** The end board uses the same cut-path lettering that appears on the
 * real title. Copy only the silhouette from the loaded game's SVG. The
 * wash, ink and reflected sweep are deterministic editorial layers,
 * isolated to the six-second end board, never in the gameplay footage. */
export async function signPainter() {
  const source=document.getElementById('signature');
  if (!source) throw new Error('Missing game signature');
  const canvas=document.createElement('canvas');
  canvas.width=1920;canvas.height=1080;
  const c=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  window.__creditInk=c;
  const plate=new Image();
  const xml='<svg xmlns="http://www.w3.org/2000/svg" width="2280" height="376" '+
    'viewBox="0 0 570 94" color="#6dffff">'+source.innerHTML+'</svg>';
  plate.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(xml);
  await plate.decode();
  const bloom=document.createElement('canvas');
  bloom.width=1472;
  bloom.height=390;
  const dc=bloom.getContext('2d');
  dc.filter='blur(19px)';
  dc.globalAlpha=.49;
  dc.drawImage(plate,110,92,1252,206);
  dc.filter='blur(5px)';
  dc.globalAlpha=.28;
  dc.drawImage(plate,110,92,1252,206);
  const part=document.createElement('canvas');
  part.width=1460;
  part.height=260;
  const ink=part.getContext('2d');
  const eased=f=>f*f*(3-2*f);
  const norm=x=>Math.min(1,Math.max(0,x));
  let seed=394821;
  const next=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const droplets=Array.from({length:214},()=>({
    x:next()*2230,y:next()*1400,dist:next(),drift:next(),kind:next()}));
  const haze=c.createRadialGradient(950,480,50,960,540,950);
  haze.addColorStop(0,'#071b29');haze.addColorStop(.45,'#06101d');
  haze.addColorStop(.92,'#020710');haze.addColorStop(1,'#02050b');
  const frame=window.__kiln.grab2d;
  const back=document.createElement('canvas');
  back.width=960;back.height=540;
  let past=false;
  window.__writeSign=(index,count)=>{
    if (!past) {
      const b=back.getContext('2d');
      b.filter='blur(11px)';
      b.drawImage(frame,-36,-20,1032,580);
      past=true;
    }
    const t=index/60,age=index/Math.max(1,count-1);
    const reveal=eased(norm((t-.037)/.537));
    const fade=1-eased(norm((age-.841)/.158));
    const amount=.123*(1-eased(norm(t/3.135)));
    c.globalAlpha=1;
    c.globalCompositeOperation='source-over';
    c.fillStyle=haze;c.fillRect(0,0,1920,1080);
    if (amount>0) {
      c.globalAlpha=amount;
      const f=1+.057*age;
      c.drawImage(back,960-960*f,540-540*f,1920*f,1080*f);
    }
    c.lineCap='round';
    for (const p of droplets) {
      const move=(p.y+t*(213+235*p.dist))%1400;
      const y=move-160,x=p.x-.155*move-.003*t;
      const span=11+23*p.dist;
      if (x<-40||x>1960) continue;
      const quiet=.25+.75*norm((Math.abs(y-540)-97)/155);
      c.globalAlpha=(.013+.063*p.dist)*quiet*(.83+.17*Math.sin(t*1.91+p.drift*12));
      c.strokeStyle=p.kind>.89?'#ff9357':'#3acafc';
      c.lineWidth=.66+p.dist*.52;
      c.beginPath();c.moveTo(x,y);c.lineTo(x-.155*span,y+span);c.stroke();
    }
    c.save();
    c.translate(960,541);
    const scale=.945+.079*eased(norm(t/1.5))-.017*age;
    c.scale(scale,scale);
    c.globalCompositeOperation='lighter';
    c.globalAlpha=reveal*(.415+.143*Math.sin(t*1.42));
    c.drawImage(bloom,-736,-195);
    ink.clearRect(0,0,1460,260);
    ink.globalCompositeOperation='source-over';
    ink.drawImage(plate,104,27,1252,206);
    ink.globalCompositeOperation='source-atop';
    const x=1850*norm((t-.26)/1.496)-154;
    const sweep=ink.createLinearGradient(x-161,28,x+138,87);
    sweep.addColorStop(0,'rgba(255,255,255,0)');
    sweep.addColorStop(.42,'rgba(245,255,255,.37)');
    sweep.addColorStop(.58,'rgba(255,255,255,.8)');
    sweep.addColorStop(.68,'rgba(255,255,255,.19)');
    sweep.addColorStop(1,'rgba(255,255,255,0)');
    ink.fillStyle=sweep;ink.fillRect(0,0,1460,260);
    c.globalAlpha=1;
    c.globalCompositeOperation='source-over';
    const left=-69-715*reveal,right=-69+862*reveal;
    c.beginPath();
    c.moveTo(left+20,-134);c.lineTo(right+20,-134);
    c.lineTo(right-20,134);c.lineTo(left-20,134);
    c.closePath();c.clip();
    c.drawImage(part,-730,-130);
    c.restore();
    c.globalAlpha=1-fade;
    c.fillStyle='#000000';c.fillRect(0,0,1920,1080);
    c.globalAlpha=1;
  };
}
