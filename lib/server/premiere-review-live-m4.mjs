import {finalScopeAllowed} from './premiere-final-policy.mjs';
/** M4 — version-scoped, guarded live V2 comments boundary. No upload/publication. */
import {validateTrustedVideoVersion,validateVideoReviewV2,videoReviewV2Path} from '../domain/premiere-video-review-v2-qa.mjs';
const ID=/^[A-Za-z0-9_-]{3,80}$/;
const KEYS=['eventId','productId','mediaId','videoVersionId'];
const ERROR=code=>{throw new Error(code)};
const rec=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const ints=x=>Number.isSafeInteger(x);
const same=(a,b)=>KEYS.every(k=>a[k]===b[k]);
const own=(obj,key)=>Object.prototype.hasOwnProperty.call(obj,key);
export function validM4Scope(scope){return rec(scope)&&Object.keys(scope).length===4&&KEYS.every(k=>typeof scope[k]==='string'&&ID.test(scope[k]));}
export function m4VersionPath(s){if(!validM4Scope(s))ERROR('M4_BAD_SCOPE');return 'videoVersions_v1/'+KEYS.map(k=>s[k]).join('/');}
export function m4LiveFlag(env=process.env){return env.AMORRI_VIDEO_V2_LIVE_ENABLED==='1'&&env.AMORRI_DATABASE_BACKEND==='postgres'&&env.AMORRI_AUTH_BACKEND==='local';}
function assertPublicVersion(v,scope){
 if(!rec(v)||v.schema!=='amorri-video-version-v1'||v.storageState!=='published'||v.customerVisible!==true||
   !same(v,scope)||!validateTrustedVideoVersion(v).ok||
   !/^[a-f0-9]{64}$/.test(v.mediaSha256||'')||!ints(v.verifiedAt)||v.verifiedAt<=0)
   ERROR('M4_VERSION_NOT_PUBLISHED');
 return v;
}
function safeComment(id,c,v){
 if(!rec(c)||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(id)||
   c.videoVersionId!==v.videoVersionId||c.eventId!==v.eventId||c.productId!==v.productId||c.mediaId!==v.mediaId||
   !ints(c.frameIndex)||c.frameIndex<0||c.frameIndex>=v.totalFrames||
   typeof c.text!=='string'||!c.text.trim()||c.text.length>2000||
   typeof c.name!=='string'||c.name.length>60||!ints(c.createdAt))return null;
 return {id,kind:'review-v2',videoVersionId:v.videoVersionId,frameIndex:c.frameIndex,
   name:c.name,text:c.text,resolved:c.resolved===true,createdAt:c.createdAt,
   exactPremiereSeekAllowed:false,seekBlockedReason:'REVIEW_FRAME_ALIGNMENT_UNVERIFIED'};
}
async function loadPublished({database,scope}){
 if(typeof database?.ref!=='function')ERROR('M4_BACKEND_MISSING');
 const v=(await database.ref(m4VersionPath(scope)).once('value')).val();
 return assertPublicVersion(v,scope);
}
const asPath=v=>{const r=videoReviewV2Path(v);if(!r.ok)ERROR('M4_VERSION_INVALID');return r.value;};
/** Authenticate FIRST, then read the immutable version. */
export async function m4AdminList({scope,authorizeAdmin,assertProduct,database}={}){
 if(typeof authorizeAdmin!=='function'||await authorizeAdmin()!==true)ERROR('M4_ADMIN_DENIED');
 if(!validM4Scope(scope))ERROR('M4_BAD_SCOPE');
 if(typeof assertProduct!=='function'||await assertProduct(scope)!==true)ERROR('M4_MEDIA_DENIED');
 const version=await loadPublished({database,scope});
 const data=(await database.ref(asPath(version)).limitToLast(300).once('value')).val()||{};
 const comments=[];
 for(const [id,c] of Object.entries(data)){
   const item=safeComment(id,c,version);if(item)comments.push(item);
 }
 comments.sort((a,b)=>a.frameIndex-b.frameIndex||a.createdAt-b.createdAt);
 return {
  schema:'amorri-live-secure-comments-v2',mode:'LIVE_READ_ONLY',...scope,
  sequence:{sequenceId:version.sequenceId,sequenceStartFrame:version.sequenceStartFrame,
    totalFrames:version.totalFrames,previewFps:version.previewFps,sequenceFps:version.sequenceFps,
    frameAligned:false},
  comments,customerVisible:true,databaseWritePerformed:false,
  exactFrameEvidence:'LIVE_FRAME_ALIGNMENT_UNVERIFIED'
 };
}
/** Guest can only view or comment on published, authorized versions. */
export async function m4GuestList({scope,authorizeGuest,database}={}){
 if(typeof authorizeGuest!=='function'||await authorizeGuest(scope)!==true)ERROR('M4_GUEST_DENIED');
 if(!validM4Scope(scope))ERROR('M4_BAD_SCOPE');
 const v=await loadPublished({database,scope});
 const snap=await database.ref(asPath(v)).limitToLast(300).once('value');
 const comments=Object.entries(snap.val()||{}).map(([id,c])=>safeComment(id,c,v)).filter(Boolean);
 comments.sort((a,b)=>a.frameIndex-b.frameIndex||a.createdAt-b.createdAt);
 return {videoVersionId:v.videoVersionId,totalFrames:v.totalFrames,
   fps:v.previewFps,comments:comments.map(c=>({id:c.id,frameIndex:c.frameIndex,name:c.name,
     text:c.text,resolved:c.resolved,createdAt:c.createdAt}))};
}
export async function m4GuestPost({scope,body,authorizeGuest,throttle,database,now=Date.now}={}){
 if(typeof authorizeGuest!=='function'||await authorizeGuest(scope)!==true)ERROR('M4_GUEST_DENIED');
 if(!validM4Scope(scope))ERROR('M4_BAD_SCOPE');
 const v=await loadPublished({database,scope});
 const parsed=validateVideoReviewV2(body,v);
 if(!parsed.ok)ERROR(parsed.error);
 if(typeof throttle!=='function'||await throttle(scope)!==true)ERROR('M4_THROTTLED');
 const row={...parsed.value,createdAt:now(),resolved:false};
 const ref=database.ref(asPath(v)).push();
 await ref.set(row);
 return {ok:true,id:ref.key,videoVersionId:v.videoVersionId,frameIndex:row.frameIndex};
}

// Two explicitly scoped published reviews; no deletion or frame alignment change.
export const resolvePilotScope=Object.freeze({eventId:'c2e4925e-d4fe-4f21-ade6-8a66974e8706',productId:'b1ff1ad1-e766-4284-a538-9bf4355a4699',mediaId:'1rz4u99ecfimyhobPB3gqpyFJkdX40IDK',videoVersionId:'VER_V1'});
const resolvePilotScopeV2=Object.freeze({eventId:resolvePilotScope.eventId,productId:'30b1eff0-0799-4289-a63b-4d0172b6ebf0',mediaId:'1QFQ77yYP7B260nwaB_2dO_O0L4puFMi2',videoVersionId:'VER_V2'});
export function resolvePilotEnabled(scope,env=process.env){
 return m4LiveFlag(env)&&env.AMORRI_VIDEO_V2_M5_ENABLED==='1'&&env.AMORRI_STORAGE_BACKEND==='s3'&&
 env.AMORRI_M5_ALLOWED_EVENT_IDS===resolvePilotScope.eventId&&validM4Scope(scope)&&(same(scope,resolvePilotScope)||same(scope,resolvePilotScopeV2));
}
async function resolveScoped({scope,body,authorizeAdmin,assertProduct,database,env=process.env,now=Date.now}={},gate){
 if(typeof authorizeAdmin!=='function'||await authorizeAdmin()!==true)ERROR('M4_ADMIN_DENIED');
 if(!gate(scope,env))ERROR('RESOLVE_SCOPE_DENIED');
 if(!rec(body)||Object.keys(body).length!==2||!own(body,'commentId')||!own(body,'resolved')||
 typeof body.commentId!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(body.commentId)||typeof body.resolved!=='boolean')ERROR('RESOLVE_BAD_BODY');
 if(typeof assertProduct!=='function'||await assertProduct(scope)!==true)ERROR('M4_MEDIA_DENIED');
 const version=await loadPublished({database,scope});
 const ref=database.ref(asPath(version)+'/'+body.commentId);
 const tx=await ref.transaction(old=>{
  if(!safeComment(body.commentId,old,version))return undefined;
  if(old.resolved===body.resolved)return old;
  return {...old,resolved:body.resolved,resolvedAt:body.resolved?now():null};
 },undefined,false);
 if(!tx.committed)ERROR('RESOLVE_NOT_FOUND');
 const saved=safeComment(body.commentId,tx.snapshot.val(),version);
 if(!saved||saved.resolved!==body.resolved)ERROR('RESOLVE_NOT_CONFIRMED');
 return {ok:true,...scope,commentId:body.commentId,resolved:saved.resolved};
}

export function m5ResolvePilot(options){return resolveScoped(options,resolvePilotEnabled);}
export function m5ResolveFinal(options){return resolveScoped(options,(s,e)=>m4LiveFlag(e)&&finalScopeAllowed(s,e));}
