import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync('src/model.js','utf8')+'\nexport {money,dateKey,validDate,parseRoster,seed};';
const m=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
test('School-local day crosses UTC midnight correctly',()=>{assert.equal(m.dateKey(new Date('2026-12-11T20:00:00Z'),'Asia/Karachi'),'2026-12-12');assert.equal(m.dateKey(new Date('2026-12-11T20:00:00Z'),'UTC'),'2026-12-11');});
test('Currency uses positive integer minor units',()=>{assert.equal(m.money('12345'),12345);for(const n of [0,-1,2.5,null,NaN,1e12])assert.throws(()=>m.money(n));});
test('Date and roster validation reject invalid records',()=>{assert.throws(()=>m.validDate('2026-02-30'));const rows=m.parseRoster('roster_code,name\nA1,Test Student\nA1,Other Student',m.seed('sunrise'));assert.equal(rows[1].error,'Duplicate roster code');});
