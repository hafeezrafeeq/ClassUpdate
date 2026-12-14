import os, tempfile, unittest, threading, urllib.request, urllib.parse, http.cookiejar, re, time, sqlite3
from concurrent.futures import ThreadPoolExecutor
import app

class Client:
    def __init__(self,url):self.url=url;self.opener=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()));self.csrf=None
    def get(self,path=''):
        try:
            with self.opener.open(self.url+'/'+path) as r:return r.status,r.read().decode()
        except urllib.error.HTTPError as e:return e.code,e.read().decode()
    def post(self,path,**data):
        try:
            with self.opener.open(self.url+'/'+path,urllib.parse.urlencode(data).encode()) as r:return r.status,r.read().decode()
        except urllib.error.HTTPError as e:return e.code,e.read().decode()
    def login(self,user,password='DemoOnly123!'):
        status,page=self.post('login',username=user,password=password)
        if status==200:self.csrf=re.search('name="csrf" value="([^"]+)"',page).group(1)
        return status,page
    def action(self,path,**data):return self.post(path,csrf=self.csrf,**data)

class OnboardingTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory();self.old_db=app.DB;app.DB=os.path.join(self.temp.name,'test.db');app.SESS.clear();app.init()
        self.server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler);self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start();self.url='http://127.0.0.1:'+str(self.server.server_port)
    def tearDown(self):self.server.shutdown();self.server.server_close();self.thread.join();app.DB=self.old_db;app.SESS.clear();self.temp.cleanup()
    def client(self,user=None,pw='DemoOnly123!'):
        c=Client(self.url)
        if user:self.assertEqual(c.login(user,pw)[0],200)
        return c
    def ok(self,client,action,**data):
        status,page=client.action(action,**data);self.assertEqual(status,200,page[:300]);return page
    def add_section(self,a):
        self.ok(a,'campus',name='West Campus');self.ok(a,'section',campus=2,year='2026-2027',grade='Grade 6',name='B')
    def invite(self,a,user,student=1):
        p=self.ok(a,'invite',student=student,username=user,approved='yes');return re.search('id="invite-code">([^<]+)',p).group(1)
    def test_csv_preview_commit_and_cross_school(self):
        a,b=self.client('admin1'),self.client('admin2');self.add_section(a)
        csv='roster_code,name\nCU01,Example Alpha\nCU02,Example Beta'
        preview=self.ok(a,'import-preview',section=2,csv=csv);self.assertIn('Confirm import',preview);self.assertNotIn('Example Alpha',a.get()[1]);token=re.search('name="token" value="([^"]+)"',preview).group(1)
        self.assertEqual(b.action('import-commit',token=token)[0],400)
        self.ok(a,'import-commit',token=token);self.assertIn('Example Alpha',a.get()[1]);self.assertNotIn('Example Alpha',b.get()[1]);self.assertEqual(a.action('import-commit',token=token)[0],400)
        dupe=self.ok(a,'import-preview',section=2,csv=csv);self.assertIn('Code already exists',dupe);self.assertNotIn('Confirm import',dupe)
        dupes=self.ok(a,'import-preview',section=2,csv='roster_code,name\nX,A\nX,B');self.assertIn('Duplicate code',dupes);self.assertNotIn('Confirm import',dupes)
        self.assertIn('Example Alpha',a.get('roster-export')[1]);self.assertNotIn('Example Alpha',b.get('roster-export')[1]);self.assertEqual(self.client('teacher1').get('roster-export')[0],404)
        self.assertIn('roster_code,name',a.get('roster-template')[1]);self.assertEqual(b.action('student',name='Wrong section',section=2)[0],400)
    def test_teacher_class_reassignment_and_assignment_scope(self):
        a,t,student=self.client('admin1'),self.client('teacher1'),self.client('student1');self.add_section(a)
        self.ok(a,'student',name='Section Two Only',section=2)
        self.assertNotIn('Section Two Only',t.get()[1]);self.assertEqual(t.action('marks',student=2,title='Unauthorized',score=1,maximum=2,published=1)[0],403)
        self.assertEqual(t.action('assignment',section=2,title='Blocked task',due='2026-12-31')[0],403)
        self.assertEqual(a.action('teacher-section',teacher='teacher2',section=1)[0],403)
        self.ok(a,'teacher-section',teacher='teacher1',section=2)
        self.assertIn('Section Two Only',t.get()[1]);self.assertNotIn('Demo Student',t.get()[1]);self.assertEqual(t.action('attendance',student=1,day='2026-12-12',status='present')[0],403)
        self.ok(t,'assignment',section=2,title='Private class task',due='2026-12-31');self.assertNotIn('Private class task',student.get()[1]);self.assertEqual(student.action('submission',assignment=1,answer='Not mine')[0],403)
    def test_guardian_invite_accept_and_revoke_live_session(self):
        a,b=self.client('admin1'),self.client('admin2');self.ok(a,'student',name='Not Linked Child',section=1)
        self.assertEqual(a.action('invite',student=1,username='not-approved')[0],403)
        token=self.invite(a,'newparent');self.assertNotIn(token,a.get()[1]);self.assertEqual(b.action('revoke-invite',invite=1)[0],403)
        p=self.client();self.assertEqual(p.post('accept-invite',token=token,password='NewGuardian123!')[0],200);self.assertEqual(p.post('accept-invite',token=token,password='NewGuardian123!')[0],403)
        self.assertEqual(p.login('newparent','NewGuardian123!')[0],200);self.assertIn('Demo Student',p.get()[1]);self.assertNotIn('Not Linked Child',p.get()[1])
        self.ok(a,'revoke-guardian',link='newparent:1');self.assertNotIn('Demo Student',p.get()[1]);self.assertIn('No active student link',p.get()[1]);self.assertIn('guardian.link.revoke',a.get()[1]);self.assertNotIn('newparent',b.get()[1])
    def test_expired_revoked_and_concurrent_invites(self):
        a=self.client('admin1');expired=self.invite(a,'expiredparent')
        with app.db() as c:c.execute('UPDATE invitations SET expires=? WHERE username=?',(int(time.time())-1,'expiredparent'))
        p=self.client();self.assertEqual(p.post('accept-invite',token=expired,password='NewGuardian123!')[0],403)
        revoked=self.invite(a,'revokedparent');self.ok(a,'revoke-invite',invite=2);self.assertEqual(p.post('accept-invite',token=revoked,password='NewGuardian123!')[0],403)
        token=self.invite(a,'raceparent')
        def accept(_):return self.client().post('accept-invite',token=token,password='NewGuardian123!')[0]
        with ThreadPoolExecutor(max_workers=2) as pool:self.assertEqual(sorted(pool.map(accept,range(2))),[200,403])
        with app.db() as c:self.assertEqual(c.execute('SELECT count(*) FROM guardian_links WHERE username="raceparent"').fetchone()[0],1)
    def test_publish_draft_and_disabled_module(self):
        t,p,b=self.client('teacher1'),self.client('parent1'),self.client('teacher2')
        self.ok(t,'marks',student=1,title='Draft result',score=2,maximum=3,published=0);self.assertNotIn('Draft result',p.get()[1]);self.assertEqual(b.action('publish-marks',mark=1)[0],403)
        self.ok(t,'publish-marks',mark=1);self.assertIn('Draft result',p.get()[1])
        self.assertEqual(t.action('publish-marks',mark=999)[0],403)
    def test_session_expiry_and_db_tenant_constraints(self):
        a=self.client('admin1');
        for session in app.SESS.values():session['expires']=time.time()-1
        self.assertEqual(a.action('student',name='No',section=1)[0],403)
        with app.db() as c:
            c.execute('INSERT INTO campuses VALUES(1,2,"Other")');c.execute('INSERT INTO sections VALUES(1,2,2,"Year","Grade","A")')
            with self.assertRaises(sqlite3.IntegrityError):c.execute('INSERT INTO students(school,id,name,section) VALUES(2,8,"Bad",2)')
            with self.assertRaises(sqlite3.IntegrityError):c.execute('INSERT INTO teacher_sections VALUES(2,"teacher1",1)')
    def test_migrate_existing_v1_database(self):
        legacy=os.path.join(self.temp.name,'legacy.db');app.DB=legacy
        with app.db() as c:
            c.executescript((app.ROOT/'schema-v1.sql').read_text());c.execute('INSERT INTO schools VALUES(1,"Existing School","attendance")');c.execute('INSERT INTO students VALUES(1,1,"Existing Child")');c.execute('INSERT INTO attendance VALUES(1,1,"2026-12-01","present")')
        app.init();app.init()
        with app.db() as c:
            self.assertEqual(c.execute('PRAGMA user_version').fetchone()[0],2);self.assertEqual(c.execute('SELECT section FROM students').fetchone()[0],1);self.assertEqual(c.execute('SELECT status FROM attendance').fetchone()[0],'present')

if __name__=='__main__':unittest.main()
