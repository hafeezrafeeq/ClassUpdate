// Static demo only. This code runs inside the generated demo model closure.
// There is no server session and no access to production accounts or records.
const sampleKey='cu:sample:v1';
let memory;
function loadDemo() {
  let snapshot;
  try { snapshot=sessionStorage.getItem(sampleKey); } catch {}
  if(snapshot) return JSON.parse(snapshot);
  if(memory) return structuredClone(memory);
  return {school:'sunrise',actor:'parent',schools:{sunrise:seed('sunrise'),cedar:seed('cedar')},uploads:{}};
}
function saveDemo(s) {
  try { sessionStorage.setItem(sampleKey,JSON.stringify(s)); }
  catch (error) {
    if(error.name==='QuotaExceededError') fail('This demo tab is full. Open a new tab for a fresh demo.');
    memory=structuredClone(s);
  }
}
async function handleDemo(path,p={}) {
  const state=loadDemo(), {actor,school}=state, d=state.schools[school];
  if(path==='state') {
    const view=demoView(d,actor);
    saveDemo(state);
    return view;
  }
  let result={};
  if(path==='context'){
    check(['sunrise','cedar'].includes(p.school)&&roles.includes(p.role));
    state.actor=p.role;
    state.school=p.school;
  } else if(path==='upload'){
    const view=demoView(d,actor);
    check(view.who.role==='student'&&view.tasks.some(w=>w.id===p.task));
    const data=atob(p.body);
    check(data.length>0&&data.length<=262144,'File limit is 256 KB');
    const signatures={'application/pdf':'%PDF-','image/png':'\x89PNG\r\n\x1a\n','image/jpeg':'\xff\xd8\xff'};
    check(Object.hasOwn(signatures,p.mime)&&data.startsWith(signatures[p.mime]),'Choose a PDF, PNG or JPEG.');
    // Never persist an uploaded file. Only the bundled practice PDF is downloadable.
    const sample=p.mime==='application/pdf'&&p.body===btoa(String.fromCharCode(...new Uint8Array(await (await fetch('/practice.pdf')).arrayBuffer())));
    result={id:uid(),scan:sample?'Approved':'Quarantined'};
    state.uploads[result.id]={...result,task:p.task,school,actor};
  } else if(path==='action'){
    const input=p.data||{};
    if(p.action==='submit'&&input.attachment){
      const file=state.uploads[input.attachment];
      check(file&&file.school===school&&file.actor===actor&&file.task===input.task,'File unavailable');
      input.attachment={id:file.id,scan:file.scan};
    }
    result=demoAction(d,actor,p.action,input);
    if(result.newActor)state.actor=result.newActor;
  } else fail('This operation needs the private workspace.');
  saveDemo(state);
  return result;
}
function downloadSample(file,href) {
  const a=document.createElement('a');
  a.download=file;
  a.href=href;
  a.click();
}
document.addEventListener('click',event=>{
  const a=event.target.closest('a[href^="/api/"]');
  if(!a)return;
  event.preventDefault();
  const state=loadDemo(), d=state.schools[state.school];
  const url=new URL(a.href);
  if(url.pathname==='/api/file'){
    const file=state.uploads[url.searchParams.get('id')];
    if(file?.scan==='Approved'&&file.school===state.school)downloadSample('practice.pdf','/practice.pdf');
    return;
  }
  if(url.pathname!=='/api/export'||d.actors[state.actor].role!=='admin')return;
  const kind=url.searchParams.get('kind');
  demoAction(d,state.actor,'export',{kind});
  saveDemo(state);
  const code=id=>d.roster.find(s=>s.id===id)?.code;
  const rows=kind==='roster'?[['roster_code','name','section'],...d.roster.map(s=>[s.code,s.name,s.section])]:
    [['record','student_code','date','value'],...d.attendance.filter(x=>x.confirmed).map(x=>['attendance',code(x.student),x.date,x.status]),
     ...d.marks.filter(x=>x.published).map(x=>[x.title,code(x.student),x.date,x.score??x.status])];
  const cell=v=>'"'+String(v??'').replace(/^([\s]*[+=@-])/,"'$1").replaceAll('"','""')+'"';
  const csv='\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n');
  const href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  downloadSample('school-'+kind+'.csv',href);
  setTimeout(()=>URL.revokeObjectURL(href),30000);
});
