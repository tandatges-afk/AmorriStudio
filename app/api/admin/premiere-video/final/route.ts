import {requireAdmin,productById,payload} from '@/lib/server/delivery-http';
import {findBooking} from '@/lib/server/event-storage';
import {adminDatabase} from '@/lib/server/firebase-admin';
import {listDeliveryMedia} from '@/lib/server/delivery-media';
import {m5LiveEnabled,m5PublishExisting,m5TrustedVersion,m5VersionPath,m5AttachEnabled} from '@/lib/server/premiere-review-m5.mjs';
import type {M5Scope} from '@/lib/server/premiere-review-m5.mjs';
import {m5ResolveFinal} from '@/lib/server/premiere-review-live-m4.mjs';
import {finalInput,finalEnabled,assertFinalProof,sameRate} from '@/lib/server/premiere-final-policy.mjs';
import {syncFinal} from '@/lib/server/premiere-final-sync.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=1800;
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
const deny=(status:number,code:string)=>Response.json({ok:false,code},{status,headers});
const ID=/^[A-Za-z0-9_-]{3,80}$/;
const records=(v:unknown):Record<string,unknown>[]=>v&&typeof v==='object'?Object.values(v).filter(x=>x&&typeof x==='object'&&!Array.isArray(x)) as Record<string,unknown>[]:[];
async function owned(s:M5Scope){const b=await findBooking(s.eventId);const p=productById(b.value,s.productId);return (await listDeliveryMedia(p,true)).some(f=>f.id===s.mediaId&&f.isVideo);}
export async function GET(request:Request){
 try{await requireAdmin(request);}catch{return deny(401,'FINAL_ADMIN_REQUIRED');}
 if(!m5LiveEnabled())return deny(503,'FINAL_DISABLED');
 try{
  const ids=String(process.env.AMORRI_M5_ALLOWED_EVENT_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
  if(!ids.length||ids.length>20||ids.some(x=>!ID.test(x)))return deny(403,'FINAL_SCOPE_DENIED');
  const events=[];
  for(const eventId of [...new Set(ids)]){
   const b=await findBooking(eventId);const products=records(b.value.products);if(products.length>100)return deny(413,'FINAL_TOO_MANY_PRODUCTS');
   const reviews=[];
   for(const p of products){const productId=String(p.id||'');if(!ID.test(productId))continue;
    const snap=await adminDatabase().ref(`videoVersions_v1/${eventId}/${productId}`).limitToFirst(101).once('value');const entries=Object.entries(snap.val()||{});if(entries.length>100)return deny(413,'FINAL_TOO_MANY_MEDIA');
    for(const [mediaId,versions] of entries){for(const [videoVersionId,v] of Object.entries((versions||{}) as Record<string,unknown>)){const s={eventId,productId,mediaId,videoVersionId};try{m5TrustedVersion(v,s);}catch{continue;}reviews.push({...s,label:String(p.name||productId).slice(0,180)+' / '+videoVersionId});if(reviews.length>500)return deny(413,'FINAL_TOO_MANY_REVIEWS');}}
   }
   events.push({id:eventId,name:String(b.value.name||eventId).slice(0,180),products:products.filter(p=>ID.test(String(p.id||''))).map(p=>({id:String(p.id),name:String(p.name||p.id).slice(0,180)})),reviews});
  }
  return Response.json({ok:true,events,publishEnabled:process.env.AMORRI_M5_ALLOW_PUBLISH==='1'},{headers});
 }catch{return deny(503,'FINAL_CATALOG_UNAVAILABLE');}
}
export async function PATCH(request:Request){
 try{await requireAdmin(request);}catch{return deny(401,'FINAL_ADMIN_REQUIRED');}
 const q=new URL(request.url).searchParams,keys=['eventId','productId','mediaId','videoVersionId'];if(q.size!==4||keys.some(k=>q.getAll(k).length!==1))return deny(400,'FINAL_BAD_SCOPE');
 const scope=Object.fromEntries(keys.map(k=>[k,q.get(k)||''])) as M5Scope;if(!m5AttachEnabled(scope))return deny(403,'FINAL_SCOPE_DENIED');
 try{const body=await payload(request,1024);const result=await m5ResolveFinal({scope,body,authorizeAdmin:async()=>true,assertProduct:owned,database:adminDatabase()});return Response.json(result,{headers});}
 catch(e){const code=(e as Error).message;return deny(code==='RESOLVE_BAD_BODY'?400:code==='RESOLVE_SCOPE_DENIED'?403:['RESOLVE_NOT_FOUND','M4_MEDIA_DENIED','M4_VERSION_NOT_PUBLISHED'].includes(code)?404:503,'FINAL_RESOLVE_FAILED');}
}
let publishing=false;
export async function POST(request:Request){
 try{await requireAdmin(request);}catch{return deny(401,'FINAL_ADMIN_REQUIRED');}
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return deny(415,'FINAL_JSON_REQUIRED');
 let input;try{input=finalInput(await payload(request,4096));}catch{return deny(400,'FINAL_BAD_REQUEST');}
 if(!finalEnabled(input.scope))return deny(403,'FINAL_SCOPE_DENIED');if(publishing)return deny(429,'FINAL_BUSY');publishing=true;
 const task=input;
 const encoder=new TextEncoder();let disconnected=false;
 return new Response(new ReadableStream({start(controller){
  const send=(x:object)=>{if(!disconnected)try{controller.enqueue(encoder.encode(JSON.stringify(x)+'\n'));}catch{disconnected=true;}};
  send({step:'START'});const timer=setInterval(()=>send({step:'HEARTBEAT'}),5000);
  void (async()=>{try{
   if(!await owned(task.scope))throw Error('FINAL_MEDIA_DENIED');
   const db=adminDatabase();const old=(await db.ref(m5VersionPath(task.scope)).once('value')).val();
   if(old){m5TrustedVersion(old,task.scope);assertFinalProof(task,old);if(old.sequenceId!==task.sequenceId||old.sequenceStartFrame!==task.sequenceStartFrame||!sameRate(old.sequenceFps,task.sequenceFps))throw Error('FINAL_VERSION_CONFLICT');send({done:true,ok:true,...task.scope,sha256:old.mediaSha256,totalFrames:old.totalFrames});return;}
   const {scope,sequenceId,sequenceFps,sequenceStartFrame}=task;
   const result=await m5PublishExisting({body:{scope,sequenceId,sequenceFps,sequenceStartFrame},authorizeAdmin:async()=>true,assertMediaOwned:owned,getVerifiedMedia:async()=>{const proof=await syncFinal(task,step=>send({step}));if(!await owned(scope))throw Error('FINAL_MEDIA_DENIED');if(disconnected||request.signal.aborted)throw Error('FINAL_CONNECTION_LOST');await requireAdmin(request);send({step:'PUBLISH'});return proof;},database:db});send({done:true,...result as object});
  }catch(e){const code=String((e as Error)?.message||'');send({done:true,ok:false,code:/^(FINAL|M5)_[A-Z0-9_]+$/.test(code)?code:'FINAL_PUBLISH_FAILED'});}finally{clearInterval(timer);publishing=false;if(!disconnected)try{controller.close();}catch{}}})();
 },cancel(){disconnected=true;}}),{headers:{...headers,'Content-Type':'application/x-ndjson','X-Accel-Buffering':'no'}});
}
