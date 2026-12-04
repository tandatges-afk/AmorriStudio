import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {m5LiveEnabled,m5AttachEnabled,m5Request,m5Scope,m5ValidateProbe,m5VerifyS3,
 m5PublishExisting,m5GuestPlayback,m5GuestVersions,m5TrustedVersion,m5VersionPath} from '../lib/server/premiere-review-m5.mjs';
const scope={eventId:'QA_EVENT',productId:'QA_PRODUCT',mediaId:'A1b2C3d4E5f6G7h8I9j0',videoVersionId:'VER_V1'};
const env={AMORRI_VIDEO_V2_LIVE_ENABLED:'1',AMORRI_VIDEO_V2_M5_ENABLED:'1',AMORRI_DATABASE_BACKEND:'postgres',
 AMORRI_AUTH_BACKEND:'local',AMORRI_STORAGE_BACKEND:'s3',AMORRI_M5_ALLOWED_EVENT_IDS:'QA_EVENT'};
const body={scope,sequenceId:'SEQ_2026',sequenceFps:{numerator:30000,denominator:1001},sequenceStartFrame:0};
const key=`videos/${scope.mediaId}/1234567890abcdef12345678/1080p.mp4`;
const probe=(size)=>({streams:[{codec_type:'video',codec_name:'h264',width:1920,height:1080,pix_fmt:'yuv420p',
 color_primaries:'bt709',color_transfer:'bt709',color_space:'bt709',avg_frame_rate:'30000/1001',r_frame_rate:'30000/1001',
 nb_frames:'210',nb_read_frames:'210'}],format:{size:String(size)}});
const proof={storageObjectKey:key,mediaSha256:'a'.repeat(64),mediaBytes:1234,totalFrames:210,
 verifiedAt:Date.now(),previewFps:{numerator:30000,denominator:1001}};
function fakeDB(){const paths=new Map(),stats={reads:0,transactions:0};return {stats,ref(path){return {async once(){stats.reads++;return {val:()=>paths.has(path)?paths.get(path):Object.fromEntries([...paths].filter(([k])=>k.startsWith(path+'/')).map(([k,v])=>[k.slice(path.length+1),v])),exists:()=>paths.has(path)};},
 async transaction(fn){stats.transactions++;const next=fn(paths.get(path)||null);if(next===undefined)return {committed:false};paths.set(path,next);return {committed:true};}};},paths};}
const expectFail=async(fn,code)=>assert.rejects(fn,e=>e?.message===code);
test('feature off by default / S3 and local auth required',()=>{assert.equal(m5LiveEnabled({}),false);assert.equal(m5LiveEnabled(env),true);
 assert.equal(m5LiveEnabled({...env,AMORRI_STORAGE_BACKEND:'r2'}),false);});
test('only explicitly allowlisted event, never all bookings',()=>{assert.equal(m5AttachEnabled(scope,env),true);
 assert.equal(m5AttachEnabled({...scope,eventId:'REAL_EVENT'},env),false);
 assert.equal(m5AttachEnabled(scope,{...env,AMORRI_M5_ALLOWED_EVENT_IDS:''}),false);});
test('body only accepts scoped IDs and integer FPS',()=>{assert.deepEqual(m5Request(body),body);
 assert.throws(()=>m5Request({...body,objectKey:key}),/M5_BAD_REQUEST/);
 assert.throws(()=>m5Request({...body,sequenceFps:{numerator:30,denominator:0}}),/M5_BAD_REQUEST/);
 assert.equal(m5Scope({...scope,mediaId:'../../secrets'}),false);});
test('1080 Rec709 H264 policy rejects 10-bit uploads, wrong FPS, or frames',()=>{
 assert.deepEqual(m5ValidateProbe(probe(10000),10000),{fps:proof.previewFps,totalFrames:210});
 const bad=probe(10000);bad.streams[0].pix_fmt='yuv420p10le';assert.throws(()=>m5ValidateProbe(bad,10000),/M5_MEDIA_POLICY/);
 assert.throws(()=>m5ValidateProbe(probe(10000),9999),/M5_MEDIA_POLICY/);
});
test('independent signed HEAD+GET SHA verifier never trusts client SHA',async()=>{
 const bytes=Buffer.alloc(2048,13);const hash=createHash('sha256').update(bytes).digest('hex');
 const fetchImpl=async(url,init)=>init.method==='HEAD'?new Response(null,{status:200,headers:{'content-type':'video/mp4','content-length':String(bytes.length)}})
  :new Response(bytes,{status:200});
 const output=await m5VerifyS3({headUrl:'https://safe.invalid/head',getUrl:'https://safe.invalid/get',fetchImpl,
  inspect:async()=>probe(bytes.length),minFreeBytes:0,now:()=>100});
 assert.equal(output.mediaSha256,hash);assert.equal(output.mediaBytes,bytes.length);assert.equal(output.totalFrames,210);
});
test('shortened GET is blocked even if HEAD is valid',async()=>{
 const fetchImpl=async(url,init)=>init.method==='HEAD'?new Response(null,{status:200,headers:{'content-type':'video/mp4','content-length':'2048'}})
  :new Response(Buffer.alloc(1300),{status:200});
 await expectFail(()=>m5VerifyS3({headUrl:'https://safe.invalid/h',getUrl:'https://safe.invalid/g',fetchImpl,inspect:async()=>probe(2048),minFreeBytes:0}), 'M5_READ_SIZE_MISMATCH');
});
test('authenticate before ANY DB read or S3 proof',async()=>{
 const db=fakeDB();let checks=0;
 await expectFail(()=>m5PublishExisting({body,authorizeAdmin:async()=>false,assertMediaOwned:async()=>{checks++;return true;},database:db,getVerifiedMedia:async()=>proof}),'M5_ADMIN_DENIED');
 assert.equal(db.stats.reads,0);assert.equal(checks,0);
});
test('media ownership checked before DB read',async()=>{
 const db=fakeDB();await expectFail(()=>m5PublishExisting({body,authorizeAdmin:async()=>true,assertMediaOwned:async()=>false,database:db,
 getVerifiedMedia:async()=>proof}),'M5_MEDIA_DENIED');assert.equal(db.stats.reads,0);
});
test('CAS creates immutable published version and refuses overwrite',async()=>{
 const db=fakeDB();const props={body,authorizeAdmin:async()=>true,assertMediaOwned:async()=>true,database:db,getVerifiedMedia:async()=>proof,now:()=>42};
 const result=await m5PublishExisting(props);assert.equal(result.customerVisible,true);assert.equal(result.frameAligned,false);
 const record=db.paths.get(m5VersionPath(scope));assert.equal(record.storageState,'published');assert.equal(record.storageObjectKey,key);
 await expectFail(()=>m5PublishExisting(props),'M5_VERSION_EXISTS');assert.equal(db.stats.transactions,1);
});
test('reject forged S3 location, not just forged comments',async()=>{
 const db=fakeDB();await expectFail(()=>m5PublishExisting({body,authorizeAdmin:async()=>true,assertMediaOwned:async()=>true,database:db,
 getVerifiedMedia:async()=>({...proof,storageObjectKey:'videos/other/evil/1080p.mp4'})}),'M5_PROOF_INVALID');
 assert.equal(db.stats.transactions,0);
});
test('guests see ONLY scoped published versions, no bucket path or credentials',async()=>{
 const db=fakeDB();await m5PublishExisting({body,authorizeAdmin:async()=>true,assertMediaOwned:async()=>true,database:db,getVerifiedMedia:async()=>proof});
 const out=await m5GuestVersions({scope,authorizeGuest:async()=>true,assertMediaOwned:async()=>true,database:db});
 assert.equal(out.versions.length,1);assert.equal(JSON.stringify(out).includes('videos/'),false);
});
test('guest playback only after grant, scoped version, valid stored S3 key',async()=>{
 const db=fakeDB();await m5PublishExisting({body,authorizeAdmin:async()=>true,assertMediaOwned:async()=>true,database:db,getVerifiedMedia:async()=>proof});
 let signCalls=0;const signUrl=async()=>{signCalls++;return 'https://cdn.example.invalid/signed';};
 await expectFail(()=>m5GuestPlayback({scope,authorizeGuest:async()=>false,assertMediaOwned:async()=>true,database:db,signUrl}),'M5_GUEST_DENIED');
 assert.equal(signCalls,0);
 const r=await m5GuestPlayback({scope,authorizeGuest:async()=>true,assertMediaOwned:async()=>true,database:db,signUrl});
 assert.equal(r.expiresIn,900);assert.equal(signCalls,1);
 await expectFail(()=>m5GuestPlayback({scope:{...scope,videoVersionId:'VER_V2'},authorizeGuest:async()=>true,assertMediaOwned:async()=>true,database:db,signUrl}),'M5_VERSION_UNAVAILABLE');
});
test('unverified/unpublished records cannot show up on guest Web',async()=>{
 const db=fakeDB();await m5PublishExisting({body,authorizeAdmin:async()=>true,assertMediaOwned:async()=>true,database:db,getVerifiedMedia:async()=>proof});
 const record=db.paths.get(m5VersionPath(scope));record.customerVisible=false;
 assert.throws(()=>m5TrustedVersion(record,scope),/M5_VERSION_UNAVAILABLE/);
 const listing=await m5GuestVersions({scope,authorizeGuest:async()=>true,assertMediaOwned:async()=>true,database:db});assert.equal(listing.versions.length,0);
});
