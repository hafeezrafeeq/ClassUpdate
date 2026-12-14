"""ClassUpdate local demonstration server (not a production HTTP server)."""
import os, sqlite3, secrets, hashlib, hmac, html, time, csv, io
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from contextlib import contextmanager
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
import domain as d

DB=os.environ.get('CLASSUPDATE_DB','classupdate.db')
SESS={}
ROOT=Path(__file__).parent

@contextmanager
def db():
    c=sqlite3.connect(DB, timeout=10); c.row_factory=sqlite3.Row; c.execute('PRAGMA foreign_keys=ON')
    try:
        with c: yield c
    finally: c.close()

def password(p,s): return hashlib.scrypt(p.encode(),salt=bytes.fromhex(s),n=16384,r=8,p=1).hex()

def init():
    with db() as c:
        c.executescript((ROOT/'schema-v1.sql').read_text())
        if c.execute('select count(*) from schools').fetchone()[0]==0:
            for sid,name,modules in [(1,'Sunrise Academy','attendance,marks,assignments'),(2,'Cedar School','attendance')]:
                c.execute('insert into schools(id,name,modules) values(?,?,?)',(sid,name,modules)); c.execute('insert into students(school,id,name) values(?,?,?)',(sid,1,'Demo Student'))
                for role in ['admin','teacher','student','parent']:
                    salt=secrets.token_hex(16); c.execute('insert into users values(?,?,?,?,?,?)',(f'{role}{sid}',sid,role,1 if role in ('student','parent') else None,salt,password('DemoOnly123!',salt)))
        version=c.execute('PRAGMA user_version').fetchone()[0]
        if version==0:
            c.commit()
            c.executescript('BEGIN IMMEDIATE;\n'+(ROOT/'migration-v2.sql').read_text()+'\nCOMMIT;')
        elif version!=2: raise RuntimeError('Unsupported database version')

def esc(x): return html.escape(str(x),quote=True)

def form(action,fields,csrf,button='Save'):
    return f'<form method="post" action="/{action}"><input type="hidden" name="csrf" value="{esc(csrf)}">{fields}<button>{esc(button)}</button></form>'

def field(name,label,kind='text',value=None,required=True):
    return f'<label>{esc(label)}<input {"required" if required else ""} name="{esc(name)}" type="{kind}"'+(f' value="{esc(value)}"' if value is not None else '')+'></label>'

def select(name,label,options):
    return f'<label>{esc(label)}<select name="{esc(name)}" required>'+''.join(f'<option value="{esc(v)}">{esc(t)}</option>' for v,t in options)+'</select></label>'

def table(rows,headers=None):
    rows=list(rows)
    if not rows:return '<p class="muted">No records yet.</p>'
    head='<thead><tr>'+''.join('<th scope="col">'+esc(h)+'</th>' for h in headers)+'</tr></thead>' if headers else ''
    return '<div class="scroll"><table>'+head+'<tbody>'+''.join('<tr>'+''.join('<td>'+esc(v if v is not None else '—')+'</td>' for v in r)+'</tr>' for r in rows)+'</tbody></table></div>'

def section(title,body): return '<section><h2>'+esc(title)+'</h2>'+body+'</section>'

def hidden(k,v): return f'<input type="hidden" name="{esc(k)}" value="{esc(v)}">'

def school_today(school):
    try: z=ZoneInfo(school['timezone'])
    except ZoneInfoNotFoundError: z=timezone(timedelta(hours=5)) if school['timezone']=='Asia/Karachi' else timezone.utc
    return datetime.now(z).date().isoformat()

class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # Avoid logging URLs, invite secrets, or student content.
        pass
    def send(self,status,body='',headers=(),content_type='text/html; charset=utf-8'):
        self.send_response(status); self.send_header('Content-Type',content_type); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.send_header('Referrer-Policy','no-referrer'); self.send_header('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'")
        for k,v in headers:self.send_header(k,v)
        self.end_headers(); self.wfile.write(body.encode())
    def redirect(self): self.send(303,headers=[('Location','/')])
    def session_token(self): return next((x.strip()[4:] for x in self.headers.get('Cookie','').split(';') if x.strip().startswith('sid=')),None)
    def session(self,c):
        token=self.session_token(); s=SESS.get(token)
        if not s:return None
        if s['expires']<=time.time(): SESS.pop(token,None); return None
        u=c.execute('select * from users where username=?',(s['actor'],)).fetchone()
        return (u,s['csrf']) if u else None
    def page(self,title,body):
        return '''<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ClassUpdate</title><style>
        *{box-sizing:border-box}body{font:16px/1.55 system-ui,sans-serif;background:#f4f7fa;color:#172b40;margin:0}header{background:#123b46;color:white;padding:16px max(20px,calc((100% - 1050px)/2));display:flex;align-items:center;gap:12px}header strong{font-size:22px}header span{font-size:13px;color:#c4e6df}main{max-width:1050px;margin:auto;padding:24px}section{background:white;border:1px solid #dce5eb;border-radius:14px;padding:20px;margin:16px 0;box-shadow:0 2px 6px #172b4009}label{display:block;margin:12px 0;font-weight:600}input,select,textarea,button{font:inherit;padding:10px;border:1px solid #aab9c4;border-radius:7px;max-width:100%;min-height:44px}input,select,textarea{display:block;width:100%;background:white;color:#172b40;margin-top:4px}input[type=checkbox]{display:inline;width:20px;min-height:20px;vertical-align:middle;margin-right:8px}button{background:#12675f;color:white;cursor:pointer;font-weight:600}a{color:#075d58}button:focus-visible,a:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #e6a83e;outline-offset:2px}h1{font-size:clamp(24px,4vw,34px);margin:8px 0}h2{font-size:20px;margin-top:0}h3{font-size:17px}small,.muted{color:#526578}form{margin:12px 0}table{border-collapse:collapse;width:100%;font-size:14px;text-align:left}th,td{border-bottom:1px solid #e0e7ec;padding:10px;vertical-align:top}th{background:#eef5f5}td{overflow-wrap:anywhere}.scroll{overflow:auto;max-width:100%}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:12px}.notice{padding:12px;background:#e8f4ef;border-radius:8px}.warning{padding:12px;background:#fff5dd;border-radius:8px}code{overflow-wrap:anywhere}.top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.top form{margin:0}@media(max-width:500px){main{padding:14px}section{padding:14px}table{min-width:300px}header{padding:12px 14px}}
        </style><header><strong>ClassUpdate</strong><span>LOCAL DEMO</span></header><main><h1>'''+esc(title)+'</h1>'+body+'</main></html>'
    def error(self,status,msg): self.send(status,self.page('Unable to complete request','<section><p>'+esc(msg)+'</p><a href="/">Back to workspace</a></section>'))
    def signin(self):
        return self.page('Sign in',section('School workspace','<p>Fictional school demo. Do not enter real student information.</p><form method="post" action="/login">'+field('username','Username')+field('password','Password','password')+'<button>Sign in</button></form><small>Demo accounts: admin1, teacher1, student1, parent1 (or suffix 2). Password: DemoOnly123!</small>')+section('Accept a guardian invitation','<p>Only use an invitation provided by your school administrator. The local demo does not send or verify email.</p><form method="post" action="/accept-invite">'+field('token','Invitation code')+field('password','Create password (at least 12 characters)','password')+'<button>Accept invitation</button></form>'))
    def do_GET(self):
        path=urlsplit(self.path).path
        with db() as c:
            s=self.session(c)
            if not s:
                return self.send(200,self.signin()) if path=='/' else self.error(403,'Sign in required')
            u,csrf=s; sid,role,actor=u['school'],u['role'],u['username']
            school=c.execute('select * from schools where id=?',(sid,)).fetchone()
            if path=='/roster-template' and role=='admin':
                return self.send(200,'roster_code,name\r\nEX001,Fictional Student\r\n',headers=[('Content-Disposition','attachment; filename="roster-template.csv"')],content_type='text/csv; charset=utf-8')
            if path=='/roster-export' and role=='admin':
                rows=c.execute('SELECT id,roster_code,name,section FROM students WHERE school=? ORDER BY id',(sid,)); out=io.StringIO(); w=csv.writer(out); w.writerow(['id','roster_code','name','section'])
                for r in rows:
                    w.writerow([("'"+str(v)) if isinstance(v,str) and v.lstrip().startswith(('=','+','-','@','\t','\r')) else v for v in r])
                d.audit(c,sid,actor,'roster.export','all'); c.commit()
                return self.send(200,out.getvalue(),headers=[('Content-Disposition','attachment; filename="roster.csv"')],content_type='text/csv; charset=utf-8')
            if path!='/':return self.error(404,'Page not found')
            modules=school['modules'].split(',')
            visible=d.students_visible(c,sid,role,actor); ids={r['id'] for r in visible}; sections={r['section'] for r in visible}
            if role=='teacher': sections={r[0] for r in c.execute('SELECT section FROM teacher_sections WHERE school=? AND username=?',(sid,actor))}
            if role=='admin': sections={r[0] for r in c.execute('SELECT id FROM sections WHERE school=?',(sid,))}
            section_choices=[(r['id'],f"{r['grade']} {r['name']} · {r['year']} · {r['campus_name']}") for r in c.execute('SELECT s.*,c.name AS campus_name FROM sections s JOIN campuses c ON c.school=s.school AND c.id=s.campus WHERE s.school=? ORDER BY s.id',(sid,)) if r['id'] in sections]
            student_choices=[(r['id'],f"{r['name']} (#{r['id']})") for r in visible]
            body='<div class="top"><p class="muted">'+esc(role.title())+' · '+esc(actor)+' · Fictional data</p>'+form('logout','',csrf,'Sign out')+'</div>'
            if role=='admin':body+=self.admin_panel(c,sid,actor,school,csrf,section_choices,student_choices)
            if role in ('admin','teacher'):
                body+=section('Class roster',table([(r['id'],r['name'],r['section'],r['roster_code']) for r in visible],['ID','Name','Section ID','Roster code']))
            if role in ('student','parent'):
                today=school_today(school)
                summary='<p class="muted">'+esc(today)+' · '+esc(school['timezone'])+'</p>'
                for r in visible:
                    a=c.execute('SELECT status FROM attendance WHERE school=? AND student=? AND day=?',(sid,r['id'],today)).fetchone() if 'attendance' in modules else None
                    summary+='<h3>'+esc(r['name'])+'</h3>'
                    if 'attendance' in modules:summary+='<p>Attendance: <strong>'+esc(a[0] if a else 'Not recorded')+'</strong></p>'
                    if 'marks' in modules:summary+='<p>Published results: '+str(c.execute('SELECT count(*) FROM marks WHERE school=? AND student=? AND published=1',(sid,r['id'])).fetchone()[0])+'</p>'
                    if 'assignments' in modules:summary+='<p>Outstanding assignments: '+str(c.execute('SELECT count(*) FROM assignments a WHERE a.school=? AND a.section=? AND NOT EXISTS(SELECT 1 FROM submissions s WHERE s.school=a.school AND s.assignment=a.id AND s.student=?)',(sid,r['section'],r['id'])).fetchone()[0])+'</p>'
                if not visible:summary+='<p>No active student link. Contact your school.</p>'
                body+=section('Today',summary)
            for mod in modules:
                part=''
                if mod=='attendance':
                    if role=='teacher' and student_choices:part+=form('attendance',select('student','Student',student_choices)+field('day','Date','date',school_today(school))+select('status','Status',[(x,x.title()) for x in ('present','absent','late','leave')]),csrf,'Record attendance')
                    part+=table([tuple(r) for r in c.execute('select student,day,status from attendance where school=? order by day desc',(sid,)) if r['student'] in ids],['Student ID','Date','Status'])
                elif mod=='marks':
                    if role=='teacher' and student_choices:part+=form('marks',select('student','Student',student_choices)+field('title','Assessment')+field('score','Score','number')+field('maximum','Maximum','number')+select('published','Visibility',[(0,'Draft'),(1,'Published')]),csrf,'Save marks')
                    rows=[r for r in c.execute('select id,student,title,score,maximum,published from marks where school=?',(sid,)) if r['student'] in ids and (r['published'] or role in ('admin','teacher'))]
                    part+=table([(r['id'],r['student'],r['title'],r['score'],r['maximum'],'Published' if r['published'] else 'Draft') for r in rows],['ID','Student ID','Assessment','Score','Maximum','Status'])
                    drafts=[(r['id'],f"{r['title']} · student #{r['student']}") for r in rows if not r['published']]
                    if role=='teacher' and drafts:part+=form('publish-marks',select('mark','Draft assessment',drafts),csrf,'Publish result')
                elif mod=='assignments':
                    if role=='teacher' and section_choices:part+=form('assignment',select('section','Section',section_choices)+field('title','Assignment')+field('due','Deadline','date'),csrf,'Publish assignment')
                    assignments=[r for r in c.execute('select id,section,title,due from assignments where school=?',(sid,)) if r['section'] in sections]
                    assignment_ids={r['id'] for r in assignments}
                    part+=table([tuple(r) for r in assignments],['ID','Section ID','Assignment','Deadline'])
                    if role=='student' and assignments:part+=form('submission',select('assignment','Assignment',[(r['id'],r['title']) for r in assignments])+field('answer','Text response'),csrf,'Submit work')
                    part+='<h3>Submissions</h3>'+table([tuple(r) for r in c.execute('select assignment,student,answer,submitted from submissions where school=?',(sid,)) if r['student'] in ids and r['assignment'] in assignment_ids],['Assignment ID','Student ID','Response','Submitted (UTC)'])
                else:continue
                body+=section(mod.title(),part)
            self.send(200,self.page(school['name'],body))
    def admin_panel(self,c,sid,actor,school,csrf,section_choices,student_choices):
        campuses=[(r['id'],r['name']) for r in c.execute('SELECT id,name FROM campuses WHERE school=? ORDER BY id',(sid,))]
        teachers=[(r['username'],r['username']) for r in c.execute('SELECT username FROM users WHERE school=? AND role="teacher"',(sid,))]
        body=section('School setup',form('school-settings',field('name','School name',value=school['name'])+field('timezone','IANA timezone',value=school['timezone'])+field('currency','Currency code',value=school['currency']),csrf,'Update school')+'<h3>Enabled modules</h3><p>'+esc(school['modules'])+'</p><small>Module configuration is seeded for this local demo; billing is not implemented.</small>')
        body+=section('Campuses and classes',table(campuses,['Campus ID','Campus'])+form('campus',field('name','New campus name'),csrf,'Add campus')+table(section_choices,['Section ID','Class'])+form('section',select('campus','Campus',campuses)+field('year','Academic year',value='2026-2027')+field('grade','Grade')+field('name','Section name'),csrf,'Add section'))
        body+=section('Teacher assignments',table(c.execute('SELECT username,section FROM teacher_sections WHERE school=? ORDER BY username,section',(sid,)),['Teacher','Section ID'])+form('teacher-section',select('teacher','Teacher',teachers)+select('section','New assigned section',section_choices),csrf,'Replace teacher class assignment')+'<small>Reassignment removes the teacher\'s previous section access immediately.</small>')
        body+=section('Student onboarding',form('student',field('name','Student name')+select('section','Section',section_choices),csrf,'Add student')+'<h3>CSV import</h3><p><a href="/roster-template">Download CSV template</a> · <a href="/roster-export">Export school roster</a></p>'+form('import-preview',select('section','Import into section',section_choices)+'<label>Paste CSV (roster_code,name)<textarea name="csv" rows="6" required placeholder="roster_code,name&#10;EX001,Fictional Student"></textarea></label>',csrf,'Preview import')+'<small>Imports are all-or-nothing. Existing roster codes are never overwritten.</small>')
        invite_rows=[(r['id'],r['username'],r['student'],r['state'] if r['expires']>=int(time.time()) or r['state']!='pending' else 'expired') for r in c.execute('SELECT * FROM invitations WHERE school=? ORDER BY id DESC',(sid,))]
        pending=[(r[0],f'{r[1]} · #{r[0]}') for r in invite_rows if r[3]=='pending']
        links=list(c.execute('SELECT username,student,active FROM guardian_links WHERE school=? ORDER BY username',(sid,)))
        body+=section('Guardian access','<p class="warning">Demo only: verify the guardian relationship and contact outside this app before issuing a code. No email is sent or verified.</p>'+form('invite',select('student','Linked student',student_choices)+field('username','New guardian username')+'<label><input type="checkbox" name="approved" value="yes" required>I have approved the guardian relationship and verified the contact outside the app.</label>',csrf,'Generate one-time invite')+table(invite_rows,['Invite ID','Username','Student ID','State'])+(form('revoke-invite',select('invite','Pending invitation',pending),csrf,'Revoke invitation') if pending else '')+'<h3>Guardian links</h3>'+table([(r['username'],r['student'],'Active' if r['active'] else 'Revoked') for r in links],['Guardian','Student ID','Link status'])+(form('revoke-guardian',select('link','Active link',[(f"{r['username']}:{r['student']}",f"{r['username']} · student #{r['student']}") for r in links if r['active']]),csrf,'Revoke guardian access') if any(r['active'] for r in links) else ''))
        body+=section('Recent audit events',table(c.execute('SELECT created,actor,event,target FROM audit WHERE school=? ORDER BY id DESC LIMIT 30',(sid,)),['UTC','Actor','Event','Target']))
        return body
    def do_POST(self):
        try:
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<=131072:return self.error(400,'Invalid request size')
            f={k:v[0] for k,v in parse_qs(self.rfile.read(n).decode(),keep_blank_values=True,max_num_fields=40).items()}; action=urlsplit(self.path).path.strip('/')
            with db() as c:
                if action=='login':
                    u=c.execute('select * from users where username=?',(f['username'],)).fetchone()
                    if not u or len(f['password'])>256 or not hmac.compare_digest(u['password'],password(f['password'],u['salt'])):return self.error(403,'Invalid credentials')
                    token=secrets.token_urlsafe(32); SESS.pop(self.session_token(),None); SESS[token]={'actor':u['username'],'csrf':secrets.token_urlsafe(24),'expires':time.time()+3600}; return self.send(303,headers=[('Location','/'),('Set-Cookie',f'sid={token}; HttpOnly; SameSite=Strict; Path=/')])
                if action=='accept-invite':
                    if not 12<=len(f['password'])<=256:raise ValueError('Password must be 12–256 characters')
                    c.execute('BEGIN IMMEDIATE')
                    inv=c.execute('SELECT * FROM invitations WHERE token_hash=? AND state="pending" AND expires>=?',(d.token_hash(f['token']),int(time.time()))).fetchone()
                    if not inv:return self.error(403,'Invitation invalid, expired or revoked')
                    salt=secrets.token_hex(16)
                    c.execute('INSERT INTO users VALUES(?,?,?,?,?,?)',(inv['username'],inv['school'],'parent',inv['student'],salt,password(f['password'],salt)))
                    c.execute('INSERT INTO guardian_links(school,username,student) VALUES(?,?,?)',(inv['school'],inv['username'],inv['student']))
                    c.execute('UPDATE invitations SET state="accepted" WHERE id=?',(inv['id'],));d.audit(c,inv['school'],inv['username'],'guardian.accept',inv['id']);c.commit()
                    return self.send(200,self.page('Invitation accepted','<section><p>Your demo username is <strong>'+esc(inv['username'])+'</strong>. Sign in with your new password.</p><a href="/">Sign in</a></section>'))
                s=self.session(c)
                if not s or not hmac.compare_digest(s[1],f.get('csrf','')):return self.error(403,'Forbidden')
                u,csrf=s; sid,role,actor,student=u['school'],u['role'],u['username'],u['student']
                if action=='logout':
                    SESS.pop(self.session_token(),None);return self.send(303,headers=[('Location','/'),('Set-Cookie','sid=; Max-Age=0; HttpOnly; SameSite=Strict; Path=/')])
                rules={x:('admin',None) for x in ('student','school-settings','campus','section','teacher-section','import-preview','import-commit','invite','revoke-invite','revoke-guardian')}
                rules.update({'attendance':('teacher','attendance'),'marks':('teacher','marks'),'publish-marks':('teacher','marks'),'assignment':('teacher','assignments'),'submission':('student','assignments')})
                if action not in rules:return self.error(404,'Unknown action')
                r,m=rules[action]; modules=c.execute('select modules from schools where id=?',(sid,)).fetchone()[0].split(',')
                if role!=r or (m and m not in modules):return self.error(403,'Action is not permitted')
                c.execute('BEGIN IMMEDIATE')
                if action=='school-settings':d.school_settings(c,sid,actor,f['name'],f['timezone'],f['currency'])
                elif action=='campus':
                    i=d.next_id(c,sid,'campuses');c.execute('INSERT INTO campuses VALUES(?,?,?)',(sid,i,d.required(f['name'])));d.audit(c,sid,actor,'campus.create',i)
                elif action=='section':
                    i=d.next_id(c,sid,'sections');c.execute('INSERT INTO sections VALUES(?,?,?,?,?,?)',(sid,i,int(f['campus']),d.required(f['year'],30),d.required(f['grade'],50),d.required(f['name'],50)));d.audit(c,sid,actor,'section.create',i)
                elif action=='teacher-section':
                    target=f['teacher']; sec=int(f['section'])
                    if not c.execute('SELECT 1 FROM users WHERE school=? AND username=? AND role="teacher"',(sid,target)).fetchone() or not d.section_exists(c,sid,sec):return self.error(403,'Invalid teacher or section')
                    c.execute('DELETE FROM teacher_sections WHERE school=? AND username=?',(sid,target));c.execute('INSERT INTO teacher_sections VALUES(?,?,?)',(sid,target,sec));d.audit(c,sid,actor,'teacher.reassign',target+':'+str(sec))
                elif action=='student':
                    i=d.next_id(c,sid,'students');c.execute('INSERT INTO students(school,id,name,section) VALUES(?,?,?,?)',(sid,i,d.required(f['name']),int(f.get('section',1))));d.audit(c,sid,actor,'student.create',i)
                elif action=='import-preview':
                    rows,token=d.preview_import(c,sid,actor,int(f['section']),f['csv']);c.commit()
                    body=table([(r['line'],r['code'],r['name'],r['error'] or 'Ready') for r in rows],['Row','Code','Name','Validation'])
                    body+=form('import-commit',hidden('token',token),csrf,'Confirm import') if token else '<p class="warning">Fix the errors and preview again. Nothing was imported.</p>'
                    return self.send(200,self.page('Review roster import',section('Preview only',body+'<a href="/">Cancel / return</a>')))
                elif action=='import-commit':d.commit_import(c,sid,actor,f['token'])
                elif action=='invite':
                    if f.get('approved')!='yes':return self.error(403,'Guardian approval required')
                    token=d.issue_invite(c,sid,actor,int(f['student']),f['username']);c.commit()
                    return self.send(200,self.page('Guardian invitation',section('One-time invitation code','<p class="warning">Expires in 24 hours. Share only with the approved fictional guardian. The code is shown only once.</p><p><code id="invite-code">'+esc(token)+'</code></p><a href="/">Return to admin workspace</a>')))
                elif action=='revoke-invite':
                    i=int(f['invite']);cur=c.execute('UPDATE invitations SET state="revoked" WHERE school=? AND id=? AND state="pending"',(sid,i))
                    if not cur.rowcount:return self.error(403,'Invitation unavailable')
                    d.audit(c,sid,actor,'guardian.invite.revoke',i)
                elif action=='revoke-guardian':
                    target,child=f['link'].rsplit(':',1);cur=c.execute('UPDATE guardian_links SET active=0 WHERE school=? AND username=? AND student=? AND active=1',(sid,target,int(child)))
                    if not cur.rowcount:return self.error(403,'Link unavailable')
                    d.audit(c,sid,actor,'guardian.link.revoke',target+':'+child)
                elif action in ('attendance','marks'):
                    target=int(f['student'])
                    if not c.execute('SELECT 1 FROM students WHERE school=? AND id=?',(sid,target)).fetchone():return self.error(400,'Unknown student')
                    if not d.student_allowed(c,sid,role,actor,target):return self.error(403,'Student outside assigned class')
                    if action=='attendance':
                        if f['status'] not in ('present','absent','late','leave'):raise ValueError('Invalid attendance status')
                        date.fromisoformat(f['day']);c.execute('insert into attendance values(?,?,?,?) on conflict(school,student,day) do update set status=excluded.status',(sid,target,f['day'],f['status']));d.audit(c,sid,actor,'attendance.record',target)
                    else:
                        score,maximum,pub=int(f['score']),int(f['maximum']),int(f['published'])
                        if not (0<=score<=maximum and maximum>0 and pub in (0,1)):raise ValueError('Invalid marks')
                        cur=c.execute('insert into marks(school,student,title,score,maximum,published) values(?,?,?,?,?,?)',(sid,target,d.required(f['title']),score,maximum,pub));d.audit(c,sid,actor,'marks.create',cur.lastrowid)
                elif action=='publish-marks':
                    mark=c.execute('SELECT * FROM marks WHERE school=? AND id=?',(sid,int(f['mark']))).fetchone()
                    if not mark or not d.student_allowed(c,sid,role,actor,mark['student']):return self.error(403,'Result unavailable')
                    if not mark['published']:
                        c.execute('UPDATE marks SET published=1 WHERE school=? AND id=?',(sid,mark['id']));d.audit(c,sid,actor,'marks.publish',mark['id'])
                elif action=='assignment':
                    if 'section' in f:sec=int(f['section'])
                    else:
                        assigned=list(c.execute('SELECT section FROM teacher_sections WHERE school=? AND username=?',(sid,actor)))
                        if len(assigned)!=1:raise ValueError('Choose assigned section')
                        sec=assigned[0][0]
                    if not d.teacher_section(c,sid,actor,sec):return self.error(403,'Section not assigned')
                    date.fromisoformat(f['due']);c.execute('insert into assignments(school,title,due,section) values(?,?,?,?)',(sid,d.required(f['title'],200),f['due'],sec))
                elif action=='submission':
                    a=c.execute('SELECT * FROM assignments WHERE school=? AND id=?',(sid,int(f['assignment']))).fetchone(); st=c.execute('SELECT section FROM students WHERE school=? AND id=?',(sid,student)).fetchone()
                    if not a or not st or a['section']!=st['section']:return self.error(403,'Assignment unavailable')
                    c.execute('insert into submissions(school,assignment,student,answer) values(?,?,?,?)',(sid,a['id'],student,d.required(f['answer'],4000)))
            self.redirect()
        except (ValueError,KeyError,UnicodeError,ZoneInfoNotFoundError,sqlite3.IntegrityError):self.error(400,'Invalid, unavailable or duplicate record. Review the form and try again.')
        except sqlite3.OperationalError:self.error(503,'Database temporarily unavailable. Try again.')

if __name__=='__main__':
    init(); print('ClassUpdate local demo: http://127.0.0.1:8000'); ThreadingHTTPServer(('127.0.0.1',8000),Handler).serve_forever()
