// Proof for the exact Drive revision and private object. Missing Google preview metadata never grants playback by itself.
import {createHash} from 'node:crypto';
import {mkdtemp,open,rm,statfs} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {driveRevision,videoObjectKeys,createPresignedR2Url} from './r2-private-video.mjs';
import {checkEncoded1080} from './video-1080-policy.mjs';
const MAX=4*1024**3, exec=promisify(execFile);
export function validDriveBinary(meta){const size=Number(meta?.size);return meta?.mimeType==='video/mp4'&&Number.isSafeInteger(size)&&size>=1024&&size<=MAX&&/^[a-f0-9]{32}$/i.test(meta.md5Checksum||'');}
export function validByteProof(entry,id,meta){try{const p=entry?.byteProof;return validDriveBinary(meta)&&entry.state==='ready'&&entry.revision===driveRevision(id,meta)&&entry.key===videoObjectKeys(id,meta)[0].key&&entry.bytes===Number(meta.size)&&p?.schema==='amorri-1080-byte-proof-v1'&&p.md5===meta.md5Checksum.toLowerCase()&&/^[a-f0-9]{64}$/.test(p.sha256||'')&&p.bytes===Number(meta.size)&&p.key===entry.key&&Number.isSafeInteger(p.verifiedAt)&&p.verifiedAt>0;}catch{return false;}}
export async function verifyStored1080({id,meta,env=process.env,fetchImpl=fetch,probe,now=Date.now}={}){
 if(!validDriveBinary(meta))throw Error('VIDEO_BINARY_METADATA_INVALID');
 const size=Number(meta.size),key=videoObjectKeys(id,meta)[0].key,free=await statfs(tmpdir());if(Number(free.bavail)*Number(free.bsize)<size+2*1024**3)throw Error('VIDEO_PROOF_DISK_LOW');
 const dir=await mkdtemp(join(tmpdir(),'amorri-1080-proof-')),file=join(dir,'video.mp4');let h;
 try{
  const r=await fetchImpl(createPresignedR2Url('GET',key,env,new Date(),900),{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(600000)});
  if(!r.ok||!r.body||Number(r.headers.get('content-length'))!==size)throw Error('VIDEO_PROOF_READ_FAILED');
  h=await open(file,'wx',0o600);let n=0;const md5=createHash('md5'),sha256=createHash('sha256');for await(const chunk of r.body){n+=chunk.length;if(n>size)throw Error('VIDEO_PROOF_SIZE');md5.update(chunk);sha256.update(chunk);await h.writeFile(chunk);}await h.close();h=null;
  const digest=md5.digest('hex');if(n!==size||digest!==meta.md5Checksum.toLowerCase())throw Error('VIDEO_PROOF_HASH');
  const report=probe?await probe(file):JSON.parse((await exec('ffprobe',['-v','error','-show_entries','stream=codec_type,codec_name,pix_fmt,width,height:format=format_name','-of','json',file],{timeout:60000,maxBuffer:512000})).stdout);
  const check=checkEncoded1080(report);if(!check.ok||(report.streams||[]).filter(x=>x.codec_type==='video').length!==1)throw Error(check.code||'VIDEO_PROOF_POLICY');
  return {schema:'amorri-1080-byte-proof-v1',key,bytes:size,md5:digest,sha256:sha256.digest('hex'),verifiedAt:now()};
 }finally{if(h)await h.close().catch(()=>{});await rm(dir,{recursive:true,force:true}).catch(()=>{});}
}
