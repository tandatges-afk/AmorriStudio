import {authenticatedUser,isAdmin,publicAuthFailure} from '@/lib/server/firebase-admin';
import {parseSelfHostedCookie} from '@/lib/server/selfhost/session';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const headers={'Cache-Control':'private, no-store, max-age=0','Vary':'Cookie'};
// UI status only. Never return the session token, email or UID.
export async function GET(request:Request){
  const guest={signedIn:false,admin:false};
  if(process.env.AMORRI_AUTH_BACKEND!=='local')return Response.json(guest,{status:404,headers});
  const token=parseSelfHostedCookie(request.headers.get('cookie'));
  if(!token)return Response.json(guest,{status:401,headers});
  try{
    const actor=await authenticatedUser(new Request(request.url,{headers:{Authorization:`Bearer ${token}`}}));
    return Response.json({signedIn:true,admin:isAdmin(actor)},{headers});
  }catch(error){
    return Response.json(guest,{status:publicAuthFailure(error).status,headers});
  }
}
