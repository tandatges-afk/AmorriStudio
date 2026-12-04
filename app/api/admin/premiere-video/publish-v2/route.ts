/** M5: Admin-only, allowlisted, single existing Drive/RustFS 1080p review publication. */
import {requireAdmin,productById} from '@/lib/server/delivery-http';
import {findBooking} from '@/lib/server/event-storage';
import {listDeliveryMedia,readCurrentDriveR2Metadata} from '@/lib/server/delivery-media';
import {adminDatabase} from '@/lib/server/firebase-admin';
// @ts-ignore existing MJS module
import {createPresignedR2Url,videoObjectKeys} from '@/lib/server/r2-private-video.mjs';
// @ts-ignore M5 Node MJS boundary verified by tests
import {m5LiveEnabled,m5AttachEnabled,m5PublishExisting,m5VerifyS3,m5Request} from '@/lib/server/premiere-review-m5.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=300;
const h={'Cache-Control':'private, no-store, max-age=0','X-Content-Type-Options':'nosniff'};
const reply=(status:number,code:string)=>Response.json({ok:false,code},{status,headers:h});
export async function POST(request:Request){
 if(!m5LiveEnabled()||process.env.AMORRI_M5_ALLOW_PUBLISH!=='1')return reply(503,'M5_DISABLED');
 try{await requireAdmin(request);}catch{return reply(401,'M5_ADMIN_REQUIRED');}
 if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||''))return reply(415,'M5_JSON_ONLY');
 const size=Number(request.headers.get('content-length')||0);
 if(size>4096)return reply(413,'M5_BODY_TOO_LARGE');
 let body:unknown;
 try{const content=await request.text();if(content.length>4096)throw Error();body=m5Request(JSON.parse(content));}
 catch{return reply(400,'M5_BAD_REQUEST');}
 const input=body as {scope:{eventId:string;productId:string;mediaId:string;videoVersionId:string}};
 if(!m5AttachEnabled(input.scope))return reply(403,'M5_EVENT_NOT_ALLOWLISTED');
 let ownedProduct:Record<string,unknown>|null=null;
 try{
  const result=await m5PublishExisting({body:input,authorizeAdmin:async()=>true,
   assertMediaOwned:async(scope:{eventId:string;productId:string;mediaId:string})=>{
    const found=await findBooking(scope.eventId);
    const product=productById(found.value,scope.productId) as Record<string,unknown>;
    const list=await listDeliveryMedia(product,true);
    if(!list.some(f=>f.id===scope.mediaId&&f.isVideo))return false;
    ownedProduct=product;return true;
   },
   getVerifiedMedia:async(scope:{mediaId:string})=>{
    if(!ownedProduct)throw Error('M5_MEDIA_DENIED');
    const meta=await readCurrentDriveR2Metadata(scope.mediaId);
    if(meta.id!==scope.mediaId||typeof meta.mimeType!=='string'||!meta.mimeType.startsWith('video/'))throw Error('M5_MEDIA_INVALID');
    const key=videoObjectKeys(scope.mediaId,meta).find((x:{quality:string})=>x.quality==='1080p')?.key;
    if(!key)throw Error('M5_NO_VIDEO_KEY');
    const result=await m5VerifyS3({headUrl:createPresignedR2Url('HEAD',key),
      getUrl:createPresignedR2Url('GET',key)});
    return {...result,storageObjectKey:key};
   },database:adminDatabase()});
  return Response.json(result,{status:201,headers:h});
 }catch(e){
  const code=String((e as Error)?.message||'');
  if(code==='M5_VERSION_EXISTS')return reply(409,'M5_VERSION_EXISTS');
  if(code==='M5_MEDIA_DENIED'||code==='M5_MEDIA_INVALID')return reply(404,'M5_MEDIA_NOT_OWNED');
  if(code==='M5_BAD_REQUEST')return reply(400,'M5_BAD_REQUEST');
  if(code==='M5_PREVIEW_NOT_SYNCED')return reply(409,'M5_REVIEW_NOT_SYNCED');
  console.error('[M5 publish]',{code:/^M5_[A-Z_]+$/.test(code)?code:'M5_INTERNAL'});
  return reply(503,'M5_VERIFICATION_UNAVAILABLE');
 }
}
