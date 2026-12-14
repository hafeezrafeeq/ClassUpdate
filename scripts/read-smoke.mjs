// Synthetic handler benchmark, independent of the live deployment.
import assert from 'node:assert/strict';
import {localDB} from './local.mjs';
import './build.mjs';
const {default:app}=await import('../dist/server/index.js');
const env={DB:localDB()};
const route='https://school.test/api/state', visitors=20, rounds=25;
const samples=[];
const cookies=await Promise.all(Array.from({length:visitors},async()=>{
  const res=await app.fetch(new Request(route),env);
  assert.equal(res.status,200);
  return res.headers.get('set-cookie').split(';')[0];
}));
assert.equal(new Set(cookies).size,visitors);
const start=performance.now();
for(let n=0;n<rounds;n++){
  await Promise.all(cookies.map(async cookie=>{
    const request=new Request(route,{headers:{cookie}});
    const a=performance.now();
    const res=await app.fetch(request,env);
    assert.equal(res.status,200);
    const s=await res.json();
    assert.equal(s.who.role,'parent');
    assert.equal(s.roster.length,2);
    samples.push(performance.now()-a);
  }));
}
const duration=performance.now()-start;
samples.sort((a,b)=>a-b);
console.log(JSON.stringify({visitors,rounds,reads:samples.length,milliseconds:Math.round(duration),p95_ms:+samples[Math.ceil(samples.length*.95)-1].toFixed(1)}));
env.DB.db.close();
