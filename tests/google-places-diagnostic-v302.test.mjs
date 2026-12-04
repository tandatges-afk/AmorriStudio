// Existing filename retained for compatibility with any external test runner.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlacesProvider,parseGeoapifyResults,normalizePlaceInput} from '../lib/server/geoapify-places.ts';
import {foldPlaceText,rememberPlace,recentPlaces,mergePlaceSuggestions} from '../lib/domain/place-recent.ts';
const read = p => readFileSync(new URL('../'+p, import.meta.url),'utf8');
const route=read('app/api/places/route.ts');
const ui=read('lib/ui/MapLocationInput.tsx');
const fixture=(id='p1',label='Bến Ninh Kiều, Cần Thơ, Việt Nam',country='vn')=>({place_id:id,formatted:label,country_code:country});
const good=()=>Response.json({results:[fixture()]});
const item=(id,label)=>({id,label,source:'geoapify'});
const mock=fn=>createPlacesProvider({fetcher:fn});

test('Admin gate precedes provider and response remains private/no-store',()=>{
 assert.match(route,/authenticatedAdmin\(request\)/);
 assert.match(route,/if \(!admin\) return json\(\{error: 'Chỉ Admin được tìm địa điểm'\}, 403\)/);
 assert.ok(route.indexOf('if (!admin)')<route.indexOf('geoapifyPlaces.search('));
 assert.match(route,/private, no-store/);
 assert.match(route,/process\.env\.GEOAPIFY_API_KEY/);
 assert.doesNotMatch(route,/GOOGLE_MAPS_API_KEY|NEXT_PUBLIC_GEOAPIFY_API_KEY/);
 assert.doesNotMatch(ui,/GEOAPIFY_API_KEY|api\.geoapify\.com/);
});
test('provider calls fixed Geoapify endpoint with Vietnamese country filter',async()=>{
 const p=mock(async (url,opts)=>{
  assert.equal(url.origin,'https://api.geoapify.com');assert.equal(url.pathname,'/v1/geocode/autocomplete');
  assert.equal(url.searchParams.get('text'),'Bến Ninh Kiều');assert.equal(url.searchParams.get('lang'),'vi');
  assert.equal(url.searchParams.get('filter'),'countrycode:vn');assert.equal(url.searchParams.get('format'),'json');
  assert.equal(url.searchParams.get('apiKey'),'secret-test');assert.equal(url.searchParams.get('limit'),'6');
  assert.equal(opts.redirect,'error');assert.ok(opts.signal);return good();
 });
 const r=await p.search('  Bến  Ninh Kiều ','secret-test');
 assert.deepEqual(r,{items:[item('p1',fixture().formatted)],status:200});
 assert.ok(!JSON.stringify(r).includes('secret-test'));
});
test('invalid, short, long and pasted URLs do not consume quota',async()=>{
 const p=mock(async()=>{throw Error('unexpected call');});
 for(const q of ['','ab','a'.repeat(161),'https://maps.app.goo.gl/example','abc\0def'])assert.deepEqual(await p.search(q,'key'),{items:[],status:200});
 assert.equal((await p.search('Can Tho','')).code,'PLACES_MISSING_KEY');
});
test('parser limits results, removes duplicates, malformed and foreign rows',()=>{
 const rows=[fixture(),fixture('other',fixture().formatted),fixture('p1','Another'),fixture('uk','London','gb'),null,{},fixture('empty',''),...Array.from({length:10},(_,i)=>fixture('x'+i,'Địa điểm '+i))];
 const r=parseGeoapifyResults({results:rows});assert.equal(r.length,6);assert.equal(r[0].id,'p1');assert.equal(r[1].id,'x0');
 assert.throws(()=>parseGeoapifyResults({}),/INVALID_RESPONSE/);
});
test('provider classifies HTTP errors without disclosing response text',async()=>{
 for(const [status,code] of [[401,'PLACES_INVALID_KEY'],[403,'PLACES_INVALID_KEY'],[429,'PLACES_QUOTA'],[400,'PLACES_INVALID_REQUEST'],[500,'PLACES_UPSTREAM_ERROR']]){
  const p=mock(async()=>new Response('private upstream body secret-test',{status}));
  const r=await p.search('Can Tho','secret-test');assert.equal(r.code,code);assert.deepEqual(r.items,[]);assert.doesNotMatch(JSON.stringify(r),/secret-test|private upstream body/);
 }
});
test('network, timeout and malformed JSON fail safely; no error cache',async()=>{
 let n=0;const p=mock(async()=>{n++;if(n===1)throw new DOMException('secret-test','TimeoutError');if(n===2)return new Response('not-json');return good();});
 assert.equal((await p.search('Can Tho','key')).code,'PLACES_TIMEOUT');assert.equal((await p.search('Can Tho','key')).code,'PLACES_NETWORK_ERROR');assert.equal((await p.search('Can Tho','key')).status,200);assert.equal(n,3);
});
test('exact cache, case normalization, TTL and empty cache',async()=>{
 let n=0,time=1000;const p=createPlacesProvider({now:()=>time,fetcher:async url=>{n++;return url.searchParams.get('text')==='No result'?Response.json({results:[]}):good();}});
 await p.search('Cần Thơ','key');await p.search('  CẦN THƠ ','key');assert.equal(n,1);
 await p.search('Can Tho','key');assert.equal(n,2);time+=600001;await p.search('Cần Thơ','key');assert.equal(n,3);
 await p.search('No result','key');await p.search('No result','key');assert.equal(n,4);time+=60001;await p.search('No result','key');assert.equal(n,5);
});
test('identical concurrent searches coalesce and concurrency is bounded',async()=>{
 let n=0,finish;const held=new Promise(r=>finish=r);const p=mock(async()=>{n++;await held;return good();});
 const a=p.search('Can Tho','key'),b=p.search('can tho','key');const others=['query 1','query 2','query 3'].map(q=>p.search(q,'key'));
 assert.equal(n,4);assert.equal((await p.search('query 4','key')).code,'PLACES_RATE_LIMIT');finish();await Promise.all([a,b,...others]);assert.equal(n,4);
});
test('rolling one-second and 24-hour limits, recover after window',async()=>{
 let t=0,n=0;const p=createPlacesProvider({now:()=>t,fetcher:async()=>{n++;return good();}});
 for(let i=0;i<4;i++)assert.equal((await p.search('query '+i,'key')).status,200);
 assert.equal((await p.search('query 4','key')).code,'PLACES_RATE_LIMIT');
 for(let i=4;i<2500;i++){t+=1000;assert.equal((await p.search('query '+i,'key')).status,200);}
 assert.equal(n,2500);t+=1000;assert.equal((await p.search('query 2500','key')).code,'PLACES_DAILY_LIMIT');t+=86400000;assert.equal((await p.search('query 2500','key')).status,200);
});
test('accent-insensitive recent selections are session/user-object scoped',()=>{
 const a={},b={};const x=item('1','Bến Ninh Kiều, Cần Thơ'),y=item('2','Đồng Tháp');rememberPlace(a,x);rememberPlace(a,y);rememberPlace(a,x);
 assert.equal(foldPlaceText(' ĐỒNG  THÁP '),'dong thap');assert.deepEqual(recentPlaces(a,'ben ninh kieu'),[x]);assert.deepEqual(recentPlaces(a,'dong thap'),[y]);assert.deepEqual(recentPlaces(b,'dong thap'),[]);
 assert.deepEqual(mergePlaceSuggestions([x],[x,y]),[x,y]);assert.equal(normalizePlaceInput('  Can   Tho '),'Can Tho');
});
test('UI retains manual address, cancellation, attribution and existing Maps links',()=>{
 assert.match(ui,/googleMapUrl\(value\)/);assert.match(ui,/onChange\(e.target.value\)/);assert.match(ui,/ctrl.abort\(\)/);assert.match(ui,/Geoapify/);assert.match(ui,/openstreetmap.org\/copyright/);
 assert.match(ui,/searchValue===value&&searchUser===user/);assert.match(ui,/method:'POST'/);assert.match(ui,/if\(!enabled\|\|!active/);assert.match(route,/export async function POST/);
});
