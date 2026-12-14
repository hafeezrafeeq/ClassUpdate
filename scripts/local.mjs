import {randomBytes} from 'node:crypto';
import {existsSync,writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
export function localDB(path=':memory:'){
 const db=new DatabaseSync(path);db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='schools'").get())db.exec(readFileSync('drizzle/0001_workspace.sql','utf8'));
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='attachments'").get())db.exec(readFileSync('drizzle/0002_attachments.sql','utf8'));
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='cu_accounts'").get())db.exec(readFileSync('drizzle/0003_accounts.sql','utf8'));
 if(!db.prepare("SELECT name FROM pragma_table_info('cu_accounts') WHERE name='last_grant'").get())db.exec(readFileSync('drizzle/0004_factor_grants.sql','utf8'));
 function prepare(sql){return {bind(...args){return {first(){return db.prepare(sql).get(...args);},all(){return {results:db.prepare(sql).all(...args)};},run(){return {meta:db.prepare(sql).run(...args)};}};}};}
 return {db,prepare,batch(list){db.exec('BEGIN IMMEDIATE');try{const ret=list.map(i=>i.run());db.exec('COMMIT');return ret;}catch(e){db.exec('ROLLBACK');throw e;}}};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 await import('./build.mjs');const {default:worker}=await import('../dist/server/index.js');
 mkdirSync('.local',{recursive:true});const DB=localDB('.local/classupdate.sqlite');
 const keyPath='.local/factor.key';
 if(!existsSync(keyPath))writeFileSync(keyPath,randomBytes(32).toString('base64'),{mode:0o600,flag:'wx'});
 const env={DB,CU_MFA_KEY:readFileSync(keyPath,'utf8').trim(),localPreview:true};
 setInterval(()=>worker.scheduled({},env).catch(()=>console.error('Scheduled sandbox run failed.')),60000).unref();
 const args=process.argv.slice(2);
 const option=(flag,fallback)=>args.includes(flag)?args[args.indexOf(flag)+1]:fallback;
 const port=Number(option('--port',process.env.PORT||8000)),host=option('--host',process.env.HOST||'127.0.0.1');
 createServer(async(req,res)=>{try{
 const chunks=[];for await(const c of req)chunks.push(c);const scheme=req.headers['x-forwarded-proto']?.split(',')[0]||'http';const hostHeader=req.headers['x-forwarded-host']||req.headers.host;
 if(req.url==='/qa/mobile'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end('<!doctype html><html lang="en"><title>ClassUpdate mobile layout check</title><body style="margin:0;background:#e8ede9;display:grid;place-items:center;min-height:100vh"><iframe title="390 pixel mobile workspace" src="/" width="390" height="844" style="border:1px solid #bcc9bf;max-width:100vw"></iframe></body></html>');return;}
 const url=new URL(req.url,scheme+'://'+hostHeader);const headers=new Headers();for(const [k,v] of Object.entries(req.headers))if(v)headers.set(k,Array.isArray(v)?v.join(', '):v);
 // Local-only test visitor. Never trust incoming identity headers on the Node dev server.
 headers.set('oai-authenticated-user-id','local-school-owner');
 headers.set('oai-authenticated-user-email','owner@example.test');
 const response=await worker.fetch(new Request(url,{method:req.method,headers,body:['GET','HEAD'].includes(req.method)?undefined:Buffer.concat(chunks)}),env);
 res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}catch{res.writeHead(500).end('Request failed');}}).listen(port,host,()=>console.log('ClassUpdate on http://'+host+':'+port));
}
