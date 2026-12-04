'use client';
/** Separate opt-in admin publication screen; main admin dashboard unchanged. */
import {useEffect,useState,type FormEvent} from 'react';
import {onAuthStateChanged,type User} from '@/lib/selfhost/auth-client';
import {browserAuth} from '@/lib/firebase/client';
export default function AdminReviewM5Page(){
 const [user,setUser]=useState<User|null>(null);
 const [eventId,setEventId]=useState('');const [productId,setProductId]=useState('');const [mediaId,setMediaId]=useState('');
 const [sequenceId,setSequenceId]=useState('');const [version,setVersion]=useState('VER_V1');
 const [fps,setFps]=useState('30000/1001');const [start,setStart]=useState('0');
 const [loading,setLoading]=useState(true);const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
 useEffect(()=>{
  try{return onAuthStateChanged(browserAuth(),u=>{setUser(u);setLoading(false);},()=>{setUser(null);setLoading(false);});}
  catch{setLoading(false);}
 },[]);
 async function submit(e:FormEvent){
  e.preventDefault();if(!user||!window.confirm(`Phát hành ${version} cho lịch ${eventId}? Khách có quyền xem sẽ nhìn thấy phiên bản này ngay sau khi xác minh.`))return;
  const parts=/^(\d+)\/([1-9]\d*)$/.exec(fps);if(!parts){setMessage('FPS không hợp lệ');return;}
  setBusy(true);setMessage('Đang kiểm tra file 1080p trong RustFS…');
  try{
   const body={scope:{eventId,productId,mediaId,videoVersionId:version},sequenceId,
    sequenceFps:{numerator:Number(parts[1]),denominator:Number(parts[2])},sequenceStartFrame:Number(start)};
   const send=async(force=false)=>fetch('/api/admin/premiere-video/publish-v2',{method:'POST',cache:'no-store',
    headers:{Authorization:`Bearer ${await user.getIdToken(force)}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
   let r=await send();if(r.status===401)r=await send(true);
   const data=await r.json();if(!r.ok)throw Error(`${data.code||'Không thể phát hành'} (HTTP ${r.status})`);
   setMessage(`Đã xác minh và phát hành ${version}. Frames: ${data.totalFrames}, SHA256: ${data.sha256}`);
  }catch(e){setMessage(e instanceof Error?e.message:'Không thể phát hành');}
  finally{setBusy(false);}
 }
 return <main style={{maxWidth:780,margin:'40px auto',padding:'0 18px'}}>
  <h1 style={{fontSize:'1.5rem',fontWeight:700,marginBottom:12}}>Amorri — Phát hành Video Review V2/V3</h1>
  <p style={{marginBottom:16}}>Chỉ chọn video MP4 1080p đã nằm trong Google Drive của sản phẩm và đồng bộ sang RustFS. Việc xác minh đọc lại toàn bộ file trên máy chủ; không sử dụng Docker Windows. Không chọn lịch khách khi chưa được phép thí điểm.</p>
  {loading?<p>Đang kiểm tra đăng nhập…</p>:!user?<p>Cần đăng nhập quản trị trước. <a href="/workspace">Về trang quản trị</a></p>:
   <form onSubmit={submit} style={{display:'grid',gap:12}}>
    <label>Mã lịch<input required minLength={3} value={eventId} onChange={e=>setEventId(e.target.value)}/></label>
    <label>Mã sản phẩm<input required minLength={3} value={productId} onChange={e=>setProductId(e.target.value)}/></label>
    <label>Drive File ID của bản MP4 1080p<input required minLength={10} value={mediaId} onChange={e=>setMediaId(e.target.value)}/></label>
    <label>Premiere Sequence ID<input required minLength={3} value={sequenceId} onChange={e=>setSequenceId(e.target.value)}/></label>
    <label>Phiên bản<select value={version} onChange={e=>setVersion(e.target.value)}>
     {['VER_V1','VER_V2','VER_V3','VER_V4','VER_V5'].map(v=><option key={v} value={v}>{v.replace('VER_','')}</option>)}
    </select></label>
    <label>FPS sequence<input required value={fps} onChange={e=>setFps(e.target.value)}/></label>
    <label>Frame bắt đầu<input type="number" min={0} required value={start} onChange={e=>setStart(e.target.value)}/></label>
    <button type="submit" disabled={busy}>{busy?'Đang kiểm chứng…':'Xác minh và phát hành review'}</button>
    {message&&<p role="status" style={{overflowWrap:'anywhere'}}>{message}</p>}
   </form>}
 </main>;
}
