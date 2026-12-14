import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import '../scripts/build.mjs';
import {animate,gsap,LocomotiveScroll} from '../vendor/animation/runtime.mjs';
const {default:worker}=await import('../dist/server/index.js');
const get=path=>worker.fetch(new Request('https://classupdate.example'+path),{});

test('The production artifact contains all three animation libraries at same-site URLs',async()=>{
  assert.equal(typeof animate,'function');
  assert.equal(typeof gsap.timeline,'function');
  assert.equal(typeof LocomotiveScroll,'function');
  for(const [url,path] of [['/motion-runtime.js','vendor/animation/runtime.mjs'],['/home-motion.js','web/home-motion.js']]){
    const res=await get(url);
    assert.equal(res.status,200);
    assert.match(res.headers.get('content-type'),/javascript/);
    assert.equal(await res.text(),await readFile(path,'utf8'));
  }
  const source=await get('/ClassUpdate-v0.4.1.zip');
  assert.equal(source.headers.get('Content-Type'),'application/zip');
  assert.equal((await get('/ClassUpdate-v0.4.zip')).status,302);
});

test('The animation loader respects reduced motion and disposes effects on preference changes',async()=>{
  const source=await (await get('/home.js')).text();
  const loader=source.slice(source.indexOf('function startLandingMotion()'),source.indexOf('async function landing()'));
  const intro={dataset:{},hasAttribute(){return this.dataset.entering!==undefined;}};
  let change,starts=0,stops=0,imports=0;
  const preference={matches:true,addEventListener(kind,callback){assert.equal(kind,'change');change=callback;}};
  const scope={
    document:{getElementById:()=>intro},location:{hash:''},window:{matchMedia:true,IntersectionObserver:true,scrollY:0},
    Element:{prototype:{animate:true}},matchMedia:()=>preference,setTimeout,clearTimeout,
    loadModule:async()=>{imports++;return {mountMotion(){starts++;return ()=>{stops++;};}};}
  };
  runInNewContext(loader.replaceAll('import(','loadModule(')+'\nstartLandingMotion()',scope);
  assert.equal(imports,0);
  assert.equal(intro.dataset.entering,undefined);
  preference.matches=false;await change();
  assert.equal(starts,1);
  preference.matches=true;await change();
  assert.equal(stops,1);
  // A late module response must not re-enable motion after opting out.
  preference.matches=false;const late=change();
  preference.matches=true;await change();await late;
  assert.equal(starts,1);
  assert.equal(intro.dataset.entering,undefined);
});
