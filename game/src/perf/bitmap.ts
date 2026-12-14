/** Shared surface decoder. A material worker owns a whole 3-layer array
 * until all layers match their source contract. This keeps the 201 MiB
 * upload buffer off the presentation thread and avoids copying canvases
 * between workers. The identical implementation also handles browsers
 * where a Content Security Policy disallows blob-backed workers. */
export type BitmapKind='png'|'webp';
export type BitmapInput=Uint8Array<ArrayBuffer>;
export interface DecodeBatch {
  id:number;
  kind:BitmapKind;
  edge:1024|2048|4096;
  layers:BitmapInput[];
}
export type BatchReply={id:number;pixels:Uint8Array<ArrayBuffer>}|{id:number;error:string};

export function assertBitmap(bytes:Uint8Array,kind:BitmapKind):void {
  if(bytes.byteLength<29)throw Error('Incomplete surface');
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(kind==='webp') {
    // Lossless, opaque VP8L only. This is an early mix-up check, not an
    // image parser. The encoder and sealed release verify full SHA-256.
    const wh=d.getUint32(21,true);
    if(d.getUint32(0)!==0x52494646||d.getUint32(4,true)+8!==bytes.length||
        d.getUint32(8)!==0x57454250||d.getUint32(12)!==0x5650384c||
        bytes[20]!==47||(wh&16383)!==4095||((wh>>>14)&16383)!==4095||
        (wh>>>28)!==0)throw Error('Expected a lossless 4096 RGB surface');
  } else if(kind!=='png'||d.getUint32(0)!==0x89504e47||d.getUint32(4)!==0x0d0a1a0a||
      d.getUint32(12)!==0x49484452||d.getUint32(16)!==4096||d.getUint32(20)!==4096||
      bytes[24]!==8||bytes[25]!==2)throw Error('Expected an original 4096 RGB surface');
}

export class BitmapSheet {
  private canvas?:OffscreenCanvas;
  private surface?:OffscreenCanvasRenderingContext2D;
  async decode({layers,edge,kind}:DecodeBatch):Promise<Uint8Array<ArrayBuffer>> {
    if(layers.length!==3||![1024,2048,4096].includes(edge))throw Error('Invalid surface shape');
    for(const bytes of layers)assertBitmap(bytes,kind);
    if(!this.canvas||this.canvas.width!==edge) {
      this.dispose();
      this.canvas=new OffscreenCanvas(edge,edge);
      const ctx=this.canvas.getContext('2d',{willReadFrequently:true,alpha:false});
      if(!ctx)throw Error('Cannot initialize surface staging');
      ctx.imageSmoothingEnabled=true;
      ctx.imageSmoothingQuality='high';
      this.surface=ctx;
    }
    const stride=edge*edge*4;
    const result=new Uint8Array(stride*layers.length);
    // Do not let colour management, premultiplication or a texture
    // loader invert the Y axis twice. The source arrays live in bind
    // UV space and base colour alone is marked SRGB at GPU upload.
    for(let i=0;i<layers.length;i++) {
      const blob=new Blob([layers[i]],{type:'image/'+kind});
      const bitmap=await createImageBitmap(blob,{premultiplyAlpha:'none',colorSpaceConversion:'none',
        imageOrientation:'flipY',resizeWidth:edge,resizeHeight:edge,resizeQuality:'high'});
      try {
        if(bitmap.width!==edge||bitmap.height!==edge)throw Error('Unexpected image dimensions');
        this.surface!.drawImage(bitmap,0,0);
        const pixels=this.surface!.getImageData(0,0,edge,edge).data;
        if(pixels.byteLength!==stride)throw Error('Surface readback incomplete');
        result.set(pixels,i*stride);
      } finally {bitmap.close();}
    }
    return result;
  }
  dispose():void {
    if(this.canvas)this.canvas.width=this.canvas.height=1;
    this.canvas=undefined;this.surface=undefined;
  }
}
