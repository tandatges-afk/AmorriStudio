import {m5Request,m5AttachEnabled,m5Scope,m5LiveEnabled} from './premiere-review-m5.mjs';
const fail=()=>{throw Error('FINAL_BAD_REQUEST')};
const HEX=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
export function finalInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||![6,8].includes(Object.keys(body).length)||Object.keys(body).some(k=>!['scope','sequenceId','sequenceFps','sequenceStartFrame','expectedSha256','expectedFrames','sourceMediaId','jobId'].includes(k)))fail();
 const series=Object.keys(body).length===8;
 if(series&&(typeof body.sourceMediaId!=='string'||typeof body.jobId!=='string'||!/^[A-Za-z0-9_-]{10,80}$/.test(body.sourceMediaId)||!UUID.test(body.jobId)||body.scope?.videoVersionId!=='VER_'+body.jobId.replace(/-/g,'').slice(0,12)))fail();
 if(!series&&('sourceMediaId' in body||'jobId' in body))fail();
 if(typeof body.expectedSha256!=='string'||!HEX.test(body.expectedSha256)||!Number.isSafeInteger(body.expectedFrames)||body.expectedFrames<1||body.expectedFrames>20736000||body.sequenceStartFrame!==0)fail();
 const request=m5Request({scope:body.scope,sequenceId:body.sequenceId,sequenceFps:body.sequenceFps,sequenceStartFrame:body.sequenceStartFrame});
 return {...request,expectedSha256:body.expectedSha256,expectedFrames:body.expectedFrames,...(series?{sourceMediaId:body.sourceMediaId,jobId:body.jobId}:{})};
}
export function allFinalBookings(env=process.env){return m5LiveEnabled(env)&&env.AMORRI_FINAL_ALL_BOOKINGS==='1'&&/^[A-Za-z0-9_-]{10,200}$/.test(env.AMORRI_FINAL_DRIVE_ROOT_ID||'');}
export function finalScopeAllowed(scope,env=process.env){return m5AttachEnabled(scope,env)||(allFinalBookings(env)&&m5Scope(scope));}
export function finalEnabled(scope,env=process.env){return env.AMORRI_M5_ALLOW_PUBLISH==='1'&&finalScopeAllowed(scope,env);}
export function sameRate(a,b){return !!a&&!!b&&Number.isSafeInteger(a.numerator)&&Number.isSafeInteger(a.denominator)&&Number.isSafeInteger(b.numerator)&&Number.isSafeInteger(b.denominator)&&a.denominator>0&&b.denominator>0&&a.numerator>0&&b.numerator>0&&BigInt(a.numerator)*BigInt(b.denominator)===BigInt(b.numerator)*BigInt(a.denominator);}
export function assertFinalProof(input,p){if(p?.mediaSha256!==input.expectedSha256||p.totalFrames!==input.expectedFrames||!sameRate(p.previewFps,input.sequenceFps))throw Error('FINAL_PROOF_MISMATCH');return p;}
