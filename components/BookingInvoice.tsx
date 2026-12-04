'use client';
import {useState,useEffect,useRef,useMemo} from 'react';
import {Copy,Download,X} from 'lucide-react';
import type {StudioEvent} from '@/lib/domain/types';
import {serviceConfirmation,serviceConfirmationText,serviceConfirmationSvg,type ConfirmationBooking} from '@/lib/domain/booking-invoice.mjs';

// Same SVG for preview and export. Customer data is rendered entirely locally.
function invoicePng(svg:string):Promise<Blob>{
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml;charset=utf-8'})),img=new Image();
  img.onload=()=>{try{const c=document.createElement('canvas');c.width=img.naturalWidth*2;c.height=img.naturalHeight*2;const ctx=c.getContext('2d');if(!ctx)throw Error('Không thể tạo ảnh.');ctx.drawImage(img,0,0,c.width,c.height);c.toBlob(b=>b?resolve(b):reject(Error('Không thể tạo ảnh PNG.')),'image/png');}catch(e){reject(e);}finally{URL.revokeObjectURL(url);}};
  img.onerror=()=>{URL.revokeObjectURL(url);reject(Error('Không đọc được phiếu.'));};img.src=url;
 });
}
export function BookingInvoice({booking,onClose}:{booking:StudioEvent&ConfirmationBooking;onClose:()=>void}){
 const [message,setMessage]=useState(''),[saving,setSaving]=useState(false),[issued]=useState(()=>new Date()),[logo,setLogo]=useState('');
 const closeRef=useRef<HTMLButtonElement>(null);
 useEffect(()=>{closeRef.current?.focus();let cancelled=false;void fetch('/brand/amorri-mark.png').then(r=>{if(!r.ok)throw Error();return r.blob();}).then(b=>{if(b.type!=='image/png'||b.size>150000)return;const reader=new FileReader();reader.onload=()=>{if(!cancelled&&typeof reader.result==='string')setLogo(reader.result);};reader.readAsDataURL(b);}).catch(()=>{});return()=>{cancelled=true;};},[]);
 const result=useMemo(()=>{try{const p=serviceConfirmation(booking,issued);const c=typeof document!=='undefined'?document.createElement('canvas').getContext('2d'):null;const svg=serviceConfirmationSvg(p,c?(s,size,bold)=>{c.font=`${bold?'700':'400'} ${size}px Arial`;return c.measureText(s).width;}:undefined,logo);return {p,svg,error:''};}catch(e){return {p:null,svg:'',error:e instanceof Error?e.message:'Không đọc được thông tin phiếu'};}},[booking,issued,logo]);
 const copy=async()=>{if(!result.p)return;try{await navigator.clipboard.writeText(serviceConfirmationText(result.p));setMessage('Đã sao chép nội dung gửi khách.');}catch{setMessage('Không sao chép được. Hãy tải ảnh PNG.');}};
 const download=async()=>{if(!result.p)return;setSaving(true);setMessage('');try{const blob=await invoicePng(result.svg),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`${result.p.code}.png`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60_000);}catch(e){setMessage(e instanceof Error?e.message:'Không tạo được ảnh');}finally{setSaving(false);}};
 return <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 p-2 sm:p-4" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section role="dialog" aria-modal="true" aria-label="Phiếu xác nhận dịch vụ" className="flex max-h-full w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white text-[#242127] shadow-xl" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();onClose();}}}>
   <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4 py-3"><strong>Phiếu xác nhận dịch vụ</strong><button type="button" ref={closeRef} onClick={onClose} aria-label="Đóng hóa đơn"><X size={20}/></button></header>
   <div className="overflow-auto bg-[#eeedf0] p-2 sm:p-4">{result.error?<p role="alert" className="p-4">{result.error}</p>:<div className="mx-auto min-w-[520px] max-w-[1120px] bg-white shadow-sm"><img className="block h-auto w-full" alt="Phiếu xác nhận dịch vụ Amorri" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(result.svg)}`}/></div>}</div>
   {message&&<p role="status" className="px-4 pt-2 text-sm">{message}</p>}
   <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-200 p-3"><button type="button" className="secondary-button" onClick={()=>void copy()} disabled={!!result.error}><Copy size={16}/> Sao chép</button><button type="button" className="primary-button" onClick={()=>void download()} disabled={!!result.error||saving}><Download size={16}/> {saving?'Đang tạo…':'Tải ảnh PNG'}</button></footer>
  </section>
 </div>;
}
