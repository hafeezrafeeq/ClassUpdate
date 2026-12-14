// The owner-only preview has its own fictional tenant pair per browser session.
const catalog = [
  {id:'reports',name:'Reports & parent updates',price:250000}, {id:'work',name:'Assignments',price:150000},
  {id:'attendance',name:'Attendance',price:200000},{id:'qr',name:'QR attendance',price:50000},
  {id:'fees',name:'Fee collection',price:200000}
];
const roles = ['parent','teacher','student','admin','finance','operator','campus'];
const names = {parent:'Ayesha Ahmed',teacher:'Sara Malik',student:'Zoya Ahmed',admin:'Hamza Ali',finance:'Hina Shah',operator:'Platform operator',campus:'Campus admin'};
const uid = () => crypto.randomUUID();
function fail(message, status=400){throw Object.assign(new Error(message),{status});}
function check(ok,msg='Access denied',status=403){if(!ok)fail(msg,status);}
function line(value,limit=160){check(typeof value==='string' && value.trim() && value.trim().length<=limit && !/[\u0000-\u0008\u000b-\u001f]/.test(value),'Enter a valid value',422);return value.trim();}
function dateKey(date,zone='Asia/Karachi'){return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(date);}
function shift(key,n){const d=new Date(key+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);}
function validDate(s){check(typeof s==='string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s,'Choose a valid date',422);return s;}
function seed(key, now=Date.now()){
 const a=key==='sunrise', day=dateKey(now), school=a?'Sunrise Academy':'Cedar School';
 const roster=(a?[['zoya','Zoya Ahmed','7A','SA-701'],['ali','Ali Raza','7A','SA-702'],['noor','Noor Khan','7A','SA-703'],['omar','Omar Ahmed','5B','SA-502']]:[['mina','Mina Shah','7A','CS-701'],['bilal','Bilal Khan','7A','CS-702']]).map(([id,name,section,code])=>({id,name,section,code}));
 const sid=roster[0].id;
 const tasks=[['w1','Fractions practice','Mathematics',1,'Solve questions 1–6 on page 42. Show your working for each fraction.'],['w2','Plant cell diagram','Science',3,'Draw a plant cell and label its parts.'],['w3','A short book review','English',5,'Write one paragraph about a book you enjoyed.']].map(([id,title,subject,days,body])=>({id,title,subject,section:'7A',due:shift(day,days),body,published:true}));
 const attendance=[];for(let i=0;i<20;i++){for(const s of roster){attendance.push({id:s.id+':'+shift(day,-i),student:s.id,date:shift(day,-i),status:i===6?'Absent':'Present',confirmed:true});}}
 const marks=[['m1','Fractions quiz','Mathematics',18,20,0],['m2','Reading comprehension','English',17,20,2],['m3','Living systems','Science',22,25,4]].map(([id,title,subject,score,max,days])=>({id,title,subject,student:sid,score,max,published:true,date:shift(day,-days),status:'Scored'}));
 const actors={};for(const role of roles)actors[role]={role,name:names[role],sections:role==='teacher'?['7A']:[],children:role==='parent'?(a?['zoya','omar']:['mina']):role==='student'?[sid]:[]};
 if(!a){actors.student.name='Mina Shah';actors.parent.name='Sana Shah';}
 return {id:key,name:school,zone:'Asia/Karachi',currency:'PKR',campus:'Main campus',sections:['7A','5B'],actors,roster,modules:a?catalog.map(c=>c.id):['attendance'],catalog:catalog.map(c=>({...c})),priceVersion:1,attendance,marks,tasks,submissions:a?[{id:'s1',task:'w3',student:sid,body:'My reading journal.',time:now-86400000,feedback:'',reviewed:false}]:[],
 notices:[{id:'n1',title:'School library hours',body:'The library is open after lessons until 3:30 pm this week.',section:'all',date:shift(day,-1),read:[]}],
 activity:[{id:'a1',kind:'attendance',text:'Attendance confirmed',detail:'Marked present',date:day,time:now-7200000,student:sid},{id:'a2',kind:'reports',text:'Fractions quiz published',detail:'Mathematics · 18 / 20',date:day,time:now-10800000,student:sid},{id:'a3',kind:'work',text:'New science assignment',detail:'Plant cell diagram',date:shift(day,-1),time:now-86400000,section:'7A'}],
 invoices:a?[{id:'F-1001',student:sid,title:'Monthly tuition',amount:850000,due:shift(day,7),currency:'PKR'}]:[],ledger:[],plans:[],qr:[],scans:[],imports:[],invites:[],audit:[]};
}
function scope(d,actor){
 const u=d.actors[actor];check(u&&!u.revoked,'Session expired',401);
 const visible=d.roster.filter(s=>['admin','finance'].includes(u.role)||u.role==='campus'&&(d.sectionCampuses?.[s.section]||'Main campus')===(u.campus||'Main campus')||u.role==='teacher'&&u.sections.includes(s.section)||u.children.includes(s.id));
 return {u,visible,ids:new Set(visible.map(s=>s.id)),sections:new Set(u.role==='teacher'?u.sections:visible.map(s=>s.section))};
}
function project(d,actor,now=Date.now()){
 const {u,visible,ids,sections}=scope(d,actor), role=u.role,admin=role==='admin',op=role==='operator',academic=!['finance','operator'].includes(role),staff=['admin','campus','teacher'].includes(role);
 const on=m=>d.modules.includes(m), taskRows=academic&&on('work')?d.tasks.filter(t=>(admin||sections.has(t.section))&&(staff||t.published)):[];
 const taskIds=new Set(taskRows.filter(v=>role!=='teacher'||!u.subject||v.subject===u.subject).map(v=>v.id)),school={id:d.id,name:d.name,zone:d.zone,currency:d.currency,campus:role==='campus'?u.campus||d.campus:d.campus,modules:d.modules,sections:admin?d.sections:role==='campus'?d.sections.filter(k=>(d.sectionCampuses?.[k]||'Main campus')===(u.campus||'Main campus')):[...sections],campuses:admin?(d.campuses||['Main campus']):[d.campus]};
 return {school,who:{id:actor,role,name:u.name},day:dateKey(now,d.zone),roster:visible,
 attendance:academic&&on('attendance')?d.attendance.filter(v=>ids.has(v.student)&&(staff||v.confirmed)):[],
 marks:academic&&on('reports')?d.marks.filter(v=>ids.has(v.student)&&(staff||v.published)&&(role!=='teacher'||!u.subject||v.subject===u.subject)):[],
 tasks:taskRows.filter(v=>taskIds.has(v.id)),submissions:d.submissions.filter(v=>taskIds.has(v.task)&&ids.has(v.student)),
 notices:academic&&on('reports')?d.notices.filter(n=>n.section==='all'||sections.has(n.section)).map(n=>({...n,read:n.read.includes(actor)})):[],
 activity:academic?d.activity.filter(v=>(role!=='teacher'||!u.subject||!['work','reports'].includes(v.kind)||v.subject===u.subject)&&on(v.kind)&&(v.student?ids.has(v.student):sections.has(v.section))):[],
 invoices:on('fees')&&['finance','admin','parent'].includes(role)?d.invoices.filter(v=>ids.has(v.student)).map(v=>({...v,paid:d.ledger.filter(l=>l.invoice===v.id&&l.status==='success').reduce((sum,l)=>sum+l.amount,0)})):[],
 ledger:on('fees')&&['finance','admin','parent'].includes(role)?d.ledger.filter(l=>d.invoices.some(v=>v.id===l.invoice&&ids.has(v.student))):[],
 qr:staff&&on('qr')?d.qr.filter(v=>sections.has(v.section)&&!v.closed&&v.expires>now).map(q=>({...q,students:d.scans.filter(s=>s.session===q.session).map(s=>s.student)})):[],
 digest:role==='parent'?{email:!!u.digestEmail,outbox:(d.outbox||[]).filter(m=>m.actor===actor).map(m=>({date:m.date,subject:m.subject}))}:null,
 admin:(admin||op)?{catalog:d.catalog,version:d.priceVersion,plans:d.plans,audit:d.audit.slice(-60).reverse(),invites:admin?d.invites.map(({token,...rest})=>rest):[],teacherSections:admin?(d.actors.teacher?.sections||[]):[]}:null};
}
function money(v){const n=Number(v);check(Number.isSafeInteger(n)&&n>0&&n<=1000000000,'Enter a positive amount in minor units',422);return n;}
function parseRoster(csv,d){
 const rows=[];let fields=[],field='',quoted=false;
 for(let i=0;i<csv.length;i++){const c=csv[i];if(c==='"'){if(quoted&&csv[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(!quoted&&c===','){fields.push(field);field='';}else if(!quoted&&c==='\n'){fields.push(field.trim());rows.push(fields);fields=[];field='';}else field+=c;}
 if(field||fields.length){fields.push(field.trim());rows.push(fields);}check(!quoted&&rows.shift()?.join(',')==='roster_code,name','Header must be roster_code,name',422);
 check(rows.length>0&&rows.length<=200,'Use 1–200 rows',422);const seen=new Set(d.roster.map(s=>s.code));
 return rows.map((r,i)=>{const [code,name]=r.map(x=>x.trim());const error=r.length!==2||!/^[-\w]{1,40}$/.test(code)||!name||name.length>100?'Invalid row':seen.has(code)?'Duplicate roster code':'';seen.add(code);return {line:i+2,code,name,error};});
}
function act(d,actor,action,p,now=Date.now()){
 const {u,ids}=scope(d,actor), role=u.role,day=dateKey(now,d.zone);let result={};
 const allow=(...rs)=>check(rs.includes(role));const mod=m=>check(d.modules.includes(m),'This school has not enabled that module');
 const stu=id=>{check(ids.has(id));return d.roster.find(s=>s.id===id);};
 const sec=value=>{check(d.sections.includes(value)&&(role!=='teacher'||u.sections.includes(value))&&(role!=='campus'||(d.sectionCampuses?.[value]||'Main campus')===(u.campus||'Main campus')));return value;};
 const event=(kind,text,detail,ref)=>d.activity.unshift({id:uid(),kind,text,detail,time:now,date:day,...ref});
 const log=()=>d.audit.push({id:uid(),actor,action,date:day,time:now});
 if(action==='attendance'){
  allow('teacher','admin','campus');mod('attendance');const section=sec(p.section);const date=validDate(p.date);check(date<=day,'Choose today or earlier',422);
  const group=d.roster.filter(s=>s.section===section);check(group.length&&Array.isArray(p.rows)&&p.rows.length===group.length&&new Set(p.rows.map(r=>r.student)).size===group.length,'Complete the register',422);
  for(const r of p.rows){check(stu(r.student).section===section);check(['Present','Absent','Late','Leave'].includes(r.status),'Invalid attendance',422);const id=r.student+':'+date,old=d.attendance.find(v=>v.id===id);if(old?.confirmed&&old.status!==r.status)line(p.reason,240);if(!old?.confirmed||old.status!==r.status){event('attendance','Attendance confirmed',r.status+' · '+date,{student:r.student});}const entry={id,date,student:r.student,status:r.status,confirmed:true};if(old)Object.assign(old,entry);else d.attendance.push(entry);}
  d.qr.filter(q=>q.section===section&&q.day===date).forEach(q=>q.closed=true);
 }else if(action==='mark'){
  allow('teacher','admin','campus');mod('reports');stu(p.student);const status=p.status||'Scored';check(['Scored','Missing','Absent','Exempt'].includes(status),'Invalid mark status',422);
  const max=money(p.max),score=status==='Scored'?Number(p.score):null;if(status==='Scored')check(p.score!==''&&Number.isFinite(score)&&score>=0&&score<=max,'Score must be within the maximum',422);
  const m={id:uid(),student:p.student,title:line(p.title),subject:line(p.subject),max,score,status,date:day,published:!!p.published};d.marks.unshift(m);if(m.published)event('reports',m.title+' published',m.subject,{student:m.student,subject:m.subject});
 }else if(action==='publish'){
  allow('teacher','admin','campus');mod('reports');const m=d.marks.find(x=>x.id===p.id);check(m);stu(m.student);if(role==='teacher'&&u.subject)check(m.subject===u.subject);if(!m.published){m.published=true;event('reports',m.title+' published',m.subject,{student:m.student,subject:m.subject});}
 }else if(action==='assignment'){
  allow('teacher','admin','campus');mod('work');const t={id:uid(),section:sec(p.section),title:line(p.title),subject:line(p.subject),body:line(p.body,4000),due:validDate(p.due),published:true};d.tasks.push(t);event('work','New assignment',t.title,{section:t.section,subject:t.subject});
 }else if(action==='submit'){
  allow('student');mod('work');const s=stu(u.children[0]),t=d.tasks.find(x=>x.id===p.task&&x.published&&x.section===s.section);check(t);check(!p.file,'Use a validated attachment',422);
  const key=line(p.key||uid(),120),prior=d.submissions.find(x=>x.key===key&&x.student===s.id&&x.task===t.id);if(prior)return {receipt:prior.id};
  const sub={id:uid(),key,student:s.id,task:t.id,body:p.attachment&&!p.body?'':line(p.body,4000),attachment:p.attachment||null,time:now,late:day>t.due,reviewed:false,feedback:''};d.submissions.push(sub);result={receipt:sub.id};
 }else if(action==='review'){
  allow('teacher','admin','campus');mod('work');const sub=d.submissions.find(s=>s.id===p.id);check(sub);stu(sub.student);if(role==='teacher'&&u.subject)check(d.tasks.some(w=>w.id===sub.task&&w.subject===u.subject));sub.feedback=line(p.feedback,2000);sub.reviewed=true;event('work','Assignment reviewed',d.tasks.find(t=>t.id===sub.task).title,{student:sub.student,subject:d.tasks.find(t=>t.id===sub.task).subject});
 }else if(action==='notice'){
  allow('admin','teacher','campus');mod('reports');const section=p.section==='all'&&role==='admin'?'all':sec(p.section);d.notices.unshift({id:uid(),title:line(p.title),body:line(p.body,3000),section,date:day,read:[]});
 }else if(action==='read'){
  mod('reports');const n=d.notices.find(v=>v.id===p.id);check(project(d,actor,now).notices.some(v=>v.id===p.id));if(!n.read.includes(actor))n.read.push(actor);
 }else if(action==='qr'){
  allow('teacher','admin','campus');mod('attendance');mod('qr');const section=sec(p.section);
  d.qr.filter(q=>q.section===section&&!q.closed).forEach(q=>q.closed=true);
  const q={token:uid(),session:day+'/'+section,section,day,expires:now+300000,closed:false};d.qr.push(q);result={token:q.token};
 }else if(action==='scan'){
  allow('student');mod('qr');mod('attendance');const s=stu(u.children[0]);
  const q=d.qr.find(q=>q.token===p.token&&q.section===s.section&&q.day===day&&!q.closed&&q.expires>now);check(q,'Code expired or unavailable');
  const exists=d.scans.some(r=>r.session===q.session&&r.student===s.id);if(!exists){d.scans.push({student:s.id,session:q.session});const old=d.attendance.find(v=>v.date===day&&v.student===s.id);if(!old)d.attendance.push({id:s.id+':'+day,date:day,student:s.id,status:'Present',confirmed:false});}result={already:exists};
 }else if(action==='invoice'){
  allow('finance','admin');mod('fees');stu(p.student);const v={id:'F-'+(1001+d.invoices.length),student:p.student,title:line(p.title),amount:money(p.amount),due:validDate(p.due),currency:d.currency};d.invoices.push(v);result={invoice:v.id};
 }else if(action==='payment'){
  allow('finance','admin','parent');mod('fees');const v=d.invoices.find(x=>x.id===p.invoice);check(v);stu(v.student);const amount=money(p.amount),key=line(p.key,120);check(['success','failed'].includes(p.status)&&p.currency===v.currency,'Invalid sandbox payment',422);
  const old=d.ledger.find(l=>l.key===key);if(old){check(old.invoice===v.id&&old.amount===amount&&old.status===p.status,'Reference already used',409);return {receipt:old.receipt,status:old.status};}
  const paid=d.ledger.filter(l=>l.invoice===v.id&&l.status==='success').reduce((n,l)=>n+l.amount,0);
  check(amount<=v.amount-paid,'Amount exceeds remaining balance',422);const receipt=p.status==='success'?'R-'+(1001+d.ledger.filter(l=>l.receipt).length):null;
  d.ledger.push({key,invoice:v.id,status:p.status,amount,currency:v.currency,time:now,receipt});result={receipt,status:p.status};
 }else if(action==='plan'){
  allow('admin');check(Array.isArray(p.modules)&&p.modules.every(k=>d.catalog.some(c=>c.id===k)),'Invalid module',422);const modules=[...new Set(p.modules)];check(!modules.includes('qr')||modules.includes('attendance'),'QR requires Attendance',422);check(p.version===d.priceVersion,'The catalog changed',409);
  const total=d.catalog.filter(c=>modules.includes(c.id)).reduce((n,c)=>n+c.price,0);const plan={id:'SUB-'+(1001+d.plans.length),modules,total,version:d.priceVersion,date:day,state:'Sandbox active',lines:d.catalog.filter(c=>modules.includes(c.id)).map(c=>({...c})),currency:d.currency};d.plans.push(plan);d.modules=modules;result={plan:plan.id};
 }else if(action==='price'){
  allow('operator');const c=d.catalog.find(x=>x.id===p.module);check(c);c.price=money(p.amount);d.priceVersion++;
 }else if(action==='previewRoster'){
  allow('admin');const section=sec(p.section),rows=parseRoster(line(p.csv,25000),d);d.imports=d.imports.filter(i=>i.expires>now);const token=uid();if(rows.every(r=>!r.error))d.imports.push({token,actor,section,rows,expires:now+600000});return {rows,token:rows.some(r=>r.error)?null:token};
 }else if(action==='commitRoster'){
  allow('admin');const v=d.imports.find(x=>x.token===p.token&&x.actor===actor&&x.expires>now);check(v,'Preview expired or already committed',409);for(const r of v.rows){check(!d.roster.some(s=>s.code===r.code),'Roster changed; preview again',409);d.roster.push({id:uid(),name:r.name,code:r.code,section:v.section});}d.imports=d.imports.filter(x=>x!==v);
 }else if(action==='invite'){
  allow('admin');stu(p.student);check(p.approved===true,'Confirm the fictional guardian link',422);const v={id:uid(),token:uid(),student:p.student,name:line(p.name),expires:now+86400000,status:'Pending'};d.invites.push(v);result={token:v.token};
 }else if(action==='redeem'){
  const i=d.invites.find(v=>v.token===p.token&&v.status==='Pending'&&v.expires>now);check(i,'Invitation invalid or expired');const id='guardian-'+i.id;d.actors[id]={role:'parent',name:i.name,children:[i.student],sections:[]};i.status='Accepted';result={newActor:id};
 }else if(action==='revoke'){
  allow('admin');const i=d.invites.find(v=>v.id===p.id);check(i);i.status='Revoked';const account=d.actors['guardian-'+i.id];if(account)account.children=[];
 }else if(action==='export'){
  allow('admin');check(['roster','history'].includes(p.kind),'Unknown export',404);
 }else if(action==='correctMark'){
  allow('teacher','admin','campus');mod('reports');const m=d.marks.find(x=>x.id===p.id);check(m);stu(m.student);if(role==='teacher'&&u.subject)check(m.subject===u.subject);const reason=line(p.reason,240);const score=Number(p.score);check(p.score!==''&&Number.isFinite(score)&&score>=0&&score<=m.max,'Invalid score',422);
  m.corrections||=[];m.corrections.push({score:m.score,status:m.status,reason,time:now});m.score=score;m.status='Scored';if(m.published)event('reports',m.title+' corrected',m.subject,{student:m.student,subject:m.subject});
 }else if(action==='settings'){
  allow('admin');const name=line(p.name);const zone=line(p.zone);try{new Intl.DateTimeFormat('en',{timeZone:zone});}catch{fail('Invalid timezone',422);}d.name=name;d.zone=zone;
 }else if(action==='section'){
  allow('admin');const s=line(p.name,30);check(!d.sections.includes(s),'Section already exists',409);d.sections.push(s);d.sectionCampuses||={};const campus=p.campus||'Main campus';check((d.campuses||['Main campus']).includes(campus),'Unknown campus',422);d.sectionCampuses[s]=campus;
 }else if(action==='campus'){
  allow('admin');const c=line(p.name,70);d.campuses||=['Main campus'];check(!d.campuses.includes(c),'Campus already exists',409);d.campuses.push(c);
 }else if(action==='digestPreference'){
  allow('parent');u.digestEmail=!!p.email;
 }else if(action==='sandboxDigest'){
  allow('parent');check(u.digestEmail,'Enable the email sandbox first',422);d.outbox||=[];
  const visible=project(d,actor,now).activity.filter(r=>r.date===day);
  const seen=new Set(d.outbox.filter(m=>m.actor===actor&&m.date===day).flatMap(m=>m.events));
  const fresh=visible.filter(r=>!seen.has(r.id));if(!fresh.length)return {queued:false};
  d.outbox.push({actor,date:day,events:fresh.map(r=>r.id),subject:'You have school updates. Sign in to ClassUpdate.'});result={queued:true};
 }else if(action==='bulkMarks'){
  allow('teacher','admin','campus');mod('reports');const section=sec(p.section);
  check(Array.isArray(p.rows)&&p.rows.length>0&&new Set(p.rows.map(r=>r.student)).size===p.rows.length,'Check the student rows',422);
  for(const r of p.rows){check(stu(r.student).section===section);act(d,actor,'mark',{student:r.student,title:p.title,subject:p.subject,max:p.max,score:r.score,status:r.status,published:p.published},now);}
 }else if(action==='teacherSection'){
  allow('admin');d.actors.teacher.sections=[sec(p.section)];
 }else{fail('Unknown action',404);}
 log();return result;
}
