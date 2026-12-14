const baseHeaders={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Permissions-Policy':'camera=(), microphone=(), geolocation=()'};
function output(body,type='application/json',status=200,headers={}){
 return new Response(type==='application/json'?JSON.stringify(body):body,{status,headers:{...baseHeaders,'Content-Type':type,...headers}});
}
async function tokenHash(value){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))].map(n=>n.toString(16).padStart(2,'0')).join('');}
async function session(request,db){
 const token=(request.headers.get('cookie')||'').match(/(?:^|;\s*)classupdate=([0-9a-f-]{36})(?:;|$)/)?.[1];
 return token?await db.prepare('SELECT * FROM sessions WHERE token=? AND expires>?').bind(await tokenHash(token),Date.now()).first():null;
}
async function createSession(request,db){
 const space=uid(),token=uid(),hashed=await tokenHash(token),now=Date.now();
 await db.batch([db.prepare('INSERT INTO demo_spaces VALUES(?,?)').bind(space,now),...['sunrise','cedar'].map(s=>db.prepare('INSERT INTO schools(space,school,records) VALUES(?,?,?)').bind(space,s,JSON.stringify(seed(s,now)))),db.prepare('INSERT INTO sessions VALUES(?,?,?,?,?)').bind(hashed,space,'sunrise','parent',now+7*86400000)]);
 const https=new URL(request.url).protocol==='https:';
 return {s:{token:hashed,space,school:'sunrise',actor:'parent'},headers:{'Set-Cookie':'classupdate='+token+'; Path=/; HttpOnly; '+(https?'Secure; SameSite=None; Partitioned':'SameSite=Lax')+'; Max-Age=604800'}};
}
async function schoolRow(db,s){
 const row=await db.prepare('SELECT records,version FROM schools WHERE space=? AND school=?').bind(s.space,s.school).first();check(row,'Workspace unavailable',404);return row;
}
async function mutate(db,s,action,data){
 for(let n=0;n<8;n++){const row=await schoolRow(db,s),d=JSON.parse(row.records);const result=d.purchase?schoolAction(d,s.actor,action,data):demoAction(d,s.actor,action,data);const updated=await db.prepare('UPDATE schools SET records=?,version=version+1 WHERE space=? AND school=? AND version=?').bind(JSON.stringify(d),s.space,s.school,row.version).run();if(updated.meta.changes===1)return result;}
 fail('This workspace changed. Try again.',409);
}
function csvFile(cells,name){const cell=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"';return output('\uFEFF'+cells.map(r=>r.map(cell).join(',')).join('\r\n'),'text/csv; charset=utf-8',200,{'Content-Disposition':'attachment; filename="'+name+'.csv"'});}
async function handle(request,env){
 const url=new URL(request.url);
 let path=url.pathname;
 if(path==='/ClassUpdate-v0.4.zip')return Response.redirect(new URL('/ClassUpdate-v0.4.1.zip',url),302);
 const privateSchool=path.startsWith('/school-api/');
 if(privateSchool)path=path.replace('/school-api/','/api/');
 const accountRoute=path.startsWith('/account-api/');
 if(path==='/catalog'&&request.method==='GET')return output({version:planVersion,plans:schoolPlans});
 if(['/account','/signin','/checkout'].includes(path))path='/';
 if(path==='/workspace')path='/demo';
 if(request.method==='GET'&&assets[path]){const a=assets[path];if(a.base64){return output(Uint8Array.from(atob(a.body),c=>c.charCodeAt(0)),a.type);}return output(a.body,a.type,200,(path==='/'||path==='/demo')?{'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'"}:{});}
 if(!path.startsWith('/api/')&&!accountRoute)fail('Page unavailable',404);
 check(env.DB,'Database unavailable',503);if(request.method==='POST'){
  check(request.headers.get('origin')===url.origin,'Request origin unavailable');check(request.headers.get('content-type')?.startsWith('application/json'),'JSON required',415);
 }else check(request.method==='GET','Method unavailable',405);
 if(accountRoute){
  const raw=await request.text();
  check(raw.length<16000,'Request too large',413);
  let body={};
  if(raw)try{body=JSON.parse(raw);}catch{fail('Invalid request.',400);}
  return accountRequest(request,env,path.slice('/account-api/'.length),body);
 }
 let s,headers={};
 if(privateSchool){
   const who=visitor(request,env);
   const access=await currentAccess(request,env,who.subject);
   check(access?.verified,'Sign in and complete verification first.',401);
   s=await privateMember(env.DB,who.subject,access.active_school);
   check(request.headers.get('x-cu-school')===s.school||url.searchParams.get('workspace')===s.school,'Return to your account and reopen this workspace.',409);
 }else s=await session(request,env.DB);
 if(!s&&path==='/api/state'&&request.method==='GET'){const created=await createSession(request,env.DB);s=created.s;headers=created.headers;}check(s,'Session expired. Reload the workspace.',401);
 if(path==='/api/state'&&request.method==='GET'){const r=await schoolRow(env.DB,s);const school=JSON.parse(r.records);return output(privateSchool?workspaceView(school,s.actor):demoView(school,s.actor),'application/json',200,headers);}
 if(path==='/api/file'&&request.method==='GET'){
  const id=url.searchParams.get('id'),d=JSON.parse((await schoolRow(env.DB,s)).records);
  const view=project(d,s.actor);check(view.submissions.some(v=>v.attachment?.id===id),'File unavailable',403);
  const f=await env.DB.prepare('SELECT mime,scan,body FROM attachments WHERE space=? AND school=? AND id=?').bind(s.space,s.school,id).first();check(f&&f.scan==='Approved','File is quarantined',403);return output(Uint8Array.from(atob(f.body),c=>c.charCodeAt(0)),f.mime,200,{'Content-Disposition':'attachment; filename="classwork.'+(f.mime==='application/pdf'?'pdf':f.mime==='image/png'?'png':'jpg')+'"','Content-Security-Policy':"sandbox; default-src 'none'"});
 }
 if(path==='/api/export'&&request.method==='GET'){
  const d=JSON.parse((await schoolRow(env.DB,s)).records),u=d.actors[s.actor];check(u.role==='admin');const kind=url.searchParams.get('kind');await mutate(env.DB,s,'export',{kind});
  if(kind==='roster')return csvFile([['roster_code','name','section'],...d.roster.map(v=>[v.code,v.name,v.section])],'school-roster');
  if(kind==='history')return csvFile([['record','student_code','date','value'],...d.attendance.filter(x=>x.confirmed).map(x=>['attendance',d.roster.find(s=>s.id===x.student)?.code,x.date,x.status]),...d.marks.filter(x=>x.published).map(x=>[x.title,d.roster.find(s=>s.id===x.student)?.code,x.date,x.score??x.status])],'school-history');fail('Unknown export',404);
 }
 check(request.method==='POST','Method unavailable',405);const raw=await request.text();check(raw.length<=(path==='/api/upload'?355000:40000),'Request too large',413);let p;try{p=JSON.parse(raw);}catch{fail('Invalid JSON',400);}check(p&&typeof p==='object','Invalid request',422);
 if(path==='/api/context'){
  check(!privateSchool);
  check(['sunrise','cedar'].includes(p.school)&&roles.includes(p.role),'Unknown demo membership');
  await env.DB.prepare('UPDATE sessions SET school=?,actor=? WHERE token=? AND space=?').bind(p.school,p.role,s.token,s.space).run();return output({ok:true});
 }
 if(path==='/api/upload'){
  const d=JSON.parse((await schoolRow(env.DB,s)).records),view=project(d,s.actor);
  check(view.who.role==='student'&&view.tasks.some(w=>w.id===p.task));
  check(typeof p.body==='string'&&p.body.length>0&&p.body.length<=349528,'File limit is 256 KB',422);
  let binary;try{binary=atob(p.body);}catch{fail('Invalid file encoding',422);}
  check(binary.length<=262144,'File limit is 256 KB',422);
  const ok=(p.mime==='application/pdf'&&binary.startsWith('%PDF-'))||(p.mime==='image/png'&&binary.startsWith('\x89PNG\r\n\x1a\n'))||(p.mime==='image/jpeg'&&binary.startsWith('\xff\xd8\xff'));
  check(ok,'Use a PDF, PNG or JPEG with matching content',422);
  const id=uid(),scan=p.mime==='application/pdf'&&p.body===assets['/practice.pdf'].body?'Approved':'Quarantined';
  await env.DB.prepare('INSERT INTO attachments VALUES(?,?,?,?,?,?,?,?,?)').bind(s.space,s.school,id,view.roster[0].id,p.task,p.mime,scan,p.body,Date.now()).run();
  return output({id,scan});
 }
 if(path==='/api/action'){
  if(privateSchool&&['addMember','revokeMember'].includes(p.action))return output(await changeMembership(env.DB,s,p.data,p.action));
  if(p.action==='submit'&&p.data?.attachment){const id=p.data.attachment;check(typeof id==='string','Invalid file reference',422);const d=JSON.parse((await schoolRow(env.DB,s)).records);const u=d.actors[s.actor];
   const f=await env.DB.prepare('SELECT id,scan FROM attachments WHERE space=? AND school=? AND id=? AND student=? AND task=?').bind(s.space,s.school,id,u.children[0]||'',p.data.task).first();check(f,'File unavailable');p.data.attachment={id:f.id,scan:f.scan};
  }
  const result=await mutate(env.DB,s,line(p.action,40),p.data||{});if(result.newActor)await env.DB.prepare('UPDATE sessions SET actor=? WHERE token=? AND school=?').bind(result.newActor,s.token,s.school).run();return output(result);}
 fail('Page unavailable',404);
}
export default {async scheduled(event,env){await runSchoolSchedule(env.DB,event.scheduledTime);},async fetch(request,env){try{return await handle(request,env);}catch(err){return output({error:err.status?err.message:'Workspace request failed. Please retry.'},'application/json',err.status||500);}}};
