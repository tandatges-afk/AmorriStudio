import {createHash} from 'node:crypto';
import {mkdtemp,open,rm,statfs} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {m5ValidateProbe,m5VerifyS3} from './premiere-review-m5.mjs';
import {videoObjectKeys,driveRevision,r2Configuration,createPresignedR2Url} from './r2-private-video.mjs';
import {checkDrive1080,checkEncoded1080} from './video-1080-policy.mjs';
import {assertFinalProof,finalEnabled} from './premiere-final-policy.mjs';
const exec=promisify(execFile),fail=code=>{throw Error(code)};
export function validateMeta(m,id){
 if(m?.id!==id||m.mimeType!=='video/mp4'||!Number.isSafeInteger(Number(m.size))||Number(m.size)<1024||Number(m.size)>4*1024**3||typeof m.modifiedTime!=='string'||!/^[a-f0-9]{32}$/i.test(m.md5Checksum||'')||m.trashed!==false)fail('FINAL_DRIVE_META_INVALID');
 const p=checkDrive1080(m);if(!p.ok&&p.code!=='VIDEO_RESOLUTION_UNKNOWN')fail('FINAL_DRIVE_POLICY');return m;
}
export function assertSourceParent(input,m,parent,root){
 if(!/^[A-Za-z0-9_-]{10,200}$/.test(root||'')||m?.name!==input.jobId+'.mp4'||!Array.isArray(m.parents)||m.parents.length!==1||parent?.id!==m.parents[0]||parent.name!==input.scope.eventId||parent.mimeType!=='application/vnd.google-apps.folder'||parent.trashed!==false||!Array.isArray(parent.parents)||parent.parents.length!==1||parent.parents[0]!==root)fail('FINAL_SOURCE_PARENT');
 return true;
}
export async function syncFinal(input,progress=()=>{}){
 if(!finalEnabled(input.scope))fail('FINAL_SCOPE_DENIED');
 const {GoogleAuth}=await import('google-auth-library');
 const client=await new GoogleAuth({credentials:JSON.parse(process.env.DRIVE_SERVICE_ACCOUNT_JSON||''),scopes:['https://www.googleapis.com/auth/drive.readonly']}).getClient();
 const id=input.sourceMediaId??input.scope.mediaId,base='https://www.googleapis.com/drive/v3/files/';
 async function driveFetch(suffix,timeout,fileId=id){const token=(await client.getAccessToken()).token;if(!token)fail('FINAL_DRIVE_AUTH');return fetch(base+encodeURIComponent(fileId)+suffix,{headers:{Authorization:'Bearer '+token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(timeout)});}
 async function meta(){const r=await driveFetch('?'+new URLSearchParams({fields:'id,name,parents,mimeType,size,md5Checksum,modifiedTime,videoMediaMetadata,trashed',supportsAllDrives:'true'}),20000);if(!r.ok)fail('FINAL_DRIVE_METADATA_HTTP_'+r.status);const m=validateMeta(await r.json(),id);if(input.sourceMediaId){if(!Array.isArray(m.parents)||m.parents.length!==1||!/^[A-Za-z0-9_-]{10,200}$/.test(m.parents[0]))fail('FINAL_SOURCE_PARENT');const f=await driveFetch('?'+new URLSearchParams({fields:'id,name,parents,mimeType,trashed',supportsAllDrives:'true'}),20000,m.parents[0]);if(!f.ok)fail('FINAL_SOURCE_PARENT');assertSourceParent(input,m,await f.json(),process.env.AMORRI_FINAL_DRIVE_ROOT_ID);}return m;}
 const m=await meta(),size=Number(m.size),rev=driveRevision(id,m),key=videoObjectKeys(id,m)[0].key;
 async function unchanged(){if(driveRevision(id,await meta())!==rev)fail('FINAL_DRIVE_CHANGED');}
 const config=r2Configuration();if(config.backend!=='s3')fail('FINAL_S3_REQUIRED');
 const sign=method=>createPresignedR2Url(method,key,process.env,new Date(),900);
 async function head(){const r=await fetch(sign('HEAD'),{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(20000)});if(r.status!==404&&!r.ok)fail('FINAL_S3_HEAD_HTTP_'+r.status);return r.ok;}
 async function proof(){progress('VERIFY_S3');const p=await m5VerifyS3({headUrl:sign('HEAD'),getUrl:sign('GET')});if(p.mediaBytes!==size)fail('FINAL_SIZE_MISMATCH');assertFinalProof(input,p);await unchanged();return {...p,storageObjectKey:key};}
 if(await head())return proof();
 const free=await statfs(tmpdir());if(Number(free.bavail)*Number(free.bsize)<size*2+2*1024**3)fail('FINAL_DISK_LOW');
 const dir=await mkdtemp(join(tmpdir(),'amorri-final-')),file=join(dir,'review.mp4');let h;
 try{
  progress('DOWNLOAD_DRIVE');const r=await driveFetch('?alt=media&supportsAllDrives=true',600000);if(!r.ok||!r.body)fail('FINAL_DRIVE_DOWNLOAD_HTTP_'+r.status);
  const sha=createHash('sha256'),md5=createHash('md5');let count=0;h=await open(file,'wx',0o600);
  for await(const chunk of r.body){count+=chunk.length;if(count>size)fail('FINAL_DOWNLOAD_SIZE');sha.update(chunk);md5.update(chunk);await h.writeFile(chunk);}
  await h.close();h=null;if(count!==size||sha.digest('hex')!==input.expectedSha256||md5.digest('hex')!==m.md5Checksum.toLowerCase())fail('FINAL_DRIVE_BYTES_MISMATCH');
  progress('VERIFY_SOURCE');const {stdout}=await exec('ffprobe',['-v','error','-count_frames','-show_entries','stream=codec_type,codec_name,width,height,pix_fmt,color_primaries,color_transfer,color_space,avg_frame_rate,r_frame_rate,nb_frames,nb_read_frames:format=size,format_name','-of','json',file],{timeout:180000,maxBuffer:512*1024});const report=JSON.parse(stdout),probe=m5ValidateProbe(report,size);
  if(!checkEncoded1080(report).ok)fail('FINAL_ENCODED_POLICY');assertFinalProof(input,{mediaSha256:input.expectedSha256,previewFps:probe.fps,totalFrames:probe.totalFrames});await unchanged();
  if(!(await head())){progress('UPLOAD_RUSTFS');const env={...process.env,RCLONE_CONFIG_AMORRIFINAL_TYPE:'s3',RCLONE_CONFIG_AMORRIFINAL_PROVIDER:'Other',RCLONE_CONFIG_AMORRIFINAL_ACCESS_KEY_ID:config.accessKey,RCLONE_CONFIG_AMORRIFINAL_SECRET_ACCESS_KEY:config.secret,RCLONE_CONFIG_AMORRIFINAL_ENDPOINT:config.endpoint,RCLONE_CONFIG_AMORRIFINAL_REGION:config.region,RCLONE_CONFIG_AMORRIFINAL_FORCE_PATH_STYLE:'true'};try{await exec('rclone',['copyto',file,'amorrifinal:'+config.bucket+'/'+key,'--immutable','--s3-no-check-bucket','--s3-upload-cutoff','64M','--s3-chunk-size','64M','--retries','1'],{env,timeout:600000,maxBuffer:256*1024});}catch{fail('FINAL_RUSTFS_UPLOAD_FAILED');}}
  return await proof();
 }finally{if(h)await h.close().catch(()=>{});await rm(dir,{recursive:true,force:true}).catch(()=>{});}
}
