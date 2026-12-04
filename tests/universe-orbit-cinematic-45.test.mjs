import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const h=readFileSync(new URL('../public/universe.html',import.meta.url),'utf8');
test('approved render embedded as actual artwork; no flattened website screenshot',()=>{assert.match(h,/class="orbit44-emblem orbit45-render"/);assert.match(h,/<image width="1672" height="941" href="data:image\/webp;base64,/);assert.match(h,/mask-composite:intersect/);assert.match(h,/amorri-orbit-cinematic-45/)});
test('live links and published brand logos still used',()=>{assert.match(h,/data-orbit-brand="\$\{b.id\}"/);assert.match(h,/editorialLogo\(b\)/);assert.match(h,/requestAnimationFrame\(tick\)/);assert.match(h,/data-workspace-login/);});
