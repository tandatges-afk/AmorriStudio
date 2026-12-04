import {createHash} from 'node:crypto';
import {mkdtemp,open,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {mediaKind} from './universe.mjs';
export const MAX_UNIVERSE_BYTES=400*1024*1024;
export class UploadError extends Error {constructor(status,message){super(message);this.status=status}}
export async function stageUniverseUpload(body,len,mime){
 if(!Number.isSafeInteger(len)||len<1||len>MAX_UNIVERSE_BYTES)throw new UploadError(413,'Mỗi tệp tối đa 400 MiB, cần có Content-Length.');
 if(!body)throw new UploadError(400,'Thiếu dữ liệu tệp.');
 if(!['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm'].includes(mime))throw new UploadError(415,'Định dạng media không hỗ trợ.');
 const dir=await mkdtemp(join(tmpdir(),'amorri-universe-'));const path=join(dir,'media');
 const cleanup=()=>rm(dir,{recursive:true,force:true});
 let reader,handle,done=false;const hash=createHash('sha256'),head=Buffer.alloc(12);let total=0,kind;
 try{
  handle=await open(path,'wx',0o600);reader=body.getReader();
  for(;;){const chunk=await reader.read();if(chunk.done){done=true;break}const bytes=chunk.value;
   if(total+bytes.byteLength>len||total+bytes.byteLength>MAX_UNIVERSE_BYTES)throw new UploadError(413,'Kích thước tệp vượt giới hạn.');
   if(total<12)head.set(bytes.subarray(0,12-total),total);
   total+=bytes.byteLength;
   if(total>=12&&!kind){try{kind=mediaKind(head,mime)}catch{throw new UploadError(415,'Nội dung media không hợp lệ.')}}
   hash.update(bytes);await handle.writeFile(bytes);
  }
  if(total!==len)throw new UploadError(413,'Kích thước tệp không hợp lệ.');
  if(!kind){try{kind=mediaKind(head.subarray(0,total),mime)}catch{throw new UploadError(415,'Nội dung media không hợp lệ.')}}
  await handle.close();handle=undefined;
  return {path,size:total,kind,sha256:hash.digest('hex'),cleanup};
 }catch(e){if(reader&&!done)await reader.cancel().catch(()=>{});if(handle)await handle.close().catch(()=>{});await cleanup();throw e}
 finally{reader?.releaseLock()}
}
