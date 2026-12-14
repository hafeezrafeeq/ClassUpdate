const planVersion = 1;
const schoolPlans = [
  {key:'starter',name:'Starter',monthly:350000,students:250,staff:15,campuses:1,messages:0,modules:['reports','attendance','work']},
  {key:'growth',name:'Growth',monthly:750000,students:750,staff:50,campuses:1,messages:1500,modules:['reports','attendance','work','fees','qr']},
  {key:'group',name:'Multi-Campus',monthly:1500000,students:2000,staff:150,campuses:5,messages:5000,modules:['reports','attendance','work','fees','qr']}
];
function quoteFor(p) {
  const plan = schoolPlans.find(x=>x.key===p.plan);
  check(plan && p.version===planVersion && ['monthly','annual'].includes(p.interval),'Review current prices first.',409);
  return {...plan,version:planVersion,interval:p.interval,currency:'PKR',total:plan.monthly*(p.interval==='annual'?10:1)};
}
function emptyInstitution(order, email) {
  const purchase=JSON.parse(order.purchase);
  const actor={role:'admin',name:email.split('@')[0],sections:[],children:[]};
  return {
    id:order.id,name:order.title,zone:'Asia/Karachi',currency:'PKR',campus:'Main campus',
    campuses:['Main campus'],sections:[],actors:{admin:actor},roster:[],modules:purchase.modules,
    catalog:[],priceVersion:purchase.version,attendance:[],marks:[],tasks:[],submissions:[],
    notices:[],activity:[],invoices:[],ledger:[],plans:[],qr:[],scans:[],imports:[],invites:[],
    audit:[{id:uid(),actor:'admin',action:'Workspace activated',date:dateKey(Date.now()),time:Date.now()}],
    purchase,brand:'#6453bf',widgets:['attendance','work','reports'],setup:false,subjects:[],
    messaging:{time:'16:00',days:[1,2,3,4,5],skipEmpty:true,ready:false},deliveries:[]
  };
}
async function completeProvisioning(db,order,who) {
  check(order.status==='verified' && order.payment_ref,'Payment verification is pending.',409);
  const now = Date.now(), id=order.id;
  const school=emptyInstitution(order,who.email);
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO demo_spaces(id,created_at) VALUES(?,?)').bind(id,now),
    db.prepare('INSERT OR IGNORE INTO schools(space,school,records) VALUES(?,?,?)').bind(id,id,JSON.stringify(school)),
    db.prepare("INSERT OR IGNORE INTO cu_members(subject,school,actor) VALUES(?,?,'admin')").bind(who.subject,id),
    db.prepare("UPDATE cu_orders SET status='active' WHERE id=? AND subject=? AND status='verified'").bind(id,who.subject),
    auditIdentity(db,who.subject,'workspace-activated')
  ]);
}
async function processOrder(db,who,p) {
  let order=await db.prepare('SELECT * FROM cu_orders WHERE id=? AND subject=?').bind(line(p.id,64),who.subject).first();
  check(order,'Order unavailable',404);
  if(order.status==='active')return {id:order.id,status:'active'};
  if(order.status!=='verified'){
    check(['failed','success','delay'].includes(p.outcome),'Choose a sandbox outcome.',422);
    // Only the synthetic provider creates the event and amount. Remote checkouts are disabled.
    const purchase=JSON.parse(order.purchase);
    const event={ref:'TEST-'+order.id,amount:purchase.total,currency:purchase.currency,
      status:p.outcome==='failed'?'failed':'verified'};
    check(event.amount===purchase.total && event.currency===purchase.currency);
    await db.prepare(`UPDATE cu_orders SET status=?,payment_ref=? WHERE id=? AND subject=?
      AND status IN ('pending','failed')`).bind(event.status,event.status==='verified'?event.ref:null,order.id,who.subject).run();
    order=await db.prepare('SELECT * FROM cu_orders WHERE id=? AND subject=?').bind(order.id,who.subject).first();
    if(order.status!=='verified'||p.outcome==='delay')return {id:order.id,status:order.status};
  }
  try{await completeProvisioning(db,order,who);}
  catch{return {id:order.id,status:'verified'};}
  return {id:order.id,status:'active'};
}
async function buyerDashboard(db,who){
  const {results:orders}=await db.prepare('SELECT id,title,purchase,status,created FROM cu_orders WHERE subject=? ORDER BY created DESC LIMIT 100').bind(who.subject).all();
  const {results:memberships}=await db.prepare(`SELECT m.school,m.actor,o.title, json_extract(s.records,'$.name') AS name
    FROM cu_members m JOIN cu_orders o ON o.id=m.school JOIN schools s ON s.school=m.school AND s.space=m.school
    WHERE m.subject=? AND o.status='active' ORDER BY o.created DESC`).bind(who.subject).all();
  const {results:events}=await db.prepare('SELECT kind,happened FROM cu_events WHERE subject=? ORDER BY happened DESC LIMIT 10').bind(who.subject).all();
  return {email:who.email,local:who.local,orders:orders.map(o=>({...o,purchase:JSON.parse(o.purchase)})),memberships,events};
}
async function privateMember(db,subject,school){
  const s=await db.prepare(`SELECT m.school AS space,m.school,m.actor FROM cu_members m
    JOIN cu_orders o ON o.id=m.school WHERE m.subject=? AND m.school=? AND o.status='active'`)
    .bind(subject,school||'').first();
  check(s,'Choose a workspace you can access.',403);
  return s;
}
async function accountRequest(request,env,route,p) {
  const who=visitor(request,env),db=env.DB;
  const access=await currentAccess(request,env,who.subject);
  if(['identity','start','verify','logout'].includes(route)){
    if(route!=='identity')check(request.method==='POST','Method unavailable',405);
    return authenticate(request,env,who,access,route,p);
  }
  if(route==='demo-request'){
    check(request.method==='POST');
    const institution=line(p.institution,100);
    await db.prepare('INSERT INTO cu_demo_requests VALUES(?,?,?,?)').bind(uid(),who.subject,institution,Date.now()).run();
    return output({saved:true});
  }
  check(access?.verified,'Complete two-step verification to continue.',401);
  if(route==='dashboard')return output(await buyerDashboard(db,who));
  check(request.method==='POST','Method unavailable',405);
  if(route==='order'){
    const purchase=quoteFor(p),title=line(p.title,100),key=line(p.key,80);
    await db.prepare(`INSERT OR IGNORE INTO cu_orders(id,subject,request_key,title,purchase,status,created)
      VALUES(?,?,?,?,?,'pending',?)`).bind(uid(),who.subject,key,title,JSON.stringify(purchase),Date.now()).run();
    const order=await db.prepare('SELECT * FROM cu_orders WHERE subject=? AND request_key=?').bind(who.subject,key).first();
    check(order.title===title && order.purchase===JSON.stringify(purchase),'This order has changed. Review your plan again.',409);
    return output({id:order.id,status:order.status,purchase});
  }
  if(route==='pay')return output(await processOrder(db,who,p));
  if(route==='open'){
    const member=await privateMember(db,who.subject,line(p.school,64));
    await db.prepare('UPDATE cu_access SET active_school=? WHERE proof=? AND subject=?').bind(member.school,access.proof,who.subject).run();
    return output({ok:true});
  }
  if(route==='accept'){
    const invite=await db.prepare(`SELECT * FROM cu_invitations WHERE token_hash=? AND email_hash=? AND revoked=0 AND expires>? AND accepted_by IS NULL`)
      .bind(await tokenHash(line(p.token,100)),await tokenHash(who.email),Date.now()).first();
    check(invite,'Invitation expired, used or issued to a different account.',403);
    const existing=await db.prepare('SELECT actor FROM cu_members WHERE school=? AND subject=?').bind(invite.school,who.subject).first();
    check(!existing,'You already belong to this workspace.',409);
    const result=await db.batch([
      db.prepare(`INSERT INTO cu_members(subject,school,actor) SELECT ?,school,actor FROM cu_invitations
        WHERE id=? AND accepted_by IS NULL AND revoked=0 AND expires>?`).bind(who.subject,invite.id,Date.now()),
      db.prepare('UPDATE cu_invitations SET accepted_by=? WHERE id=? AND accepted_by IS NULL AND revoked=0').bind(who.subject,invite.id),
      auditIdentity(db,who.subject,'invitation-accepted')
    ]);
    check(result[0].meta.changes===1,'Invitation unavailable.',409);
    return output({accepted:true});
  }
  fail('Unknown account action',404);
}
