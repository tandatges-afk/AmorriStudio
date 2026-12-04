'use client';
import {useEffect,useId,useState} from 'react';
import type {User} from '@/lib/selfhost/auth-client';
import {MapPin,ExternalLink} from 'lucide-react';
import {googleMapUrl} from '@/lib/domain/maps';
import {recentPlaces,rememberPlace,mergePlaceSuggestions,type LocationSuggestion} from '@/lib/domain/place-recent';

function safeItems(raw: unknown): LocationSuggestion[] {
 if (!Array.isArray(raw)) return [];
 return raw.slice(0,6).filter((item): item is LocationSuggestion => !!item && item.source === 'geoapify' && typeof item.id === 'string' && !!item.id && typeof item.label === 'string' && !!item.label);
}

export function MapLocationInput({value,onChange,user,className,placeholder,required=false,maxLength=240}:{value:string;onChange:(text:string)=>void;user:User;className?:string;placeholder?:string;required?:boolean;maxLength?:number}){
 const listId=useId(),[items,setItems]=useState<LocationSuggestion[]>([]),[error,setError]=useState(''),[active,setActive]=useState(false),[loading,setLoading]=useState(false),[enabled,setEnabled]=useState(true);
 const [searchValue,setSearchValue]=useState(''),[searchUser,setSearchUser]=useState<User|null>(null);
 useEffect(()=>{
  setItems([]);setError('');setLoading(false);setSearchValue(value);setSearchUser(user);
  // Pasted map links are complete values; do not send them to the geocoding provider.
  const query=value.trim();
  if(!enabled||!active||query.length<3||query.length>160||/https?:\/\//i.test(query))return;
  const local=recentPlaces(user,query).filter(item=>item.label.length<=maxLength);
  setItems(local);setLoading(true);
  const ctrl=new AbortController(),timer=setTimeout(async()=>{
   try{
    const token=await user.getIdToken();if(ctrl.signal.aborted)return;
    const response=await fetch('/api/places',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({input:query}),signal:ctrl.signal,cache:'no-store'});
    const data=await response.json();
    if(!ctrl.signal.aborted){
     setItems(mergePlaceSuggestions(local,response.ok?safeItems(data.items).filter(item=>item.label.length<=maxLength):[]));
     setError(typeof data.error==='string'?data.error:response.ok?'':'Không thể tải gợi ý. Bạn vẫn có thể nhập tay.');
    }
   }catch{if(!ctrl.signal.aborted)setError('Không thể tải gợi ý địa điểm. Bạn vẫn có thể nhập tay hoặc dán link Maps.');}
   finally{if(!ctrl.signal.aborted)setLoading(false);}
  },500);
  return()=>{clearTimeout(timer);ctrl.abort();};
 },[value,user,active,maxLength,enabled]);
 const map=googleMapUrl(value);
 // Hide any old response immediately when input or authenticated user changes.
 const current=enabled&&active&&searchValue===value&&searchUser===user;
 const visible=current?items:[];
 return <div className="relative min-w-0" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setActive(false);}}>
  <div className="flex items-center gap-1"><input required={required} maxLength={maxLength} autoComplete="off" className={`${className||''} min-w-0 flex-1`} value={value} onFocus={()=>setActive(true)} onChange={e=>{setActive(true);onChange(e.target.value);}} onKeyDown={e=>{if(e.key==='Escape'&&active){e.stopPropagation();setActive(false);}}} placeholder={placeholder||'Nhập địa chỉ hoặc dán link Google Maps'} aria-autocomplete="list" aria-controls={listId} aria-expanded={visible.length>0} role="combobox"/>
  {map&&<a href={map} target="_blank" rel="noopener noreferrer" aria-label="Mở địa điểm trên Google Maps" title="Mở Google Maps" className="rounded-lg border border-slate-200 p-2 text-indigo-700"><ExternalLink size={17}/></a>}</div>
  {visible.length>0&&<div id={listId} role="listbox" className="absolute z-50 mt-1 max-h-64 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">{visible.map(item=><button key={item.id} type="button" role="option" aria-selected={false} onMouseDown={e=>e.preventDefault()} onClick={()=>{rememberPlace(user,item);onChange(item.label);setActive(false);setItems([]);}} className="flex w-full items-start gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-800 hover:bg-indigo-50"><MapPin size={15} className="shrink-0 text-indigo-600"/>{item.label}</button>)}</div>}
  {current&&loading&&<p role="status" className="mt-1 text-[11px] font-normal text-slate-500">Đang tìm địa điểm…</p>}
  {current&&error&&<p role="status" className="mt-1 text-[11px] font-normal text-amber-700">{error}</p>}
  <p className="mt-1 text-[10px] font-normal text-slate-500"><button type="button" aria-pressed={enabled} onClick={()=>{setEnabled(v=>!v);setItems([]);setError('');}} className="mr-2 underline">{enabled?'Tắt gợi ý':'Bật gợi ý'}</button>Gợi ý từ <a href="https://www.geoapify.com/" target="_blank" rel="noopener" className="underline">Geoapify</a> · © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" className="underline">OpenStreetMap contributors</a>. Khi bật, nội dung tìm kiếm được gửi tới Geoapify. Tắt gợi ý hoặc dán link Maps để không gọi API.</p>
 </div>;
}
