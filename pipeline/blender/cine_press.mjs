/** The negative: WebGPU canvas → Kiln's same-task 2D copy → RGBA.
 * For a sheet or visor, use Chromium's lossless compositor output.
 * No page timer, recorder frame dropping, second renderer, JPEG intermediate,
 * super-resolution, interpolator, stock footage or synthetic motion blur.
 *
 * Frames stay on the rendering worker. The local, single-frame pipe only
 * accepts the origin serving the private production game. It never serves
 * files and has no mechanism for accepting a path supplied by the client.
 */
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import sharp from 'sharp';

export const picture={width:1920,height:1080};
export const fps=60;
const {width,height}=picture;
const bytes=width*height*4;
const raw={width,height,channels:4};
const unit=x=>Math.min(1,Math.max(0,x));
const round=x=>Math.round(x*1000)/1000;
const fraction=(a,b)=>round(a/Math.max(1,b));
const percentile=(values,q)=>{
  if (!values.length) return 0;
  const copy=values.slice().sort((a,b)=>a-b);
  return round(copy[Math.min(copy.length-1,Math.floor(copy.length*unit(q)))]);
};

export const clean=x=>String(x).split('\n')[0].replace(/(?:https?|data|blob):\S+/g,'[resource]')
  .replace(/(?:bearer|password|secret|api[-_ ]?key|token)\s*[:=]?\s*\S+/gi,'[redacted]')
  .replace(/[a-z0-9/_+=.-]{32,}/gi,'[opaque]').slice(0,375);

/** One 1080p frame into a constant-frame-rate NVENC stream. The encoder
 * receives every byte of every frame. A blocked encoder back-pressures
 * the page; allow at most one immutable exposure in flight. */
class Encoder {
  constructor(destination,frames,rate) {
    this.frames=frames;
    this.written=0;
    this.tail='';
    this.problem='';
    const args=['-hide_banner','-loglevel','warning','-nostdin','-y',
      '-threads','2','-filter_threads','2','-f','rawvideo','-pixel_format','rgba',
      '-video_size',width+'x'+height,'-framerate',String(fps),'-i','pipe:0','-an',
      '-vf','scale=in_range=pc:out_range=tv:out_color_matrix=bt709:flags=lanczos+accurate_rnd+full_chroma_inp,format=yuv420p',
      '-c:v','h264_nvenc','-preset','p5','-tune','hq','-profile:v','high','-g','60',
      '-rc','vbr','-cq',String(rate),'-b:v','0','-spatial-aq','1','-aq-strength','7',
      '-rc-lookahead','16','-bf','3','-pix_fmt','yuv420p','-colorspace','bt709',
      '-color_primaries','bt709','-color_trc','bt709','-color_range','tv','-fps_mode','passthrough',
      '-video_track_timescale','60000','-movflags','+faststart','-map_metadata','-1',destination];
    this.process=spawn('nice',['-n','15','ffmpeg',...args],{stdio:['pipe','ignore','pipe']});
    this.stream=this.process.stdin;
    this.stream.on('error',err=>{this.problem=clean(err.message);});
    this.process.stderr.on('data',b=>{this.tail=(this.tail+b.toString('utf8')).slice(-3400);});
    this.done=new Promise(resolve=>{
      this.process.once('error',err=>{this.problem=clean(err.message);resolve(127);});
      this.process.once('close',code=>resolve(code));
    });
  }
  explain() {
    const detail=this.tail.trim().split('\n').slice(-5).map(clean).join(' ');
    return (this.problem+' '+detail).trim();
  }
  async write(b) {
    if (this.problem||!this.stream.writable) throw new Error('Encoder closed: '+this.explain());
    if (b.length!==bytes) throw new Error('Bad raster extent '+b.length);
    if (this.written>=this.frames) throw new Error('Extra picture');
    await new Promise((resolve,reject)=>this.stream.write(b,e=>e?reject(e):resolve()));
    this.written++;
  }
  async close() {
    this.stream.end();
    const code=await this.done;
    if (code!==0||this.problem) throw new Error('NVENC failed: '+this.explain());
    if (this.written!==this.frames) throw new Error('Unexpected frame count '+this.written+'/'+this.frames);
    return this.explain();
  }
}

/** Visibility and color calibration happen in the real browser. Keep
 * the mirror exactly under the DOM and in the same stacking context
 * as #game. Its backing store is not allowed to follow render scaling.
 */
async function connect(page,origin) {
  const sizes=await page.evaluate(({width,height,origin})=>{
    const k=window.__kiln,main=document.getElementById('game');
    if (!main||k.state().render.backend!=='webgpu') throw new Error('No WebGPU canvas');
    const rect=main.getBoundingClientRect();
    const css=getComputedStyle(main);
    const mirror=document.createElement('canvas');
    mirror.width=width;mirror.height=height;
    mirror.setAttribute('aria-hidden','true');
    mirror.setAttribute('data-kiln-capture','negative');
    Object.assign(mirror.style,{position:'fixed',top:rect.top+'px',left:rect.left+'px',border:'0',
      margin:'0',padding:'0',maxWidth:'none',maxHeight:'none',pointerEvents:'none',display:'block',
      width:rect.width+'px',height:rect.height+'px',visibility:css.visibility,zIndex:css.zIndex,
      imageRendering:css.imageRendering,opacity:css.opacity});
    const copy=mirror.getContext('2d',{alpha:true,willReadFrequently:true});
    main.after(mirror);
    k.grab2d=mirror;
    k.grab=true;
    // A few headless Vulkan builds expose a valid same-task PNG and
    // nonetheless return a transparent drawImage(WebGPU canvas). Three
    // already configured this surface with COPY_SRC. On our PRIVATE
    // destination context only, queue a read of the original texture
    // in the harness's normal, synchronous grab2d callback. Do not
    // replace a renderer, alter its usage, insert a draw or patch a
    // prototype. Keep the DOM mirror for the actual visor and title.
    const screen=main.getContext('webgpu');
    const config=screen?.getConfiguration?.();
    const aligned=width*4%256===0;
    const canRead=aligned&&config?.device&&['bgra8unorm','rgba8unorm'].includes(config.format)&&
      !!(config.usage&GPUTextureUsage.COPY_SRC);
    const draw=copy.drawImage.bind(copy);
    let pending=null,failed=false;
    const depositor={mode:canRead?'device':'canvas',format:config?.format??'unknown'};
    const scratch=canRead?config.device.createBuffer({size:width*height*4,
      label:'Kiln negative transport',usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}):null;
    const frame=copy.createImageData(width,height);
    const data=new Uint32Array(frame.data.buffer);
    const sendToHost=()=>{
      if (pending) throw new Error('Previous exposure still mapped');
      const device=config.device;
      const encoder=device.createCommandEncoder({label:'Read presented picture'});
      encoder.copyTextureToBuffer({texture:screen.getCurrentTexture()},
        {buffer:scratch,bytesPerRow:width*4,rowsPerImage:height},{width,height});
      device.queue.submit([encoder.finish()]);
      pending=scratch.mapAsync(GPUMapMode.READ).then(()=>{
        try {
          const words=new Uint32Array(scratch.getMappedRange());
          if (config.format==='bgra8unorm') for (let i=0;i<words.length;i++) {
            const v=words[i];
            data[i]=(v&0xff00ff00)|((v>>16)&255)|((v&255)<<16);
          } else data.set(words);
        } finally {scratch.unmap();}
      }).catch(()=>{failed=true;});
    };
    if (canRead) copy.drawImage=(image,...args)=>{
      if (image!==main) return draw(image,...args);
      try {sendToHost();} catch {failed=true;}
    };
    window.__readFilm=async()=>{
      if (depositor.mode==='device') {
        await pending;
        if (!pending||failed) throw new Error('No mapped film exposure');
        pending=null;
        copy.putImageData(frame,0,0);
      } else if (depositor.mode==='png') {
        const image=new Image();
        image.src=k.lastFrame;
        await image.decode();
        draw(image,0,0);
      }
    };
    window.__chooseTransport=async()=>{
      try {await window.__readFilm();}
      catch {failed=true;}
      return {...depositor,failed};
    };
    window.__certifiedPng=async()=>{
      pending=null;
      if (scratch) scratch.destroy();
      copy.drawImage=(image,...args)=>{if (image!==main) draw(image,...args);};
      depositor.mode='png';
      k.grab=true;
      await window.__readFilm();
    };
    window.__sendNegative=async(index,output=copy)=>{
      const raster=depositor.mode==='device'&&output===copy?frame.data:
        output.getImageData(0,0,width,height).data;
      // Keep the full image out of the inspector's network event text.
      // A typed-array POST is also serialized into Network.requestWillBeSent
      // as strings and base64; a Blob is still the identical 8,294,400
      // bytes on the wire but does not duplicate them as CDP data.
      // The URL is single-use and the receiver always replies no-store.
      const payload=new Blob([raster]);
      const response=await fetch(origin+'/frame/'+index,{method:'POST',body:payload,
        credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
      if (response.status!==204) throw new Error('Local encoder refused '+index+' status '+response.status);
    };
    // Creating a Blob synchronously snapshots all 8,294,400 bytes. The
    // draw surface can now change without invalidating a single pixel
    // on the way to the writer. A second snapshot is prohibited until
    // the first one has reached the encoder and been acknowledged.
    let flight=null;
    window.__latchNegative=(index,credit)=>{
      if (flight!==null) throw new Error('Raster flight is already occupied');
      const send=window.__sendNegative(index,credit?window.__creditInk:copy);
      // Register the rejection handler immediately, not at the end of
      // the next draw. The writer will raise the error on collection.
      flight={index,answer:send.then(()=>null,e=>String(e?.message??e))};
      return index;
    };
    window.__collectNegative=async index=>{
      if (flight===null||flight.index!==index) throw new Error('No matching image in flight');
      const problem=await flight.answer;
      flight=null;
      if (problem!==null) throw new Error(problem);
      return index;
    };
    return {css:[rect.x,rect.y,rect.width,rect.height],backing:[main.width,main.height],
      dpr:window.devicePixelRatio,viewport:[innerWidth,innerHeight]};
  },{width,height,origin});
  if (sizes.backing[0]!==width||sizes.backing[1]!==height||sizes.dpr!==1||
      sizes.viewport[0]!==width||sizes.viewport[1]!==height||
      sizes.css.some((n,i)=>n!==[0,0,width,height][i])) throw new Error('Not native 1080p');
  const check=await page.evaluate(async()=>{
    const k=window.__kiln;
    await k.snap(1);
    const transport=await window.__chooseTransport();
    const copy=k.grab2d;
    const {width,height}=copy;
    if (!k.lastFrame.startsWith('data:image/png;')) throw new Error('Cannot calibrate the game canvas');
    const check=new Image();
    check.src=k.lastFrame;
    await check.decode();
    const ref=document.createElement('canvas');
    ref.width=width;ref.height=height;
    const dc=ref.getContext('2d',{willReadFrequently:true});
    dc.drawImage(check,0,0);
    const original=dc.getImageData(0,0,width,height).data;
    const test=()=>{
      const current=copy.getContext('2d').getImageData(0,0,width,height).data;
      let changed=0,worst=0,power=0;
      for (let i=0;i<current.length;i++) {
        const delta=Math.abs(original[i]-current[i]);
        if (delta) changed++;
        if (delta>worst) worst=delta;
        if ((i&3)!==3) power+=current[i];
      }
      return {changed,worst,bytes:current.length,mean:power/(width*height*3)};
    };
    const first=test();
    let current=first;
    if (transport.failed||first.changed||first.mean<3) {
      await window.__certifiedPng();
      current=test();
      transport.initial=transport.mode;
      transport.mode='png';
      transport.first=first;
    }
    const panels=['visor','front'].every(id=>{
      const above=document.getElementById(id);
      if (!above) return false;
      const z=el=>Number.parseInt(getComputedStyle(el).zIndex,10)||0;
      return !!(copy.compareDocumentPosition(above)&Node.DOCUMENT_POSITION_FOLLOWING)&&z(above)>=z(copy);
    });
    k.grab=transport.mode==='png';k.lastFrame='';
    return {...current,panels,transport};
  });
  if (check.changed||!check.panels||check.bytes!==bytes||check.mean<3)
    throw new Error('Cannot certify WebGPU copy: '+JSON.stringify(check));
  return {...sizes,...check};
}

/** Small witness samples of the actual uncompressed feed. Adjacent
 * hashes are for equality, not for perceptual assertions; inspect the
 * contact sheet and movie as well. */
class Densitometer {
  constructor() {
    this.frames=0;
    this.equal=[];
    this.longest=0;
    this.run=0;
    this.min=Infinity;this.max=-Infinity;
    this.values=[];
    this.dark=[];
    this.prior='';
  }
  read(b,tag) {
    const hash=createHash('sha256').update(b).digest('hex');
    if (hash===this.prior) {
      this.equal.push(this.frames);
      this.run++;
    } else this.run=0;
    this.longest=Math.max(this.longest,this.run);
    this.prior=hash;
    let sum=0,bright=0,n=0;
    for (let y=7;y<height;y+=13) for (let x=3;x<width;x+=17) {
      const i=4*(x+y*width);
      sum+=.2126*b[i]+.7152*b[i+1]+.0722*b[i+2];
      if (b[i]+b[i+1]+b[i+2]>250) bright++;
      n++;
    }
    const mean=sum/n;
    this.min=Math.min(this.min,mean);this.max=Math.max(this.max,mean);
    if (mean<1.8||bright<6) this.dark.push(this.frames);
    this.values.push([this.frames,tag,round(mean),bright]);
    this.frames++;
  }
  report() {
    return {frames:this.frames,equal:this.equal,longest:this.longest,meanMin:round(this.min),
      meanMax:round(this.max),dark:this.dark};
  }
}

export async function createPress(page,root,source,frameCount,rate=16,stills=false,overlap=false,setEncoder) {
  sharp.concurrency(1);
  const dens=new Densitometer();
  const output=join(root,'negative.mp4');
  const stage=stills?null:new Encoder(output,frameCount,rate);
  const marks={raw:[],dom:[],prep:[],upload:[],ink:[],latch:[],collect:[]};
  const cdp=await page.context().newCDPSession(page);
  const ready=new URL(source).origin;
  const server=createServer();
  let active=false,failed=null,next=null,inFlight=null,acknowledged=0;
  async function accept(raster) {
    if (!next||next.index!==dens.frames) throw new Error('Unexpected picture at '+dens.frames);
    if (raster.length!==bytes) throw new Error('Short read: '+raster.length);
    dens.read(raster,next.tag);
    if (stage) await stage.write(raster);
    if (next.name) {
      // Lossless in the film. The compact external inspection still is
      // deliberately down-sized and never used in the delivery path.
      const file=join(root,next.name+'.jpg');
      await sharp(raster,{raw}).resize(1280,720,{kernel:'lanczos3'}).jpeg({
        quality:94,chromaSubsampling:'4:4:4'}).toFile(file);
    }
    marks[next.dom?'dom':'raw'].push(performance.now()-next.start);
    next=null;
  }
  async function collect() {
    const current=inFlight;
    if (!current) return;
    const ready=performance.now();
    try {
      if (current.done) {
        const failure=await current.done;
        if (failure!==null) throw failure;
      } else {
        const id=await page.evaluate(index=>window.__collectNegative(index),current.index);
        if (id!==current.index) throw new Error('Submission acknowledgement ID mismatch');
      }
      if (next!==null||active||dens.frames!==current.index+1||acknowledged!==current.index)
        throw new Error('No frame acknowledgement at '+current.index);
      acknowledged++;
    } catch(e) {
      throw failed??e;
    } finally {
      marks.collect.push(performance.now()-ready);
      inFlight=null;
    }
  }
  server.on('request',async(req,res)=>{
    if (req.headers.origin!==ready) return res.writeHead(403).end();
    res.setHeader('Access-Control-Allow-Origin',ready);
    res.setHeader('Cache-Control','no-store');
    if (req.method==='OPTIONS') {
      res.setHeader('Access-Control-Allow-Methods','POST');
      res.setHeader('Access-Control-Allow-Headers','Content-Type,Cache-Control,Pragma');
      return res.writeHead(204).end();
    }
    if (req.method!=='POST'||active||!next||req.url!=='/frame/'+dens.frames||
        Number(req.headers['content-length'])!==bytes) return res.writeHead(400).end();
    active=true;
    try {
      const ready=performance.now();
      marks.prep.push(ready-next.start);
      const b=Buffer.allocUnsafe(bytes);
      let n=0;
      for await (const part of req) {
        if (part.length+n>bytes) throw new Error('Frame overrun');
        part.copy(b,n);n+=part.length;
      }
      if (n!==bytes) throw new Error('Frame underrun');
      const received=performance.now();
      marks.upload.push(received-ready);
      await accept(b);
      marks.ink.push(performance.now()-received);
      res.writeHead(204).end();
    } catch(e) {
      failed=e;
      res.writeHead(500).end();
    } finally {
      active=false;
    }
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  let closed=false;
  async function stop() {
    if (closed) return;
    closed=true;
    let terminal=null;
    try {await collect();} catch(e) {terminal=e;}
    await new Promise(resolve=>server.close(resolve));
    await cdp.detach().catch(()=>{});
    let result;
    if (stage) {
      try {result=await stage.close();} catch(e) {terminal??=e;}
    }
    if (terminal) throw terminal;
    return result;
  }
  try {
    const origin='http://127.0.0.1:'+server.address().port;
    setEncoder(origin);
    const check=await connect(page,origin);
    return {
      calibration:check,
      async take({dom=false,credit=false,tag,name=null}) {
        await collect();
        if (next!==null||acknowledged!==dens.frames) throw new Error('Prior image incomplete');
        if (!/^[a-zA-Z0-9-]{1,60}$/.test(tag)||
            (name&&!/^[a-zA-Z0-9-]{1,88}$/.test(name))) throw new Error('Bad slate');
        const start=performance.now();
        const index=dens.frames;
        next={index,tag,name,start,dom};
        if (dom) {
          const shot=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true,
            optimizeForSpeed:true,captureBeyondViewport:false});
          const b=Buffer.from(shot.data,'base64');
          if (b.readUInt32BE(16)!==width||b.readUInt32BE(20)!==height) throw new Error('Rescaled HUD');
          // CDP's PNG has its own backing store. Never issue a second
          // screenshot while its predecessor is being decoded or inked.
          const done=sharp(b).ensureAlpha().raw().toBuffer().then(accept)
            .then(()=>null,e=>e??new Error('Compositor readback failed'));
          inFlight={index,done};
        } else {
          try {
            const id=await page.evaluate(({index,credit})=>window.__latchNegative(index,credit),
              {index,credit});
            if (id!==index) throw new Error('Raster latch mismatch');
            inFlight={index};
          } catch(e) {throw failed??e;}
        }
        marks.latch.push(performance.now()-start);
        if (!overlap) await collect();
      },
      collect,
      get frame(){return acknowledged;},
      get density(){return dens.values;},
      close:stop,
      state(){
        const stats=records=>({frames:records.length,
          averageMs:fraction(records.reduce((sum,x)=>sum+x,0),records.length),
          p50Ms:percentile(records,.5),p95Ms:percentile(records,.95)});
        return {...dens.report(),acknowledged,overlap,outstanding:inFlight===null?0:1,
          clock:Object.fromEntries(Object.entries(marks).map(([k,t])=>[k,stats(t)])),
          codec:stage?'h264_nvenc':'proofs only',quality:rate};
      },
    };
  } catch (error) {
    await stop().catch(()=>{});
    throw error;
  }
}
