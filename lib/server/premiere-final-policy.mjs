import {m5Request,m5AttachEnabled} from './premiere-review-m5.mjs';
const fail=()=>{throw Error('FINAL_BAD_REQUEST')};
const HEX=/^[a-f0-9]{64}$/;
export function finalInput(body){
 if(!body||typeof body!=='object'||Array.isArray(body)||Object.keys(body).length!==6||Object.keys(body).some(k=>!['scope','sequenceId','sequenceFps','sequenceStartFrame','expectedSha256','expectedFrames'].includes(k)))fail();
 if(typeof body.expectedSha256!=='string'||!HEX.test(body.expectedSha256)||!Number.isSafeInteger(body.expectedFrames)||body.expectedFrames<1||body.expectedFrames>20736000||body.sequenceStartFrame!==0)fail();
 const request=m5Request({scope:body.scope,sequenceId:body.sequenceId,sequenceFps:body.sequenceFps,sequenceStartFrame:body.sequenceStartFrame});
 return {...request,expectedSha256:body.expectedSha256,expectedFrames:body.expectedFrames};
}
export function finalEnabled(scope,env=process.env){return env.AMORRI_M5_ALLOW_PUBLISH==='1'&&m5AttachEnabled(scope,env);}
export function sameRate(a,b){return !!a&&!!b&&Number.isSafeInteger(a.numerator)&&Number.isSafeInteger(a.denominator)&&Number.isSafeInteger(b.numerator)&&Number.isSafeInteger(b.denominator)&&a.denominator>0&&b.denominator>0&&a.numerator>0&&b.numerator>0&&BigInt(a.numerator)*BigInt(b.denominator)===BigInt(b.numerator)*BigInt(a.denominator);}
export function assertFinalProof(input,p){if(p?.mediaSha256!==input.expectedSha256||p.totalFrames!==input.expectedFrames||!sameRate(p.previewFps,input.sequenceFps))throw Error('FINAL_PROOF_MISMATCH');return p;}
