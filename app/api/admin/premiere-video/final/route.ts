import {requireAdmin,productById,payload} from '@/lib/server/delivery-http';
import {findBooking} from '@/lib/server/event-storage';
import {adminDatabase} from '@/lib/server/firebase-admin';
import {listDeliveryMedia} from '@/lib/server/delivery-media';
import {m5LiveEnabled,m5PublishExisting,m5TrustedVersion,m5VersionPath,m5MediaPath,m5AttachEnabled} from '@/lib/server/premiere-review-m5.mjs';
import type {M5Scope} from '@/lib/server/premiere-review-m5.mjs';
import {m5ResolveFinal} from '@/lib/server/premiere-review-live-m4.mjs';
import {finalInput,finalEnabled,finalScopeAllowed,allFinalBookings,assertFinalProof,sameRate} from '@/lib/server/premiere-final-policy.mjs';
import {syncFinal} from '@/lib/server/premiere-final-sync.mjs';
import {publishedSeries} from '@/lib/server/premiere-version-series.mjs';
export const runtime='nodejs';export const dynamic='force-dynamic';export const maxDuration=1800;
const headers={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
const deny=(status:number,code:string)=>Response.json({ok:false,code},{status,headers});
const ID=/^[A-Za-z0-9_-]{3,80}$/;
const records=(v:unknown):Record<string,unknown>[]=>v&&typeof v==='object'?Object.values(v).filter(x=>x&&typeof x==='object'&&!Array.isArray(x)) as Record<string,unknown>[]:[];
async function owned(s:M5Scope){const b=await findBooking(s.eventId);if(b.value.status==='cancelled')return false;const p=productById(b.value,s.productId);return (await listDeliveryMedia(p,true)).some(f=>f.id===s.mediaId&&f.isVideo);}
const legacyIds=()=>String(process.env.AMORRI_M5_ALLOWED_EVENT_IDS||'').split(',').map(x=>x.trim()).filter(Boolean);
function publishEnabled(){return process.env.AMORRI_M5_ALLOW_PUBLISH==='1';}
async function bookingSummaries(){
 if(!allFinalBookings()){
  const ids=legacyIds();if(!ids.length||ids.length>20||ids.some(x=>!ID.test(x)))throw Error('FINAL_SCOPE_DENIED');
  return (await Promise.all([...new Set(ids)].map(async id=>(await findBooking(id)).value))).filter(b=>b.status!=='cancelled').map(b=>({id:String(b.id),name:String(b.name||b.id).slice(0,180),date:String(b.date||'')}));
 }
 const snap=await adminDatabase().ref('studioPlanner_v1/events').limitToFirst(2001).once('value');const all=records(snap.val());if(all.length>2000)throw Error('FINAL_TOO_MANY_BOOKINGS');
 const seen=new Set<string>(),duplicate=new Set<string>();for(const b of all){const id=String(b.id||'');if(seen.has(id))duplicate.add(id);seen.add(id);}
 return all.filter(b=>ID.test(String(b.id||''))&&b.status!=='cancelled'&&!duplicate.has(String(b.id))).map(b=>({id:String(b.id),name:String(b.name||b.id).slice(0,180),date:String(b.date||'')})).sort((a,b)=>b.date.localeCompare(a.date)||a.name.localeCompare(b.name));
}
async function bookingDetails(eventId:string){
 if(!ID.test(eventId)||!allFinalBookings()&&!legacyIds().includes(eventId))throw Error('FINAL_SCOPE_DENIED');
 const b=await findBooking(eventId);if(b.value.status==='cancelled')throw Error('FINAL_SCOPE_DENIED');
 const products=records(b.value.products);if(products.length>100)throw Error('FINAL_TOO_MANY_PRODUCTS');
 const reviews:{eventId:string;productId:string;mediaId:string;videoVersionId:string;label:string}[]=[];
 const targets:{productId:string;mediaId:string;label:string;latestLabel:string}[]=[];
 const warnings:string[]=[];
 for(let i=0;i<products.length;i+=3)await Promise.all(products.slice(i,i+3).map(async p=>{
   const productId=String(p.id||'');if(!ID.test(productId))return;
   const name=String(p.name||productId).slice(0,180);
   try{
    const media=(await listDeliveryMedia(p)).filter(f=>f.isVideo&&/^[A-Za-z0-9_-]{10,80}$/.test(f.id));
    if(media.length>100){warnings.push(name+': quá 100 video, cần chia sản phẩm');return;}
    const snap=await adminDatabase().ref(`videoVersions_v1/${eventId}/${productId}`).limitToFirst(101).once('value');const groups=(snap.val()||{}) as Record<string,unknown>;
    for(const f of media){const series=publishedSeries(groups[f.id],{eventId,productId,mediaId:f.id});const latest=series.rows[series.rows.length-1];
     targets.push({productId,mediaId:f.id,label:name+(media.length>1?' / '+f.name:''),latestLabel:latest?.versionLabel||'V1 (bản gốc)'});
     for(const v of series.rows.slice(-100).reverse()){reviews.push({eventId,productId,mediaId:f.id,videoVersionId:v.videoVersionId,label:name+(media.length>1?' / '+f.name:'')+' / '+v.versionLabel});}
    }
   }catch{warnings.push(name+': chưa đọc được video Drive');}
 }));
 if(reviews.length>500||targets.length>500)throw Error('FINAL_TOO_MANY_REVIEWS');
 return {id:eventId,name:String(b.value.name||eventId).slice(0,180),products:products.filter(p=>ID.test(String(p.id||''))).map(p=>({id:String(p.id),name:String(p.name||p.id).slice(0,180)})),reviews,targets,warnings};
}
export async function GET(request:Request){
 try{await requireAdmin(request);}catch{return deny(401,'FINAL_ADMIN_REQUIRED');}
 if(!m5LiveEnabled())return deny(503,'FINAL_DISABLED');
 try{
  const q=new URL(request.url).searchParams;
  if(q.size===1&&q.get('catalog')==='series')return Response.json({ok:true,seriesCatalog:true,events:await bookingSummaries(),publishEnabled:publishEnabled(),driveRootId:process.env.AMORRI_FINAL_DRIVE_ROOT_ID||null},{headers});
  if(q.size===1&&q.getAll('eventId').length===1){const detail=await bookingDetails(q.get('eventId')||'');return Response.json({ok:true,seriesCatalog:true,event:detail,publishEnabled:publishEnabled()},{headers});}
  if(q.size)return deny(400,'FINAL_BAD_QUERY');
  const ids=legacyIds();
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
 }catch(e){const code=String((e as Error)?.message||'');return deny(code==='FINAL_SCOPE_DENIED'?403:code.startsWith('FINAL_TOO_MANY')?413:503,/^FINAL_[A-Z_]+$/.test(code)?code:'FINAL_CATALOG_UNAVAILABLE');}
}
export async function PATCH(request:Request){
 try{await requireAdmin(request);}catch{return deny(401,'FINAL_ADMIN_REQUIRED');}
 const q=new URL(request.url).searchParams,keys=['eventId','productId','mediaId','videoVersionId'];if(q.size!==4||keys.some(k=>q.getAll(k).length!==1))return deny(400,'FINAL_BAD_SCOPE');
 const scope=Object.fromEntries(keys.map(k=>[k,q.get(k)||''])) as M5Scope;if(!finalScopeAllowed(scope))return deny(403,'FINAL_SCOPE_DENIED');
 try{const body=await payload(request,1024);const result=await m5ResolveFinal({scope,body,authorizeAdmin:async()=>true,assertProduct:owned,database:adminDatabase()});return Response.json(result,{headers});}
 catch(e){const code=(e as Error).message;return deny(code==='RESOLVE_BAD_BODY'?400:code==='RESOLVE_SCOPE_DENIED'?403:['RESOLVE_NOT_FOUND','M4_MEDIA_DENIED','M4_VERSION_NOT_PUBLISHED'].includes(code)?404:503,'FINAL_RESOLVE_FAILED');}
}
let publishing=false;
export async function POST(request:Request){
 try{await requireAdmin(request);}catch{return deny(401,'FINAL_ADMIN_REQUIRED');}
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return deny(415,'FINAL_JSON_REQUIRED');
 let input;try{input=finalInput(await payload(request,4096));}catch{return deny(400,'FINAL_BAD_REQUEST');}
 if(!finalEnabled(input.scope)||!input.sourceMediaId&&!m5AttachEnabled(input.scope))return deny(403,'FINAL_SCOPE_DENIED');if(publishing)return deny(429,'FINAL_BUSY');publishing=true;
 const task=input;
 const encoder=new TextEncoder();let disconnected=false;
 return new Response(new ReadableStream({start(controller){
  const send=(x:object)=>{if(!disconnected)try{controller.enqueue(encoder.encode(JSON.stringify(x)+'\n'));}catch{disconnected=true;}};
  send({step:'START'});const timer=setInterval(()=>send({step:'HEARTBEAT'}),5000);
  void (async()=>{try{
   if(!await owned(task.scope))throw Error('FINAL_MEDIA_DENIED');
   const db=adminDatabase();const old=(await db.ref(m5VersionPath(task.scope)).once('value')).val();
   if(old){m5TrustedVersion(old,task.scope);assertFinalProof(task,old);if((old.sourceMediaId||old.mediaId)!==(task.sourceMediaId||task.scope.mediaId)||old.sequenceId!==task.sequenceId||old.sequenceStartFrame!==task.sequenceStartFrame||!sameRate(old.sequenceFps,task.sequenceFps))throw Error('FINAL_VERSION_CONFLICT');send({done:true,ok:true,...task.scope,sha256:old.mediaSha256,totalFrames:old.totalFrames});return;}
   const {scope,sequenceId,sequenceFps,sequenceStartFrame}=task;
   const source=task.sourceMediaId||scope.mediaId;
   // The product/media anchor stays unchanged. Uploaded revisions are independent immutable Drive files.
   // Mark an original pre-registry video as V1 only when adding the first published revision.
   const series=publishedSeries((await db.ref(m5MediaPath(scope)).once('value')).val(),{eventId:scope.eventId,productId:scope.productId,mediaId:scope.mediaId});
   const versionSource=source!==scope.mediaId?{mediaId:source,legacyOriginal:series.legacy||series.rows.length===0}:undefined;
   const result=await m5PublishExisting({body:{scope,sequenceId,sequenceFps,sequenceStartFrame},authorizeAdmin:async()=>true,assertMediaOwned:owned,getVerifiedMedia:async()=>{const proof=await syncFinal(task,step=>send({step}));if(!await owned(scope))throw Error('FINAL_MEDIA_DENIED');if(disconnected||request.signal.aborted)throw Error('FINAL_CONNECTION_LOST');await requireAdmin(request);send({step:'PUBLISH'});return proof;},database:db,versionSource});send({done:true,...result as object});
  }catch(e){const code=String((e as Error)?.message||'');send({done:true,ok:false,code:/^(FINAL|M5)_[A-Z0-9_]+$/.test(code)?code:'FINAL_PUBLISH_FAILED'});}finally{clearInterval(timer);publishing=false;if(!disconnected)try{controller.close();}catch{}}})();
 },cancel(){disconnected=true;}}),{headers:{...headers,'Content-Type':'application/x-ndjson','X-Accel-Buffering':'no'}});
}
