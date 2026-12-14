const privateSpace=location.pathname==='/workspace';
const workspaceId=new URLSearchParams(location.search).get('school');
const workspaceAPI=privateSpace?'/school-api/':'/api/';
function schoolURL(endpoint){
  if(!privateSpace)return endpoint;
  const url=new URL(endpoint,location.origin);
  url.pathname=url.pathname.replace('/api/','/school-api/');
  url.searchParams.set('workspace',workspaceId);
  return url.pathname+url.search;
}
function profileForm(){
  const school=data.school;
  const widgetChoices=['attendance','work','reports'].map(k=>'<label class="checks"><input type="checkbox" value="'+k+'" name="widgets" '+(school.widgets.includes(k)?'checked':'')+'>'+h(pages[k][0])+'</label>').join('');
  return form('profile',field('School name',input('name','text',school.name))+field('Brand colour',input('brand','color',school.brand))+
    (school.sections.length?'':field('First class and section',input('section','text','7A')))+field('Subjects, separated by commas',input('subjects','text',school.subjects.join(', ')||'Mathematics, Science, English'))+
    field('Timezone',input('zone','text',school.zone))+field('Currency',select('currency',['PKR','USD','GBP','EUR','AED'],school.currency))+
    '<div class="line">'+widgetChoices+'</div>','Save school profile');
}
function privateSetup(){
  const admin=data.admin;
  if(!data.school.setup)return panel('Set up your school','<p class="info">Your sandbox plan is active. Save your profile to start adding students, classes and staff.</p>'+profileForm());
  const team=admin.team.map(v=>'<div class="item-row"><div><strong>'+h(v.name)+'</strong><small>'+h(v.role)+' · '+h(v.section||data.school.campus)+'</small></div><div class="end">'+(v.active?b('Revoke access','removeMember',v.id):chip('Revoked'))+'</div></div>').join('');
  return panel('School profile',profileForm())+panel('Classes and campuses','<p>'+h(data.school.campuses.join(' · '))+'</p><p>'+h(data.school.sections.join(' · '))+'</p><div class="line">'+b('Add section','newSection','','btn','plus')+(data.school.campuses.length<admin.purchase.campuses?b('Add campus','newCampus','','btn','plus'):'')+'</div>')+
    panel('Roster','<div class="line">'+link('Export CSV','/api/export?kind=roster')+link('Historical records','/api/export?kind=history')+'</div>'+table(['Name','Section','Roster code'],data.roster.map(s=>[h(s.name),h(s.section),h(s.code)])),data.school.sections.length?b('Import CSV','import','','btn primary','plus'):'')+
    panel('Staff and family access',team||empty('Invite a teacher, student or approved guardian.'),b('Invite member','newMember','','btn','plus'))+auditPanel();
}
function memberForm(){
  modal('Invite a school member',form('addMember',field('Full name',input('name'))+field('ChatGPT account email',input('email','email'))+
    field('Role',select('role',[['teacher','Teacher'],['finance','Finance'],['campus','Campus admin'],['parent','Guardian'],['student','Student']]))+
    '<div id="member-fields" class="form-grid"></div>','Create one-time invitation'));
  updateMemberFields('teacher');
}
function updateMemberFields(k){
  const el=document.querySelector('#member-fields');
  if(!el)return;
  el.innerHTML=k==='teacher'?field('Section',select('section',data.school.sections))+field('Assigned subject',select('subject',data.school.subjects)):
    k==='campus'?field('Campus',select('campus',data.school.campuses)):
    ['parent','student'].includes(k)?field('Linked student',select('student',studentOpts()))+'<label class="checks"><input type="checkbox" name="approved" required> I confirm this student relationship.</label>':'';
}
function privateBill(){
  const p=data.admin.purchase;
  return panel('Sandbox subscription','<h3>'+h(p.name)+'</h3><p>'+h(p.currency)+' '+(p.total/100).toLocaleString()+' · '+h(p.interval)+'</p><p>'+data.roster.length+' / '+p.students+' students · '+data.school.campuses.length+' / '+p.campuses+' campuses</p><p>One sandbox purchase. Automatic renewal is off.</p><a class="btn" href="/account">View account orders</a>');
}
// Only reports projected for the signed-in guardian can be opened.
function openDailyReport(id){
  const report=data.digest?.updates?.find(item=>item.reportId===id);
  const pupil=report&&data.roster.find(s=>s.id===report.student);
  if(!pupil){modal('Report unavailable','<p>This report is unavailable for the current account. Check the school and guardian link.</p>');return;}
  child=pupil.id;
  render();
  const day=report.day;
  const status=data.attendance.find(r=>r.student===pupil.id&&r.date===day&&r.confirmed);
  const items=relatedFeed().filter(v=>v.date===day&&v.kind!=='attendance');
  const marks=data.marks.filter(m=>m.student===pupil.id&&m.date===day&&m.published);
  const notices=data.notices.filter(n=>n.date===day&&(n.section==='all'||n.section===pupil.section));
  const content=(status?'<p>'+h(t('Attendance'))+' · '+h(t(status.status))+'</p>':'')+
    (items.length?feedRows(items):'')+
    (marks.length?table(['Assessment','Score'],marks.map(m=>[h(m.title),m.status==='Scored'?h(m.score+' / '+m.max):h(m.status)])):'')+
    notices.map(n=>'<div><strong>'+h(n.title)+'</strong><p>'+h(n.body)+'</p></div>').join('');
  modal('Daily report','<div class="stack"><h3>'+h(pupil.name)+'</h3><p>'+h(data.school.name)+' · '+h(fmtDate(day))+'</p>'+(content||empty('No new updates for this day.'))+'</div>');
}
function messagingBody(){
  if(role()==='parent'){
    const inbox=data.digest.updates.map(m=>'<div class="list-card"><div class="between"><strong>'+h(studentName(m.student))+'</strong><small>'+h(fmtDate(m.day))+'</small></div><p dir="auto">'+h(m.body)+'</p><a class="btn" href="'+h(m.link)+'" data-act="openReport" data-id="'+h(m.reportId)+'">'+h(t('Open daily report'))+'</a></div>').join('');
    return panel('Daily WhatsApp updates',form('consent','<p class="info">Sandbox only. No phone number is needed.</p><label class="checks"><input type="checkbox" name="enabled" '+(data.digest.whatsapp?'checked':'')+'> I agree to receive daily updates for my linked children.</label>','Save preference'))+
      panel('Sandbox inbox',inbox||empty('Delivered updates for your children will appear here.'));
  }
  const cfg=data.admin.messaging;
  const entries=data.admin.deliveries;
  const dayNames=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const days=[1,2,3,4,5,6,0].map(i=>'<label class="checks"><input type="checkbox" name="days" value="'+i+'" '+(cfg.days.includes(i)?'checked':'')+'>'+dayNames[i]+'</label>').join('');
  const schedule=field('Send time',input('time','time',cfg.time))+
    '<div><strong>School days</strong><div class="line">'+days+'</div></div>'+
    field('Holidays · dates separated by commas','<input name="holidays" maxlength="1250" placeholder="2026-12-25, 2027-01-01" value="'+h((cfg.holidays||[]).join(', '))+'">')+
    field('Notification language',select('language',[['en','English'],['ur','اردو']],cfg.language||'en'))+
    '<label class="checks"><input type="checkbox" name="ready" '+(cfg.ready?'checked':'')+'> Enable simulated delivery</label>'+
    '<label class="checks"><input type="checkbox" name="skipEmpty" '+(cfg.skipEmpty?'checked':'')+'> Skip days without updates</label>';
  const deliveries=entries.map(m=>{
    const label=m.status==='Failed'?'Failed · simulated provider error':m.status;
    const action=m.status==='Failed'?b('Retry','retryDelivery',m.key):m.status==='Submitted'?b('Simulate delivery','confirmDelivery',m.key):'';
    return '<div class="item-row" data-delivery="'+h(m.status)+'"><div><strong>'+h(studentName(m.student))+'</strong><small>'+h(m.day)+' · '+h(label)+' · '+m.attempts+(m.attempts===1?' attempt':' attempts')+'</small></div><div class="end">'+action+'</div></div>';
  }).join('');
  const used=entries.filter(m=>m.day.slice(0,7)===data.day.slice(0,7)&&['Submitted','Delivered'].includes(m.status)).length;
  const filter=entries.length?'<label class="field">Status<select name="deliveryStatus">'+opts([['','All statuses'],...new Set(entries.map(x=>x.status))],'')+'</select></label>':'';
  const steps=privateSpace?'The local server runs the schedule every minute. In the hosted preview, use Run sandbox.':'Switch to Parent and enable daily updates. Return to Admin, enable the sender, then run a simulation. Check the Parent inbox for delivered reports.';
  return '<p class="info">'+steps+'</p>'+
    panel('WhatsApp sandbox',form('messaging','<p>'+h(data.school.name)+' · '+h(data.school.zone)+' · No live sender connected</p>'+schedule,'Save schedule'),chip(cfg.ready?'Ready · sandbox':'Off',cfg.ready?'good':''))+
    panel('Test a daily run',form('simulate','<p>Run today’s update now, regardless of schedule. Only linked guardians who opted in are included.</p>'+field('Simulated outcome',select('outcome',[['success','Delivered'],['failed','Failed'],['delay','Submitted, awaiting callback']])),'Run sandbox'))+
    panel('Delivery log','<p>'+used+' / '+data.admin.messageLimit+' messages this month · PKR 0 charged</p>'+filter+(deliveries||empty('No eligible recipients processed yet.')));
}
