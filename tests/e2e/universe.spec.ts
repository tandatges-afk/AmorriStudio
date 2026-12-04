import {test,expect} from '@playwright/test';
test('public homepage, three worlds and workspace link',async({page})=>{
 await page.goto('/');await expect(page.locator('[data-workspace-login]').first()).toBeVisible();
 for(const brand of ['studio','concept','production']){await page.locator(`nav a[href="#${brand}"]`).first().click();await expect(page.locator('body')).toHaveAttribute('data-world',brand)}
 await page.goto('/workspace');await expect(page.locator('#account-identifier')).toBeVisible();await expect(page.locator('#account-identifier')).toHaveAttribute('type','text');
});
test('unauthenticated requests cannot read draft or upload',async({request})=>{
 for(const path of ['/api/universe/admin','/api/universe/admin/media/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa']){const r=await request.get(path);expect([401,403]).toContain(r.status())}
 const r=await request.post('/api/universe/admin/upload',{data:'not media'});expect([401,403]).toContain(r.status());
});
test('public projection does not include private state',async({request})=>{
 const r=await request.get('/api/universe/public');expect(r.status()).toBe(200);const v=await r.json();expect(v.schema).toBe(1);expect(Object.keys(v).sort()).toEqual(['contacts','profiles','projects','schema']);
 for(const p of v.projects)for(const a of p.media)expect(a.src).toMatch(/^\/api\/universe\/public\/media\/[a-f0-9-]{36}$/);
 const absent=await request.get('/api/universe/public/media/00000000-0000-4000-8000-000000000000');expect(absent.status()).toBe(404);
});
