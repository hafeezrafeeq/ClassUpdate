function messageLimit(d){
  return d.purchase?d.purchase.messages:(d.id==='sunrise'&&d.modules.includes('reports')?1500:0);
}
function demoMessages(d){
  d.messaging??={time:'16:00',days:[1,2,3,4,5],skipEmpty:true,ready:false};
  d.deliveries??=[];
}
function guardianMailbox(d,actor,view){
  const guardian=d.actors[actor];
  view.digest.whatsapp=!!guardian.whatsapp;
  view.digest.updates=d.deliveries.filter(m=>m.recipient===actor && m.status==='Delivered'
    && guardian.children.includes(m.student) && m.reportId).map(({reportId,student,day,body,link})=>({reportId,student,day,body,link}));
}
function demoView(d,actor){
  demoMessages(d);
  const view=project(d,actor);
  view.school.hasMessaging=messageLimit(d)>0;
  if(view.who.role==='admin'){
    view.admin.messaging=d.messaging;
    view.admin.deliveries=d.deliveries;
    view.admin.messageLimit=messageLimit(d);
  }
  if(view.digest)guardianMailbox(d,actor,view);
  return view;
}
function demoAction(d,actor,action,p){
  if(['consent','messaging','simulate','retryDelivery','confirmDelivery'].includes(action)){
    demoMessages(d);
    return schoolAction(d,actor,action,p);
  }
  return act(d,actor,action,p);
}
function workspaceView(d,actor) {
  const view=project(d,actor);
  view.school.brand=d.brand;
  view.who.subject=d.actors[actor].subject||'';
  view.school.setup=d.setup;
  view.school.subjects=d.subjects;
  view.school.widgets=d.widgets;
  view.school.hasMessaging=messageLimit(d)>0;
  if(view.admin){
    view.admin.purchase=d.purchase;
    view.admin.messageLimit=messageLimit(d);
    view.admin.team=Object.entries(d.actors).filter(([k])=>k!=='admin').map(([id,u])=>({
      id,name:u.name,role:u.role,section:u.sections[0],active:!u.revoked
    }));
    view.admin.messaging=d.messaging;
    view.admin.deliveries=d.deliveries;
  }
  if(view.digest)guardianMailbox(d,actor,view);
  return view;
}
async function changeMembership(db,s,p,action) {
  check(s.actor==='admin');
  for(let attempt=0;attempt<5;attempt++){
    const row=await schoolRow(db,s),d=JSON.parse(row.records);
    const id=action==='addMember'?uid():line(p.id,64);
    check(d.setup,'Save the school profile first.',409);
    const writes=[];
    const eventId=uid();
    // A unique audit event ties each conditional write to this exact school revision.
    const applied="EXISTS (SELECT 1 FROM schools WHERE space=? AND school=? AND json_extract(records,'$.audit[#-1].id')=?)";
    const revision=[s.space,s.school,eventId];
    let token;
    if(action==='addMember'){
      const email=line(p.email,200).toLowerCase();
      check(/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email),'Enter a valid account email.',422);
      check(['teacher','student','parent','finance','campus'].includes(p.role),'Select a role.',422);
      const sections=[],children=[];
      if(p.role==='finance')check(d.modules.includes('fees'),'Choose a plan with fee collection.',409);
      if(p.role==='teacher'){
        check(d.sections.includes(p.section),'Choose an existing section.',422);
        check(d.subjects.includes(p.subject),'Choose a subject from the school profile.',422);
        sections.push(p.section);
      }
      if(['parent','student'].includes(p.role)){
        check(d.roster.some(r=>r.id===p.student)&&p.approved===true,'Approve a student link first.',422);
        children.push(p.student);
      }else{
        const staff=Object.values(d.actors).filter(u=>!u.revoked&&!['student','parent'].includes(u.role));
        check(staff.length<d.purchase.staff,'Staff limit reached.',409);
      }
      token=uid();
      if(p.role==='campus')check(d.campuses.includes(p.campus),'Choose a campus.',422);
      d.actors[id]={role:p.role,name:line(p.name,80),sections,children,subject:p.role==='teacher'?line(p.subject,80):'',campus:p.role==='campus'?p.campus:d.campus};
      writes.push(db.prepare(`INSERT INTO cu_invitations(id,school,token_hash,email_hash,actor,expires)
        SELECT ?,?,?,?,?,? WHERE ${applied}`).bind(id,s.school,await tokenHash(token),await tokenHash(email),id,Date.now()+86400000,...revision));
    }else{
      check(id!=='admin' && Object.hasOwn(d.actors,id));
      d.actors[id].revoked=true;
      d.actors[id].whatsapp=false;
      writes.push(db.prepare('UPDATE cu_invitations SET revoked=1 WHERE id=? AND school=? AND '+applied).bind(id,s.school,...revision),
        db.prepare('DELETE FROM cu_members WHERE actor=? AND school=? AND '+applied).bind(id,s.school,...revision));
    }
    d.audit.push({id:eventId,actor:s.actor,action,time:Date.now(),date:dateKey(Date.now(),d.zone)});
    const responses=await db.batch([
      db.prepare('UPDATE schools SET records=?,version=version+1 WHERE space=? AND school=? AND version=?').bind(JSON.stringify(d),s.space,s.school,row.version),
      ...writes
    ]);
    if(responses[0].meta.changes===1)return {token};
  }
  fail('The roster changed. Retry your update.',409);
}
function schoolAction(d,actor,action,p,now=Date.now()){
  const u=d.actors[actor];
  check(u&&!u.revoked);
  check(!['plan','price','redeem','invite','revoke','teacherSection'].includes(action),'Manage access and billing from your account.');
  if(action==='settings')check(!d.purchase);
  if(d.purchase&&!d.setup)check(action==='profile','Save the school profile first.',409);
  if(action==='campus')check(d.campuses.length<d.purchase.campuses,'Campus limit reached.',409);
  if(action==='commitRoster'){
    const preview=d.imports.find(i=>i.token===p.token);
    check(preview && preview.rows.length+d.roster.length<=d.purchase.students,'Review the import and student limit.',409);
  }
  if(action==='consent'){
    check(u.role==='parent'&&messageLimit(d)>0);
    u.whatsapp=p.enabled===true;
    u.consentTime=now;
  }else if(action==='profile'){
    check(u.role==='admin');
    d.name=line(p.name,100);
    check(/^#[0-9a-f]{6}$/i.test(p.brand),'Choose a valid brand colour.',422);
    d.brand=p.brand;
    try{new Intl.DateTimeFormat('en',{timeZone:line(p.zone,80)});}catch{fail('Choose a valid timezone.',422);}
    d.zone=p.zone;
    d.subjects=line(p.subjects,500).split(',').map(x=>line(x,70));
    check(['PKR','USD','GBP','EUR','AED'].includes(p.currency),'Choose a currency.',422);
    check(!d.invoices.length||d.currency===p.currency,'Existing invoices use the current currency.',409);
    d.currency=p.currency;
    check(Array.isArray(p.widgets)&&p.widgets.every(w=>['attendance','reports','work'].includes(w)));
    d.widgets=[...new Set(p.widgets)];
    if(!d.sections.length){
      const section=line(p.section,30);
      d.sections.push(section);d.sectionCampuses={[section]:d.campus};
    }
    d.setup=true;
  }else if(['messaging','simulate','retryDelivery','confirmDelivery'].includes(action)){
    check(u.role==='admin'&&messageLimit(d)>0);
    messageAction(d,action,p,now);
  }else{
    if(u.role==='teacher'&&u.subject&&['assignment','mark','bulkMarks'].includes(action))check(p.subject===u.subject,'Choose your assigned subject.');
    return act(d,actor,action,p,now);
  }
  d.audit.push({id:uid(),actor,action,date:dateKey(now,d.zone),time:now});
  return {};
}
function queueDaily(d,now,manual=false) {
  const cfg=d.messaging;
  if(!cfg.ready||!messageLimit(d))return;
  const day=dateKey(now,d.zone);
  const time=new Intl.DateTimeFormat('en-GB',{timeZone:d.zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
  if(!manual && (time<cfg.time||cfg.holidays?.includes(day)||!cfg.days.includes(new Date(day+'T12:00Z').getUTCDay())))return;
  for(const [recipient,contact] of Object.entries(d.actors)){
    if(contact.role!=='parent'||contact.revoked||!contact.whatsapp)continue;
    for(const student of contact.children){
      const pupil=d.roster.find(s=>s.id===student);
      if(!pupil)continue;
      const key=[d.id,student,recipient,day].join('/');
      if(d.deliveries.some(m=>m.key===key))continue;
      const changed=d.activity.some(a=>a.date===day&&d.modules.includes(a.kind)&&(a.student===student||a.section===pupil.section))
        || d.notices.some(n=>n.date===day&&(n.section==='all'||n.section===pupil.section))
        || d.attendance.some(r=>r.student===student&&r.date===day&&r.confirmed);
      if(!changed&&cfg.skipEmpty)continue;
      const reportId=uid();
      const link=d.purchase?'/account?school='+encodeURIComponent(d.id)+'&report='+reportId:'/demo#report='+reportId;
      const body=cfg.language==='ur'
        ?(changed?'اسکول کی روزانہ رپورٹ تیار ہے۔ دیکھنے کے لیے سائن ان کریں۔':'آج کوئی نئی اطلاع نہیں ہے۔')
        :(changed?'Your school update is ready. Sign in to ClassUpdate.':'No new updates today.');
      d.deliveries.unshift({key,recipient,student,day,status:'Queued',attempts:0,reportId,body,link});
    }
  }
}
function sandboxDispatch(d,m,outcome){
  const contact=d.actors[m.recipient];
  if(!contact||!contact.whatsapp||contact.revoked||!contact.children.includes(m.student)||!d.messaging.ready){
    m.status='Skipped · consent or access changed';return;
  }
  const used=d.deliveries.filter(r=>r.day.slice(0,7)===m.day.slice(0,7)&&['Submitted','Delivered'].includes(r.status)).length;
  if(used>=messageLimit(d)){m.status='Skipped · allowance reached';return;}
  m.attempts++;
  m.status=outcome==='failed'?'Failed':outcome==='delay'?'Submitted':'Delivered';
}
function messageAction(d,action,p,now){
  if(action==='messaging'){
    check(/^([01]\d|2[0-3]):[0-5]\d$/.test(p.time),'Choose a daily time.',422);
    const days=p.days??d.messaging.days,language=p.language??'en';
    check(['en','ur'].includes(language),'Choose English or Urdu.',422);
    check(Array.isArray(days)&&days.length&&days.every(v=>Number.isInteger(v)&&v>=0&&v<=6),'Choose at least one school day.',422);
    const holidays=p.holidays??[];
    check(Array.isArray(holidays)&&holidays.length<=100,'Choose up to 100 holiday dates.',422);
    Object.assign(d.messaging,{time:p.time,ready:p.ready===true,skipEmpty:p.skipEmpty===true,
      days:[...new Set(days)],holidays:[...new Set(holidays.map(validDate))],language});return;
  }
  if(action==='simulate'){
    check(d.messaging.ready,'Enable the sandbox sender first.',409);
    check(['success','failed','delay'].includes(p.outcome),'Choose a valid test outcome.',422);
    queueDaily(d,now,true);
    for(const m of d.deliveries.filter(r=>r.status==='Queued'))sandboxDispatch(d,m,p.outcome);
    return;
  }
  const item=d.deliveries.find(m=>m.key===p.key);
  check(item,'Unknown delivery',404);
  if(action==='retryDelivery'){check(item.status==='Failed','Only failed messages can be retried.',409);sandboxDispatch(d,item,'success');}
  if(action==='confirmDelivery'){check(item.status==='Submitted','No pending callback.',409);item.status='Delivered';}
}
