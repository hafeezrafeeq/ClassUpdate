'use strict';
const main=document.getElementById('main');
const dialog=document.querySelector('dialog');
const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const modulesByKey={attendance:'Attendance',reports:'Reports and parent updates',work:'Assignments',fees:'Student fee collection',qr:'QR attendance'};
const samplePrice=amount=>'PKR '+(amount/100).toLocaleString('en-PK');
const params=new URLSearchParams(location.search);
let catalog,period='monthly',pending=false,identity;
const reportRequest=['school','report'].every(k=>/^[a-f0-9-]{36}$/.test(params.get(k)||''));
const reportPath=reportRequest?'/account?'+new URLSearchParams({school:params.get('school'),report:params.get('report')}):'/account';
const nextPath=params.get('next')==='checkout'&&params.has('plan')?'/checkout?'+new URLSearchParams({plan:params.get('plan'),interval:params.get('interval')||'monthly'}):reportPath;
const errorBox='<div role="alert"></div>';
async function request(route,data){
  const options=data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{};
  const response=await fetch('/account-api/'+route,{...options,cache:'no-store'});
  if(!response.headers.get('content-type')?.includes('application/json'))throw new Error('Please sign in again.');
  const body=await response.json();
  if(!response.ok)throw new Error(body.error||'Unable to finish. Try again.');
  return body;
}
function card(title,content,label='ClassUpdate account'){
  window.scrollTo(0,0);
  main.innerHTML='<div class="account-bg"><section class="account-card"><span class="kicker">'+escapeText(label)+'</span><h1>'+escapeText(title)+'</h1>'+content+errorBox+'</section></div>';
}
const actionButton=(action,label,id='',style='primary')=>'<button type="button" class="button '+style+'" data-action="'+action+'" data-id="'+escapeText(id)+'">'+escapeText(label)+'</button>';
function showcase(view){
  const examples={
    admin:['Your school at a glance','Set up campuses, assign teachers and see which classes still need attention. Keep your subscription and student fees in separate ledgers.','Sunrise Academy', [['Grade 7 · Section A','Register saved'],['Science · Ms Malik','2 submissions'],['Monthly tuition','PKR 8,500 due']]],
    teacher:['Enter it once. Share it when ready.','Take attendance, assign homework and enter marks for your class. Students and guardians see results when you publish them.','Class register · 7A',[['Zoya Ahmed','Present'],['Ali Raza','Late'],['Noor Khan','Present']]],
    parent:['See what needs attention today.','Switch between linked children. Review published scores, upcoming homework and school notices from a phone.','Zoya’s day',[['Attendance','Present'],['Fractions practice','Due tomorrow'],['Mathematics quiz','18 / 20']]]
  };
  document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.view===view));
  const [title,desc,name,rows]=examples[view];
  document.querySelector('#showcase').innerHTML='<div class="show-grid"><div><h3>'+title+'</h3><p>'+desc+'</p><a href="/demo?role='+view+'">Explore '+(view==='admin'?'school admin':view)+' demo</a></div><div class="preview"><h3>'+name+'</h3>'+rows.map(([a,b])=>'<div class="row"><span>'+a+'</span><span class="pill">'+b+'</span></div>').join('')+'</div></div>';
}
function renderPlans(){
  document.querySelectorAll('[data-period]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.period===period));
  document.querySelector('#plans').innerHTML=catalog.plans.map(plan=>{
    const urdu=document.documentElement.lang==='ur';
    const students=plan.students.toLocaleString('en-PK'),messages=plan.messages.toLocaleString('en-PK');
    const features=[
      urdu?students+' طلبہ · '+plan.staff+' عملے کے ارکان':students+' students · '+plan.staff+' staff',
      urdu?plan.campuses+' کیمپس':plan.campuses+' campus'+(plan.campuses>1?'es':''),
      ...plan.modules.map(k=>modulesByKey[k]),
      plan.messages ? messages+(urdu?' ماہانہ واٹس ایپ پیغامات':' WhatsApp messages/month') : 'In-app updates only'
    ];
    const href='/checkout?plan='+plan.key+'&interval='+period;
    return '<article class="plan '+plan.key+'"><h3>'+plan.name+'</h3><div class="price">'+samplePrice(plan.monthly*(period==='annual'?10:1))+'</div><span class="muted">'+(period==='annual'?'per year · two months included':'per month')+'</span><ul>'+features.map(f=>'<li>'+f+'</li>').join('')+'</ul><a class="button '+(plan.key==='growth'?'primary':'secondary')+'" href="'+href+'">Buy '+plan.name+'</a></article>';
  }).join('');
}
// Load the animation code only on the storefront. Navigation and checkout
// keep working even if the optional bundle arrives late or fails to load.
function startLandingMotion(){
  if(!window.matchMedia||!window.IntersectionObserver||!Element.prototype.animate)return;
  const intro=document.getElementById('home');
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  let generation=0,dispose;
  async function sync(){
    const revision=++generation;
    dispose?.();
    dispose=undefined;
    delete intro.dataset.entering;
    if(preference.matches)return;
    if(revision===1&&!location.hash&&window.scrollY<2)intro.dataset.entering='';
    const fallback=setTimeout(()=>{
      if(revision!==generation||!intro.hasAttribute('data-entering'))return;
      delete intro.dataset.entering;
      intro.dataset.late='';
    },320);
    try{
      const [runtime,module]=await Promise.all([import('/motion-runtime.js'),import('/home-motion.js')]);
      if(revision!==generation||preference.matches)return;
      dispose=module.mountMotion(runtime,intro.hasAttribute('data-entering')&&window.scrollY<2);
    }catch{
      // All content is visible and usable with native scrolling alone.
    }finally{
      clearTimeout(fallback);
      if(revision===generation)delete intro.dataset.entering;
    }
  }
  preference.addEventListener?.('change',sync);
  sync();
}
async function landing(){
  main.replaceChildren(document.getElementById('landing').content.cloneNode(true));
  showcase('admin');
  startLandingMotion();
  catalog=await (await fetch('/catalog')).json();
  renderPlans();
  if(location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();
}
function drawQR(secret){
  const canvas=document.getElementById('auth-qr');
  const qr=new window.ClassQR(-1,1);
  qr.addData('otpauth://totp/ClassUpdate:'+encodeURIComponent(identity.email)+'?secret='+secret+'&issuer=ClassUpdate&algorithm=SHA1&digits=6&period=30');
  qr.make();
  const n=qr.getModuleCount(),size=(n+8)*6;
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,size,size);
  ctx.fillStyle='#14152a';
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(qr.isDark(y,x))ctx.fillRect((x+4)*6,(y+4)*6,6,6);
}
function showSignIn(){
  const local=identity.local;
  const title=identity.verified?'Welcome back':identity.enrolled?'Verify your sign-in':'Set up two-step verification';
  const blurb=identity.verified?'You can now open your workspaces and orders.':identity.enrolled?'Enter a code from your authenticator to access your account.':'Use an authenticator app to protect your school account. You’ll need your phone when you sign in.';
  card(title,'<p>'+blurb+'</p><div class="record"><strong>'+escapeText(identity.email)+'</strong><p class="fine">'+(local?'Local preview · fictional login. Use a test authenticator.':'Signed in through ChatGPT')+'</p></div>'+(identity.verified?'<a class="button primary" href="'+escapeText(nextPath)+'">Continue</a>':actionButton('start',identity.enrolled?'Enter verification code':'Set up authenticator'))+'<a class="text-link" href="/demo">Explore the fictional demo</a>',local?'Preview account':'Verified sign-in');
}
async function challenge(){
  const result=await request('start',{});
  if(result.verified){location.assign(nextPath);return;}
  const setup=result.setup;
  const instructions=setup?'<p>Scan this QR with your authenticator app and enter the six-digit code it generates.</p><canvas id="auth-qr" aria-label="Authenticator setup QR"></canvas><details><summary>Enter a setup key instead</summary><code>'+escapeText(setup)+'</code></details>':'<p>Enter a fresh six-digit code for '+escapeText(identity.email)+' or one of your single-use recovery codes.</p>';
  card(setup?'Connect your authenticator':'Two-step verification',instructions+'<form data-form="verify"><label>'+(setup?'Six-digit code':'Authenticator or recovery code')+'<input name="code" autocomplete="one-time-code" spellcheck="false" '+(setup?'inputmode="numeric" pattern="[0-9]{6}" maxlength="6"':'maxlength="16"')+' required></label><button class="button primary">Verify and continue</button></form><p class="fine">This request expires in ten minutes. <a href="'+escapeText(location.pathname+location.search)+'">Start again</a></p>',identity.local?'Local preview · test account':'Account security');
  if(setup)drawQR(setup);
}
async function verifyCode(code){
  const result=await request('verify',{code});
  if(!result.backupCodes.length){location.assign(nextPath);return;}
  card('Save your recovery codes','<p>Keep these codes somewhere private. Each code works once after you sign in with ChatGPT. This is the only time they’re displayed.</p><div class="backups">'+result.backupCodes.map(c=>'<code>'+escapeText(c)+'</code>').join('')+'</div><a class="button primary" href="'+escapeText(nextPath)+'">I’ve saved my codes</a>','Two-step verification enabled');
}
const dateLabel=ms=>new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Karachi'}).format(ms);
function summary(rows){
  return '<div class="totals">'+rows.map(([k,v])=>'<div class="row"><span class="muted">'+escapeText(k)+'</span><strong>'+escapeText(v)+'</strong></div>').join('')+'</div>';
}
function checkout(){
  const plan=catalog.plans.find(x=>x.key===params.get('plan'));
  if(!plan){location.replace('/#pricing');return;}
  const annual=params.get('interval')==='annual';
  const bill=summary([['Billing',annual?'Annual':'Monthly'],['Student limit',plan.students],['Staff limit',plan.staff],['Campuses',plan.campuses],['Messages per month',plan.messages],['Starts',dateLabel(Date.now())],['Sample total',samplePrice(plan.monthly*(annual?10:1))]]);
  card(plan.name+' plan','<p>'+plan.modules.map(k=>modulesByKey[k]).join(' · ')+'</p>'+bill+'<p class="fine">Sandbox checkout. No live charge, automatic renewal, overage fees or proration. A new school opens after verification.</p><form data-form="order"><label>School or college name<input name="title" maxlength="100" required placeholder="Example Academy"></label><input type="hidden" name="key" value="'+crypto.randomUUID()+'"><button class="button primary">Review sandbox order</button><a class="text-link center" href="/#pricing">Change plan</a></form>','Order review · '+identity.email);
}
function orderView(order){
  const purchase=order.purchase;
  if(order.status==='active'){
    const details=summary([['School',order.title],['Account',identity.email],['Order date',dateLabel(order.created)],['Plan',purchase.name],['Catalog version',purchase.version],['Billing period',purchase.interval],['WhatsApp allowance per month',purchase.messages],['Sample total',samplePrice(purchase.total)],['Charged','PKR 0']]);
    card('SUB-'+order.id.slice(0,8).toUpperCase(),details+'<p>'+purchase.modules.map(k=>modulesByKey[k]).join(' · ')+'</p><p>Sandbox invoice for one simulated order. No money was collected. Automatic renewal is off.</p><div class="actions print-hide">'+actionButton('print','Print invoice')+'<a class="text-link" href="/account">Back to my orders</a></div>','ClassUpdate · sandbox invoice');
    window.scrollTo(0,0);
    return;
  }
  const verified=order.status==='verified';
  const title=verified?'Payment received':order.status==='failed'?'Payment failed':'Confirm your order';
  card(title,'<p>'+escapeText(order.title)+'</p>'+summary([['Plan',purchase.name],['Billing',purchase.interval],['Order','SUB-'+order.id.slice(0,8).toUpperCase()],['Sample total',samplePrice(purchase.total)]])+(verified?'<p>Workspace setup paused. Resume without another payment.</p>'+actionButton('resume','Resume school setup',order.id):'<form data-form="pay"><input type="hidden" name="id" value="'+order.id+'"><label>Sandbox outcome<select name="outcome"><option value="success">Successful payment</option><option value="failed">Failed payment</option><option value="delay">Verified payment with delayed setup</option></select></label><p class="fine">This simulation uses no money or card details.</p><button class="button primary">'+(order.status==='failed'?'Retry sandbox payment':'Confirm sandbox payment')+'</button></form>')+'<p><a class="text-link" href="/account">My orders</a></p>','Checkout · sandbox');
}
async function finishOrder(p){
  const result=await request('pay',p);
  if(result.status==='active'){await openSchool(result.id);return;}
  const account=await request('dashboard');
  orderView(account.orders.find(o=>o.id===result.id));
}
async function openSchool(school,fragment=''){
  await request('open',{school});
  location.assign('/workspace?school='+encodeURIComponent(school)+fragment);
}
async function dashboard(){
  const {orders,memberships,events,email,local}=await request('dashboard');
  const schools=memberships.map(m=>'<div class="row record"><div><h3>'+escapeText(m.name)+'</h3><small class="muted">'+(m.actor==='admin'?'School owner':'School member')+'</small></div>'+actionButton('open','Open workspace',m.school)+'</div>').join('');
  const ordersList=orders.map(o=>'<div class="row record"><div><strong>'+escapeText(o.title)+' · '+escapeText(o.purchase.name)+'</strong><p class="fine">SUB-'+o.id.slice(0,8).toUpperCase()+' · '+dateLabel(o.created)+' · '+samplePrice(o.purchase.total)+' · '+o.purchase.interval+'</p></div>'+(o.status==='active'?'<div class="actions"><span class="pill">Active · sandbox</span>'+actionButton('order','View invoice',o.id,'secondary')+'</div>':actionButton('order','Review '+o.status+' order',o.id,'secondary'))+'</div>').join('');
  main.innerHTML='<div class="account-bg"><div class="dash"><div class="row"><h1>My workspaces</h1>'+actionButton('logout','Sign out','','secondary')+'</div><p>'+escapeText(email)+' · '+(local?'Local preview · ':'')+'Two-step verification active</p><div class="box"><div class="row"><h2>Schools and colleges</h2><a class="button primary" href="/#pricing">Add a school</a></div>'+(schools||'<p>Choose a plan to create your first school, or accept an invitation below.</p>')+'</div><div class="box"><h2>Subscription orders</h2>'+(ordersList||'<p>You have no orders yet.</p>')+'</div><section class="box"><h2>Join a school</h2><form data-form="accept"><label>One-time invitation code<input name="token" required maxlength="100"></label><button class="button secondary">Accept invitation</button></form></section><details><summary>Recent account activity</summary>'+events.map(e=>'<p>'+escapeText(e.kind)+' · '+dateLabel(e.happened)+'</p>').join('')+'</details>'+errorBox+'</div></div>';
}
async function pageLoad(){
  if(location.pathname==='/'){await landing();return;}
  identity=await request('identity');
  if(!identity.verified&&location.pathname==='/checkout'){
    const resume=new URLSearchParams(params);resume.set('next','checkout');
    location.replace('/signin?'+resume);return;
  }
  if(location.pathname==='/signin'||!identity.verified){showSignIn();return;}
  if(location.pathname==='/checkout'){catalog=await (await fetch('/catalog')).json();checkout();return;}
  if(reportRequest){await openSchool(params.get('school'),'#report='+params.get('report'));return;}
  await dashboard();
}
function showError(error){
  let target=(dialog.open?dialog:main).querySelector('[role=alert]');
  if(!target){card('Couldn’t open your account','<p><a class="text-link" href="/account">Return to my workspaces</a> · <a href="/signin">Try signing in again</a></p>');target=main.querySelector('[role=alert]');}
  target.textContent=error.message;
  target.scrollIntoView({block:'nearest'});
}
async function busy(button,work){
  if(pending)return;
  pending=true;button.disabled=true;
  try{await work();}catch(error){showError(error);}finally{pending=false;button.disabled=false;}
}
document.addEventListener('click',event=>{
  const button=event.target.closest('button');
  if(event.target.closest('nav a')||button?.id==='menu'){
    const nav=document.querySelector('nav');
    const open=button?.id==='menu'&&!nav.classList.contains('open');
    nav.classList.toggle('open',open);
    document.querySelector('#menu').setAttribute('aria-expanded',String(open));return;
  }
  if(!button)return;
  const {view,action,id}=button.dataset;
  if(view||button.dataset.period){
    const previous=button.closest('.tablist').querySelector('[aria-pressed=true]');
    if(previous===button)return;
    if(view)showcase(view);
    else{period=button.dataset.period;renderPlans();}
    document.dispatchEvent(new CustomEvent('cu:selection',{detail:{button,previous}}));
    return;
  }
  if(!action)return;
  busy(button,async()=>{
    if(action==='print')window.print();
    if(action==='start')await challenge();
    if(action==='logout'){const result=await request('logout',{});location.assign(result.local?'/':'/signout-with-chatgpt?return_to=/');}
    if(action==='open')await openSchool(id);
    if(action==='order'){const account=await request('dashboard');orderView(account.orders.find(o=>o.id===id));}
    if(action==='resume')await finishOrder({id});
    if(action==='close')dialog.close();
    if(action==='request'){
      dialog.innerHTML='<div class="row"><h2 id="modal-title">Request a demo</h2><button data-action="close" aria-label="Close">✕</button></div><p>Save your interest in a walkthrough for this school. Requests stay in the sandbox.</p><form data-form="request"><label>School name<input name="institution" required maxlength="100"></label><button class="button primary">Save demo request</button></form>'+errorBox;
      dialog.showModal();
    }
  });
});
document.addEventListener('submit',event=>{
  event.preventDefault();
  const form=event.target,action=form.dataset.form;
  const p=Object.fromEntries(new FormData(form));
  busy(form.querySelector('button'),async()=>{
    if(action==='verify')await verifyCode(p.code);
    if(action==='order'){
      const order=await request('order',{...p,version:catalog.version,interval:params.get('interval')||'monthly',plan:params.get('plan')});
      if(order.status==='active')await openSchool(order.id);else orderView({...order,title:p.title});
    }
    if(action==='pay')await finishOrder(p);
    if(action==='accept'){await request('accept',p);await dashboard();scrollTo(0,0);}
    if(action==='request'){await request('demo-request',p);dialog.innerHTML='<h2 id="modal-title">Request saved</h2><p>Your demo request is recorded in the sandbox.</p>'+actionButton('close','Close');}
  });
});
pageLoad().catch(showError);
