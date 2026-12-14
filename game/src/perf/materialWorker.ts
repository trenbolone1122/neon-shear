import {BitmapSheet,type BatchReply,type DecodeBatch} from './bitmap';
const sheet=new BitmapSheet();
const thread=self as unknown as {
  postMessage(data:BatchReply|{ready:boolean},transfer?:Transferable[]):void;
  onmessage:(event:MessageEvent<DecodeBatch>)=>void;
};
let busy=false;
thread.onmessage=async({data})=>{
  if(busy) {
    thread.postMessage({id:data.id,error:'A material is already decoding'});
    return;
  }
  busy=true;
  try {
    const pixels=await sheet.decode(data);
    thread.postMessage({id:data.id,pixels},[pixels.buffer]);
  } catch(error) {
    thread.postMessage({id:data.id,error:error instanceof Error?error.message:'Material decode failed'});
  } finally {busy=false;}
};
// A blocked worker never takes ownership of source bytes. No transfers
// until this acknowledgement arrives, so inline fallback remains exact.
thread.postMessage({ready:typeof OffscreenCanvas!=='undefined'&&typeof createImageBitmap==='function'});
