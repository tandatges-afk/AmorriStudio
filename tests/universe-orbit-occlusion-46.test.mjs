import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const h=readFileSync(new URL('../public/universe.html',import.meta.url),'utf8');
test('rear orbit links and canvas are clipped by the A silhouette',()=>{for(const s of ['clipPathUnits="objectBoundingBox"','clip-rule="evenodd"','orbit46-behind-a','orbit46-rear','orbit46-near','p.z>=0?near:rear','layer.appendChild(n)','clip-path:url(#orbit46-behind-a)'])assert.ok(h.includes(s),s)});
test('art and occlusion move in one coordinate frame',()=>{assert.match(h,/\.orbit45-render\{transform:none;transition:none\}/);assert.match(h,/\.orbit44-scene\{transform:translate\(var\(--o45-x/);assert.match(h,/\.orbit46-rear:focus-within\{clip-path:none/)});
