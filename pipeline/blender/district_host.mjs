/**
 * Private loopback replica of the measured parts of the preview host.
 * No application middleware, injected imports, compression of binary
 * parts, service worker or rewrite of the game's own HTML. The outer
 * page creates the opaque origin by using the host's exact sandbox.
 */
import {createServer} from 'node:http';
import {statSync,realpathSync,createReadStream} from 'node:fs';
import {extname,resolve,sep} from 'node:path';
import {createGzip} from 'node:zlib';
import {pipeline} from 'node:stream';

export const restrictions='allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads';
const utf='; charset=utf-8';
const media={
  '.html':'text/html'+utf,'.json':'application/json'+utf,
  '.js':'text/javascript'+utf,'.mjs':'text/javascript'+utf,'.css':'text/css'+utf,
  '.svg':'image/svg+xml','.glb':'model/gltf-binary','.ktx2':'image/ktx2',
  '.webp':'image/webp','.avif':'image/avif','.wasm':'application/wasm',
  '.woff2':'font/woff2','.otf':'font/otf','.ttf':'font/ttf','.png':'image/png',
  '.jpg':'image/jpeg','.mp3':'audio/mpeg','.ogg':'audio/ogg','.wav':'audio/wav',
};
export async function previewServer(dir,viewport,search) {
  const root=realpathSync(dir);
  if(!Number.isInteger(viewport.width)||!Number.isInteger(viewport.height)||
      !['','?webgl'].includes(search)) throw Error('Invalid private frame configuration');
  const page=Buffer.from('<!doctype html><html><head><meta charset="utf-8"><title>Frame test</title>'+
    '<link rel="icon" href="data:,"><style>html,body,iframe{display:block;margin:0;padding:0;'+
    'border:none;overflow:hidden}</style></head><body>'+
    '<iframe name="district" title="District" sandbox="'+restrictions+
    '" width="'+viewport.width+'" height="'+viewport.height+
    '" src="./'+search+'"></iframe></body></html>');
  const stats={requests:0,cors:0,opaque:0,gzip:0,parts:0,failures:0};
  const server=createServer((req,res)=>{
    const cors={
      'Access-Control-Allow-Origin':'*',
      'Access-Control-Allow-Methods':'GET, HEAD, OPTIONS',
      'Access-Control-Allow-Headers':'Content-Type, Range',
      'Cross-Origin-Resource-Policy':'cross-origin',
    };
    const fail=status=>{stats.failures++;res.writeHead(status,cors).end();};
    if(req.method==='OPTIONS')return res.writeHead(204,cors).end();
    if(req.method!=='GET'&&req.method!=='HEAD')return fail(405);
    if(req.url==='/private-host.html') {
      res.writeHead(200,{'Cache-Control':'no-store','Content-Type':media['.html'],
        'Content-Length':page.length});
      return res.end(req.method==='HEAD'?undefined:page);
    }
    let file,stat;
    try {
      const path=decodeURIComponent(new URL(req.url,'http://127.0.0.1/').pathname);
      const requested=resolve(root,'.'+(path.endsWith('/')?path+'index.html':path));
      if(!requested.startsWith(root+sep))return fail(403);
      file=realpathSync(requested);
      if(!file.startsWith(root+sep))return fail(403);
      stat=statSync(file);
      if(!stat.isFile())return fail(404);
    } catch {return fail(404);}
    const ext=extname(file).toLowerCase();
    const gzip=/^\.(js|mjs|json|svg|css)$/.test(ext)&&
      /(?:^|[ ,])gzip\b/.test(req.headers['accept-encoding']??'');
    stats.requests++;
    if(req.headers.origin!==undefined)stats.cors++;
    if(req.headers.origin==='null')stats.opaque++;
    if(gzip)stats.gzip++;
    if(/^\.p\d+$/.test(ext))stats.parts++;
    const cache=ext==='.html'?'no-store':
      'public, max-age='+(/^\.(js|css|svg|bin)$/.test(ext)?14400:3600);
    res.writeHead(200,{...cors,'Content-Type':media[ext]??'application/octet-stream',
      'Cache-Control':cache,'Vary':'Accept-Encoding',
      ...(gzip?{'Content-Encoding':'gzip'}:{'Content-Length':stat.size})});
    if(req.method==='HEAD')return res.end();
    pipeline(createReadStream(file),...(gzip?[createGzip()]:[]),res,error=>{
      if(error&&error.code!=='ERR_STREAM_PREMATURE_CLOSE')stats.failures++;
    });
  });
  await new Promise((ok,fail)=>{
    server.once('error',fail);
    server.listen(0,'127.0.0.1',ok);
  });
  return {stats,url:'http://127.0.0.1:'+server.address().port+'/',
    close:()=>new Promise(ok=>server.close(ok))};
}
