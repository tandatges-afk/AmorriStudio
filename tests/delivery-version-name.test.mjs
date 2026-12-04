import test from 'node:test';
import assert from 'node:assert/strict';
import {versionedDeliveryName as name} from '../lib/domain/delivery-version-name.mjs';
for(const [base,label,expected] of [
 ['test','V1','test v1'],['test v1','V2','test v2'],['test V2','V3','test v3'],
 ['test v1 V2','V3','test v3'],['Test - V1','V2','Test v2'],['Test · V2','V3','Test v3'],
 ['V1 wedding','V2','V1 wedding v2'],['test','V1 (bản gốc)','test v1'],
 ['test v1',undefined,'test v1'],['test','unverified','test'],['Album','V0','Album']
])test(JSON.stringify([base,label]),()=>assert.equal(name(base,label),expected));
