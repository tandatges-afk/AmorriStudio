import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8');
const html=read('public/universe.html');
const js=html.split('<script id="amorri-universe-session-label">')[1].split('</script>')[0];
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(response,embedded=false){
 const make=()=>({childNodes:[{nodeType:3,textContent:'Đăng nhập '},{nodeType:1}],setAttribute(){}});
 const links=[make(),make()],events={};let observer,requests=0;
 const window={addEventListener:(k,v)=>events[k]=v,setInterval(){}};window.parent=embedded?{}:window;
 const document={hidden:false,querySelectorAll:()=>links,getElementById:()=>({}),addEventListener:(k,v)=>events[k]=v};
 const context={window,document,location:{protocol:'https:'},MutationObserver:class{constructor(fn){observer=fn}observe(){}},fetch:async(url,opts)=>{requests++;assert.equal(url,'/api/universe/session');assert.equal(opts.credentials,'same-origin');assert.equal(opts.cache,'no-store');return response()}};
 vm.runInNewContext(js,context);
 return {links,events,make,rerender:()=>observer(),requests:()=>requests};
}
const ok=(signedIn,admin)=>({ok:true,json:async()=>({signedIn,admin})});
const texts=f=>f.links.map(a=>a.childNodes[0].textContent);
test('admin label on both links; new hero keeps label on rerender',async()=>{const f=fixture(()=>ok(true,true));await tick();assert.deepEqual(texts(f),['Admin ','Admin ']);f.links[1]=f.make();f.rerender();assert.equal(texts(f)[1],'Admin ')});
test('guest and expired session show login; focus refresh updates after logout',async()=>{let response=ok(true,true);const f=fixture(()=>response);await tick();response={ok:false};await f.events.focus();assert.deepEqual(texts(f),['Đăng nhập ','Đăng nhập '])});
test('authenticated non-admin is not labelled Admin',async()=>{const f=fixture(()=>ok(true,false));await tick();assert.deepEqual(texts(f),['Workspace ','Workspace '])});
test('network error fails closed',async()=>{const f=fixture(()=>{throw Error('offline')});await tick();assert.equal(texts(f)[0],'Đăng nhập ')});
test('preview iframe never calls session endpoint',async()=>{const f=fixture(()=>ok(true,true),true);await tick();assert.equal(f.requests(),0)});
test('late admin response cannot overwrite a newer guest state',async()=>{let release;let n=0;const f=fixture(()=>++n===1?new Promise(r=>release=r):{ok:false});await f.events.focus();release(ok(true,true));await tick();assert.equal(texts(f)[0],'Đăng nhập ')});
test('server uses verified cookie and existing admin authorization, no-store, no identity response',()=>{const s=read('app/api/universe/session/route.ts');assert.match(s,/parseSelfHostedCookie\(request.headers.get\('cookie'\)\)/);assert.match(s,/await authenticatedUser\(/);assert.match(s,/admin:isAdmin\(actor\)/);assert.match(s,/private, no-store/);assert.match(s,/Vary':'Cookie/);assert.doesNotMatch(s,/Response\.json\(\{[^}]*\b(?:token|email|uid):/)});
test('theme finish scoped to workspace and preserves published media CSS',()=>{const s=read('app/universe-workspace.css').split('/* Universe workspace finish')[1];assert.ok(s);assert.doesNotMatch(s,/\.client-delivery|\.amorri-staff-portal/);for(const key of ['.detail-panel','.ops30-health-hero','.ops29-view-switch','.ops29-analytics-columns','.bg-indigo-700','.amorri-logo-badge'])assert.ok(s.includes(key));assert.ok(s.includes('Phiếu xác nhận dịch vụ'))});
