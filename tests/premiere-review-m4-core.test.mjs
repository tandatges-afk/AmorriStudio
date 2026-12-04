import test from 'node:test';
import assert from 'node:assert/strict';
import {m4AdminList,m4GuestList,m4GuestPost,m4VersionPath,m4LiveFlag} from '../lib/server/premiere-review-live-m4.mjs';
const scope={eventId:'QA_EVENT01',productId:'QA_PRODUCT01',mediaId:'QA_MEDIA01',videoVersionId:'QA_V001'};
const validVersion={...scope,schema:'amorri-video-version-v1',storageState:'published',customerVisible:true,
 sequenceId:'QA_SEQUENCE01',sequenceStartFrame:0,totalFrames:210,
 previewFps:{numerator:30000,denominator:1001},sequenceFps:{numerator:30000,denominator:1001},
 frameAligned:false,mediaSha256:'a'.repeat(64),verifiedAt:1795000000000};
function fakeDb(version=validVersion){
 const values=new Map([[m4VersionPath(scope),version]]),reads=[];
 let seq=0;
 const ref=path=>({
   async once(){reads.push(path);return {val:()=>values.get(path)??null};},
   limitToLast(){return this;},
   push(){const key='comment'+String(++seq);return {key,async set(row){const old=values.get(path)||{};values.set(path,{...old,[key]:row});}};}
 });
 return {ref,reads,values};
}
const auth=async()=>true;
const find=async()=>true;
test('disabled unless explicit flag AND postgres + local auth',()=>{
 assert.equal(m4LiveFlag({AMORRI_VIDEO_V2_LIVE_ENABLED:'1'}),false);
 assert.equal(m4LiveFlag({AMORRI_VIDEO_V2_LIVE_ENABLED:'1',AMORRI_DATABASE_BACKEND:'postgres',AMORRI_AUTH_BACKEND:'local'}),true);
});
test('unpublished video cannot be read or commented on',async()=>{
 const db=fakeDb({...validVersion,customerVisible:false,storageState:'quarantined-verified'});
 await assert.rejects(m4AdminList({scope,authorizeAdmin:auth,assertProduct:find,database:db}),/M4_VERSION_NOT_PUBLISHED/);
 await assert.rejects(m4GuestList({scope,authorizeGuest:auth,database:db}),/M4_VERSION_NOT_PUBLISHED/);
 await assert.rejects(m4GuestPost({scope,body:{videoVersionId:scope.videoVersionId,frameIndex:5,name:'QA',text:'test'},authorizeGuest:auth,throttle:auth,database:db}),/M4_VERSION_NOT_PUBLISHED/);
});
test('admin/guest authorization happens before ANY DB read',async()=>{
 const db=fakeDb();
 await assert.rejects(m4AdminList({scope,authorizeAdmin:async()=>false,assertProduct:find,database:db}),/M4_ADMIN_DENIED/);
 await assert.rejects(m4GuestList({scope,authorizeGuest:async()=>false,database:db}),/M4_GUEST_DENIED/);
 await assert.rejects(m4GuestPost({scope,body:{},authorizeGuest:async()=>false,database:db}),/M4_GUEST_DENIED/);
 assert.deepEqual(db.reads,[]);
});
test('product denial blocks reads before version lookup',async()=>{
 const db=fakeDb();
 await assert.rejects(m4AdminList({scope,authorizeAdmin:auth,assertProduct:async()=>false,database:db}),/M4_MEDIA_DENIED/);
 assert.deepEqual(db.reads,[]);
});
test('V1/V2/V3 version identity cannot leak across scope',async()=>{
 const db=fakeDb();
 await assert.rejects(m4AdminList({scope:{...scope,videoVersionId:'QA_V002'},authorizeAdmin:auth,assertProduct:find,database:db}),/M4_VERSION_NOT_PUBLISHED/);
 await assert.rejects(m4AdminList({scope:{...scope,mediaId:'QA_OTHER'},authorizeAdmin:auth,assertProduct:find,database:db}),/M4_VERSION_NOT_PUBLISHED/);
});
test('published guest writes immutable exact frame to version-specific path; admin/guest read it',async()=>{
 const db=fakeDb();
 const x=await m4GuestPost({scope,body:{videoVersionId:scope.videoVersionId,frameIndex:49,name:'QA',text:'Adjust the cut'},authorizeGuest:auth,throttle:auth,database:db});
 assert.equal(x.frameIndex,49); assert.equal(x.ok,true);
 const a=await m4AdminList({scope,authorizeAdmin:auth,assertProduct:find,database:db});
 assert.equal(a.schema,'amorri-live-secure-comments-v2');assert.equal(a.comments.length,1);
 assert.equal(a.comments[0].frameIndex,49);assert.equal(a.comments[0].exactPremiereSeekAllowed,false);
 assert.equal(a.sequence.frameAligned,false);assert.equal(a.databaseWritePerformed,false);
 const g=await m4GuestList({scope,authorizeGuest:auth,database:db});
 assert.equal(g.comments.length,1);assert.equal(g.comments[0].frameIndex,49);
});
test('guest cannot spoof metadata, wrong version, frame outside bounds, or bypass throttle',async()=>{
 const db=fakeDb(),args={scope,authorizeGuest:auth,throttle:auth,database:db};
 for(const body of [
 {videoVersionId:'QA_V002',frameIndex:0,name:'QA',text:'oops'},
 {videoVersionId:'QA_V001',frameIndex:210,name:'QA',text:'oops'},
 {videoVersionId:'QA_V001',frameIndex:2.5,name:'QA',text:'oops'},
 {videoVersionId:'QA_V001',frameIndex:4,name:'QA',text:'oops',sequenceId:'QA_SEQUENCE01'},
 ])await assert.rejects(m4GuestPost({...args,body}),/REVIEW_/);
 await assert.rejects(m4GuestPost({...args,body:{videoVersionId:'QA_V001',frameIndex:1,name:'QA',text:'oops'},throttle:async()=>false}),/M4_THROTTLED/);
});
