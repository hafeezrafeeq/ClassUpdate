// One bounded scheduler pass. Each school uses its own timezone and reporting window.
async function runSchoolSchedule(db,now=Date.now()){
  let cursor='';
  for(;;){
    const page=await db.prepare("SELECT id FROM cu_orders WHERE status='active' AND id>? ORDER BY id LIMIT 20").bind(cursor).all();
    if(!page.results.length)break;
    for(const {id} of page.results){
      cursor=id;
      const row=await schoolRow(db,{space:id,school:id});
      const school=JSON.parse(row.records);
      if(!school.messaging.ready)continue;
      const count=school.deliveries.length;
      queueDaily(school,now);
      const queued=school.deliveries.filter(m=>m.status==='Queued').slice(0,100);
      for(const message of queued)sandboxDispatch(school,message,'delay');
      if(count===school.deliveries.length&&!queued.length)continue;
      await db.prepare('UPDATE schools SET records=?,version=version+1 WHERE space=? AND school=? AND version=?')
        .bind(JSON.stringify(school),id,id,row.version).run();
    }
  }
}
