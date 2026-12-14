// The hosted gateway authenticates the visitor. Only the local Node adapter supplies a test identity.
const textBytes = new TextEncoder();
const binary64 = bytes => btoa(String.fromCharCode(...bytes));
const decode64 = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const randomBytes = length => crypto.getRandomValues(new Uint8Array(length));
const loginLifetime = 8 * 60 * 60 * 1000;
const setupLifetime = 10 * 60 * 1000;
const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes) {
  let bits = 0, buffer = 0, result = '';
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += base32Alphabet[(buffer >>> bits) & 31];
    }
  }
  if (bits) result += base32Alphabet[(buffer << (5 - bits)) & 31];
  return result;
}
async function authenticatorCode(bytes, step) {
  const counter = new Uint8Array(8);
  new DataView(counter.buffer).setBigUint64(0, BigInt(step));
  const key = await crypto.subtle.importKey('raw', bytes, {name:'HMAC',hash:'SHA-1'}, false, ['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC',key,counter));
  const offset = digest[19] & 15;
  const number = new DataView(digest.buffer).getUint32(offset) & 0x7fffffff;
  return String(number % 1000000).padStart(6,'0');
}
async function factorKey(env) {
  check(env.CU_MFA_KEY,'Authenticator storage is unavailable. Contact the site owner.',503);
  return crypto.subtle.importKey('raw',decode64(env.CU_MFA_KEY),'AES-GCM',false,['encrypt','decrypt']);
}
async function protectFactor(env, subject, bytes) {
  const iv = randomBytes(12);
  const body = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:textBytes.encode(subject)},await factorKey(env),bytes);
  return binary64(iv)+'.'+binary64(new Uint8Array(body));
}
async function openFactor(env, subject, value) {
  const [iv,ciphertext] = value.split('.');
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode64(iv),additionalData:textBytes.encode(subject)},await factorKey(env),decode64(ciphertext)));
}
function visitor(request, env) {
  const subject = request.headers.get('oai-authenticated-user-id');
  const email = request.headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  check(subject && email,'Sign in with your verified account to continue.',401);
  return {subject,email,local:env.localPreview===true};
}
function proofCookie(request,value,seconds) {
  const secure = new URL(request.url).protocol==='https:';
  return {'Set-Cookie':'cu_proof='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+seconds+(secure?'; Secure':'')};
}
async function currentAccess(request,env,subject){
  const token = request.headers.get('cookie')?.match(/(?:^|;\s*)cu_proof=([a-f\d-]{36})(?:;|$)/)?.[1];
  if(!token)return null;
  return env.DB.prepare('SELECT * FROM cu_access WHERE proof=? AND subject=? AND expires>?')
    .bind(await tokenHash(token),subject,Date.now()).first();
}
function auditIdentity(db,subject,kind) {
  return db.prepare('INSERT INTO cu_events VALUES(?,?,?,?)').bind(uid(),subject,kind,Date.now());
}
async function authenticate(request,env,who,access,route,p) {
  const {subject,email,local} = who;
  const db = env.DB, now = Date.now();
  const account = await db.prepare('SELECT * FROM cu_accounts WHERE subject=?').bind(subject).first();
  if(route==='identity') {
    return output({email,local,enrolled:!!account?.factor,verified:!!access?.verified,challenge:!!access&&!access.verified});
  }
  if(route==='logout'){
    if(access)await db.batch([db.prepare('DELETE FROM cu_access WHERE proof=?').bind(access.proof),auditIdentity(db,subject,'sign-out')]);
    return output({local},'application/json',200,proofCookie(request,'',0));
  }
  if(route==='start'){
    if(access?.verified)return output({verified:true});
    check(!account || account.retry_at<=now,'Too many attempts. Try again in five minutes.',429);
    const token = uid(), proof = await tokenHash(token);
    const secret = account?.factor ? null : randomBytes(20);
    const pending = secret ? await protectFactor(env,subject,secret) : null;
    const queries = [
      db.prepare('INSERT OR IGNORE INTO cu_accounts(subject,created) VALUES(?,?)').bind(subject,now),
      db.prepare('DELETE FROM cu_access WHERE subject=? AND (verified=0 OR expires<=?)').bind(subject,now),
      db.prepare('INSERT INTO cu_access(proof,subject,expires,setup) VALUES(?,?,?,?)').bind(proof,subject,now+setupLifetime,pending),
      auditIdentity(db,subject,secret?'enrollment-started':'challenge-started')
    ];
    await db.batch(queries);
    return output({email,enrolled:!secret,setup:secret?base32(secret):undefined},'application/json',200,proofCookie(request,token,600));
  }
  check(route==='verify','Unknown account operation',404);
  check(access && !access.verified && account,'Your challenge expired. Start sign-in again.',401);
  check(account.retry_at<=now,'Too many attempts. Try again in five minutes.',429);
  const code = String(p.code||'').trim().toUpperCase();
  const enrolling = !account.factor;
  check(!enrolling || access.setup,'Start your authenticator setup again.',409);
  const recovery = JSON.parse(account.recovery);
  const recoveryIndex = enrolling ? -1 : recovery.indexOf(await tokenHash(subject+'|'+code));
  const step = Math.floor(now / 30000);
  let matched = -1;
  if(/^\d{6}$/.test(code)){
    const seedBytes = await openFactor(env,subject,account.factor||access.setup);
    for(const period of [step,step-1,step+1]){
      if(await authenticatorCode(seedBytes,period)===code && period>account.last_step)matched=period;
    }
  }
  if(matched<0 && recoveryIndex<0){
    await db.batch([
      db.prepare('UPDATE cu_accounts SET attempts=(attempts+1)%5,retry_at=CASE WHEN attempts>=4 THEN ? ELSE retry_at END WHERE subject=? AND retry_at<=?').bind(now+300000,subject,now),
      auditIdentity(db,subject,'challenge-declined')
    ]);
    fail('That code is invalid or already used. Enter a fresh code.',422);
  }
  const backupCodes = [];
  if(enrolling){
    for(let i=0;i<6;i++){
      const value=base32(randomBytes(10));
      backupCodes.push(value);
      recovery.push(await tokenHash(subject+'|'+value));
    }
  }
  if(recoveryIndex>=0)recovery.splice(recoveryIndex,1);
  const newToken=uid(), proof=await tokenHash(newToken);
  // Atomically consume the step or recovery code before issuing a new proof.
  // Both state transitions share one transaction, including the single-use recovery list.
  const [consumed, granted] = await db.batch([
    db.prepare(`UPDATE cu_accounts
      SET last_grant=?,factor=?,last_step=?,recovery=?,attempts=0,retry_at=0
      WHERE subject=? AND last_step=? AND recovery=? AND retry_at<=?
      AND EXISTS (SELECT 1 FROM cu_access WHERE proof=? AND subject=? AND verified=0 AND expires>?)`)
      .bind(proof,account.factor||access.setup,Math.max(matched,account.last_step),JSON.stringify(recovery),
            subject,account.last_step,account.recovery,now,access.proof,subject,now),
    db.prepare(`UPDATE cu_access SET proof=?,setup=NULL,verified=1,expires=?
      WHERE proof=? AND subject=? AND verified=0
      AND EXISTS (SELECT 1 FROM cu_accounts WHERE subject=? AND last_grant=?)`)
      .bind(proof,now+loginLifetime,access.proof,subject,subject,proof),
    db.prepare(`INSERT INTO cu_events SELECT ?,?,?,? WHERE EXISTS
       (SELECT 1 FROM cu_access WHERE subject=? AND proof=? AND verified=1)`)
      .bind(uid(),subject,enrolling?'enrolled':recoveryIndex>=0?'recovery-used':'verified',now,subject,proof)
  ]);
  check(consumed.meta.changes===1 && granted.meta.changes===1,'Code already used. Start sign-in again.',409);
  return output({verified:true,backupCodes},'application/json',200,proofCookie(request,newToken,loginLifetime/1000));
}
