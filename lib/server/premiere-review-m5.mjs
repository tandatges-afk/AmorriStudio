/**
 * Amorri M5: authorized attachment of an EXISTING Drive->RustFS 1080p rendition.
 * No direct uploads, no bulk production migration and no client-selected S3 keys.
 * The server checks S3 bytes+SHA256+ffprobe before publishing a V2 record.
 */
import {createHash} from 'node:crypto';
import {mkdtemp,open,rm,statfs} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {validateTrustedVideoVersion} from '../domain/premiere-video-review-v2-qa.mjs';
const execFileAsync=promisify(execFile);
const ID=/^[A-Za-z0-9_-]{3,80}$/;
const DRIVE=/^[A-Za-z0-9_-]{10,80}$/;
const HEX=/^[a-f0-9]{64}$/;
const MAX_BYTES=4*1024**3;
const MAX_FRAMES=20736000;
const BASE='videoVersions_v1';
const fail=code=>{throw Error(code);};
const obj=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const own=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
export const m5VersionPath=s=>`${BASE}/${s.eventId}/${s.productId}/${s.mediaId}/${s.videoVersionId}`;
export const m5MediaPath=s=>`${BASE}/${s.eventId}/${s.productId}/${s.mediaId}`;
export function m5Scope(s){return obj(s)&&Object.keys(s).length===4&&
 ['eventId','productId','mediaId','videoVersionId'].every(k=>typeof s[k]==='string'&&ID.test(s[k]))&&DRIVE.test(s.mediaId);}
export function m5LiveEnabled(env=process.env){return env.AMORRI_VIDEO_V2_LIVE_ENABLED==='1'&&env.AMORRI_VIDEO_V2_M5_ENABLED==='1'&&
 env.AMORRI_DATABASE_BACKEND==='postgres'&&env.AMORRI_AUTH_BACKEND==='local'&&env.AMORRI_STORAGE_BACKEND==='s3';}
export function m5AttachEnabled(scope,env=process.env){
 if(!m5LiveEnabled(env)||!m5Scope(scope))return false;
 const approved=String(env.AMORRI_M5_ALLOWED_EVENT_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
 return approved.length>0&&approved.length<=20&&approved.every(x=>ID.test(x))&&approved.includes(scope.eventId);
}
function rate(v){return obj(v)&&Object.keys(v).length===2&&Number.isSafeInteger(v.numerator)&&Number.isSafeInteger(v.denominator)&&
 v.denominator>0&&v.numerator>=v.denominator&&v.numerator<=120*v.denominator;}
export function m5Request(body){
 if(!obj(body)||Object.keys(body).some(k=>!['scope','sequenceId','sequenceFps','sequenceStartFrame'].includes(k))||
 !m5Scope(body.scope)||typeof body.sequenceId!=='string'||!ID.test(body.sequenceId)||!rate(body.sequenceFps)||
 !Number.isSafeInteger(body.sequenceStartFrame??0)||(body.sequenceStartFrame??0)<0)fail('M5_BAD_REQUEST');
 return {scope:body.scope,sequenceId:body.sequenceId,sequenceFps:body.sequenceFps,sequenceStartFrame:body.sequenceStartFrame??0};
}
export function m5TrustedVersion(v,scope){
 if(!obj(v)||v.schema!=='amorri-video-version-v1'||v.storageState!=='published'||v.customerVisible!==true||
 !HEX.test(v.mediaSha256||'')||!Number.isSafeInteger(v.verifiedAt)||v.verifiedAt<=0||
 !m5Scope(scope)||['eventId','productId','mediaId','videoVersionId'].some(k=>v[k]!==scope[k])||
 !DRIVE.test(v.mediaId)||(v.sourceMediaId!==undefined&&(typeof v.sourceMediaId!=='string'||!DRIVE.test(v.sourceMediaId)||v.sourceMediaId===v.mediaId||typeof v.legacyOriginal!=='boolean'))||typeof v.storageObjectKey!=='string'||
 !new RegExp(`^videos/${v.sourceMediaId??v.mediaId}/[a-f0-9]{24}/1080p\\.mp4$`).test(v.storageObjectKey)||
 !validateTrustedVideoVersion(v).ok||v.frameAligned!==false)fail('M5_VERSION_UNAVAILABLE');
 return v;
}
export function m5ValidateProbe(report,expected){
 const v=report?.streams?.filter(x=>x?.codec_type==='video');
 if(!Array.isArray(v)||v.length!==1||Number(report?.format?.size)!==expected||!Number.isSafeInteger(expected)||expected<1024||expected>MAX_BYTES)
   fail('M5_MEDIA_POLICY');
 const video=v[0];const frames=Number(video.nb_read_frames);
 const declared=video.nb_frames&&video.nb_frames!=='N/A'?Number(video.nb_frames):frames;
 if(video.codec_name!=='h264'||video.width!==1920||video.height!==1080||video.pix_fmt!=='yuv420p'||
 video.color_primaries!=='bt709'||video.color_transfer!=='bt709'||video.color_space!=='bt709'||
 !Number.isSafeInteger(frames)||frames<1||frames>MAX_FRAMES||frames!==declared||
 video.avg_frame_rate!==video.r_frame_rate)fail('M5_MEDIA_POLICY');
 const m=/^(\d+)\/([1-9]\d*)$/.exec(video.avg_frame_rate||'');
 if(!m)fail('M5_MEDIA_FPS');
 const fps={numerator:Number(m[1]),denominator:Number(m[2])};
 if(!rate(fps))fail('M5_MEDIA_FPS');
 return {fps,totalFrames:frames};
}
async function inspectFfprobe(path){
 try{
  const {stdout}=await execFileAsync('ffprobe',['-v','error','-count_frames',
   '-show_entries','stream=codec_type,codec_name,width,height,pix_fmt,color_primaries,color_transfer,color_space,avg_frame_rate,r_frame_rate,nb_frames,nb_read_frames:format=size',
   '-of','json',path],{timeout:180000,maxBuffer:512*1024,windowsHide:true});
  return JSON.parse(stdout);
 }catch{fail('M5_FFPROBE_UNAVAILABLE');}
}
/** Signed URLs must be minted server-side from videoObjectKeys(trustedDriveMeta). */
export async function m5VerifyS3({headUrl,getUrl,fetchImpl=fetch,inspect=inspectFfprobe,tempRoot=tmpdir(),minFreeBytes=2*1024**3,now=Date.now}={}){
 if(typeof headUrl!=='string'||typeof getUrl!=='string'||typeof fetchImpl!=='function'||typeof inspect!=='function'||
 !Number.isSafeInteger(minFreeBytes)||minFreeBytes<0)fail('M5_VERIFY_CONFIG');
 const head=await fetchImpl(headUrl,{method:'HEAD',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(30000)});
 if(!head.ok)fail('M5_PREVIEW_NOT_SYNCED');
 const bytes=Number(head.headers.get('content-length'));
 const mime=(head.headers.get('content-type')||'').split(';')[0].toLowerCase();
 if(!Number.isSafeInteger(bytes)||bytes<1024||bytes>MAX_BYTES||!['video/mp4','application/octet-stream'].includes(mime))fail('M5_INVALID_S3_OBJECT');
 const free=await statfs(tempRoot);
 if(Number(free.bavail)*Number(free.bsize)<bytes+minFreeBytes)fail('M5_INSUFFICIENT_STORAGE');
 const dir=await mkdtemp(join(tempRoot,'amorri-m5-'));
 const path=join(dir,'review.mp4');let handle;
 try{
  handle=await open(path,'wx',0o600);
  const get=await fetchImpl(getUrl,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(300000)});
  if(!get.ok||!get.body)fail('M5_PREVIEW_READ_FAILED');
  const hash=createHash('sha256');let written=0;
  for await(const chunk of get.body){
   written+=chunk.byteLength;if(written>bytes)fail('M5_READ_SIZE_MISMATCH');
   hash.update(chunk);await handle.writeFile(chunk);
  }
  if(written!==bytes)fail('M5_READ_SIZE_MISMATCH');
  await handle.sync();await handle.close();handle=null;
  const {fps,totalFrames}=m5ValidateProbe(await inspect(path),bytes);
  return {mediaSha256:hash.digest('hex'),mediaBytes:bytes,verifiedAt:now(),previewFps:fps,totalFrames};
 }finally{if(handle)await handle.close().catch(()=>{});await rm(dir,{recursive:true,force:true}).catch(()=>{});}
}
/** Server callers must authenticate + authorize Drive membership before invoking. */
export async function m5PublishExisting({body,authorizeAdmin,assertMediaOwned,getVerifiedMedia,database,versionSource,now=Date.now}={}){
 if(typeof authorizeAdmin!=='function'||await authorizeAdmin()!==true)fail('M5_ADMIN_DENIED');
 const input=m5Request(body),{scope}=input;
 if(typeof assertMediaOwned!=='function'||await assertMediaOwned(scope)!==true)fail('M5_MEDIA_DENIED');
 if(typeof database?.ref!=='function'||typeof getVerifiedMedia!=='function')fail('M5_BACKEND_MISSING');
 const ref=database.ref(m5VersionPath(scope));
 if((await ref.once('value')).exists())fail('M5_VERSION_EXISTS');
 // Trusted server-only material: S3 key derived from VERIFIED Drive revision and verified S3 GET.
 const sourceId=versionSource?.mediaId??scope.mediaId;
 if(typeof sourceId!=='string'||!DRIVE.test(sourceId)||versionSource&&(typeof versionSource.legacyOriginal!=='boolean'||sourceId===scope.mediaId))fail('M5_PROOF_INVALID');
 const verification=await getVerifiedMedia(scope);
 if(!obj(verification)||!HEX.test(verification.mediaSha256||'')||
 !Number.isSafeInteger(verification.mediaBytes)||verification.mediaBytes<1024||
 !Number.isSafeInteger(verification.totalFrames)||verification.totalFrames<1||
 !Number.isSafeInteger(verification.verifiedAt)||verification.verifiedAt<=0||!rate(verification.previewFps)||
 typeof verification.storageObjectKey!=='string'||
 !new RegExp(`^videos/${sourceId}/[a-f0-9]{24}/1080p\\.mp4$`).test(verification.storageObjectKey))fail('M5_PROOF_INVALID');
 const record={schema:'amorri-video-version-v1',...scope,sequenceId:input.sequenceId,
  sequenceFps:input.sequenceFps,sequenceStartFrame:input.sequenceStartFrame,
  previewFps:verification.previewFps,totalFrames:verification.totalFrames,
  frameAligned:false,mediaSha256:verification.mediaSha256,mediaBytes:verification.mediaBytes,
  verifiedAt:verification.verifiedAt,registeredAt:now(),publishedAt:now(),
  storageState:'published',customerVisible:true,storageObjectKey:verification.storageObjectKey,
  mediaSource:'existing-drive-rustfs-sync-m5',...(versionSource?{sourceMediaId:sourceId,legacyOriginal:versionSource.legacyOriginal}:{})};
 if(!validateTrustedVideoVersion(record).ok)fail('M5_PROOF_INVALID');
 let conflict=false;const result=await ref.transaction(old=>{
  if(old!==null&&old!==undefined){conflict=true;return undefined;}
  return record;
 });
 if(!result?.committed)fail(conflict?'M5_VERSION_EXISTS':'M5_PUBLISH_CONFLICT');
 return {ok:true,...scope,storageState:'published',customerVisible:true,
   totalFrames:record.totalFrames,previewFps:record.previewFps,frameAligned:false,
   sha256:record.mediaSha256};
}
export const ORIGINAL='__ORIGINAL__';
export function publishedSeries(values,scope){
 const rows=[];for(const [id,v] of Object.entries(values||{})){try{m5TrustedVersion(v,{...scope,videoVersionId:id});}catch{continue;}rows.push(v);}
 rows.sort((a,b)=>(Number(a.publishedAt)||0)-(Number(b.publishedAt)||0)||a.videoVersionId.localeCompare(b.videoVersionId));
 const legacy=rows.some(v=>v.legacyOriginal===true);
 return {legacy,rows:rows.map((v,i)=>({...v,versionLabel:'V'+(i+1+(legacy?1:0))}))};
}
export function publicSeries(values,scope){const {legacy,rows}=publishedSeries(values,scope);return {legacyOriginal:legacy,versions:rows.slice(-100).reverse().map(v=>({videoVersionId:v.videoVersionId,versionLabel:v.versionLabel,totalFrames:v.totalFrames,previewFps:v.previewFps,publishedAt:v.publishedAt}))};}

export async function m5GuestVersions({scope,authorizeGuest,assertMediaOwned,database}={}){
 if(typeof authorizeGuest!=='function'||await authorizeGuest()!==true)fail('M5_GUEST_DENIED');
 if(!obj(scope)||!ID.test(scope.eventId||'')||!ID.test(scope.productId||'')||!DRIVE.test(scope.mediaId||''))fail('M5_BAD_SCOPE');
 if(typeof assertMediaOwned!=='function'||await assertMediaOwned(scope)!==true)fail('M5_MEDIA_DENIED');
 const values=(await database.ref(m5MediaPath(scope)).once('value')).val()||{};
 return {schema:'amorri-video-version-list-m5',...publicSeries(values,{eventId:scope.eventId,productId:scope.productId,mediaId:scope.mediaId})};
}
export async function m5GuestPlayback({scope,authorizeGuest,assertMediaOwned,database,signUrl}={}){
 if(typeof authorizeGuest!=='function'||await authorizeGuest()!==true)fail('M5_GUEST_DENIED');
 if(!m5Scope(scope))fail('M5_BAD_SCOPE');
 if(typeof assertMediaOwned!=='function'||await assertMediaOwned(scope)!==true)fail('M5_MEDIA_DENIED');
 const v=(await database.ref(m5VersionPath(scope)).once('value')).val();
 m5TrustedVersion(v,scope);
 if(typeof signUrl!=='function')fail('M5_SIGNING_UNAVAILABLE');
 const url=await signUrl(v.storageObjectKey);
 if(typeof url!=='string'||!url.startsWith('https://'))fail('M5_SIGNING_UNAVAILABLE');
 return {schema:'amorri-private-preview-m5',videoVersionId:v.videoVersionId,
  url,expiresIn:900,mimeType:'video/mp4',totalFrames:v.totalFrames,previewFps:v.previewFps};
}
