import os,tempfile,unittest,threading,urllib.request,urllib.parse,http.cookiejar,re
os.environ['CLASSUPDATE_DB']=tempfile.mktemp()
import app
class Tests(unittest.TestCase):
 @classmethod
 def setUpClass(cls):
  app.init(); cls.server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler); threading.Thread(target=cls.server.serve_forever,daemon=True).start(); cls.url='http://127.0.0.1:'+str(cls.server.server_port)
 @classmethod
 def tearDownClass(cls):cls.server.shutdown(); cls.server.server_close(); os.unlink(app.DB)
 def login(self,user):
  self.client=urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())); self.post('login',username=user,password='DemoOnly123!'); self.csrf=re.search('name="csrf" value="([^"]+)"',self.get()).group(1)
 def get(self):return self.client.open(self.url).read().decode()
 def post(self,path,**data):
  try:return self.client.open(self.url+'/'+path,urllib.parse.urlencode(data).encode()).status
  except urllib.error.HTTPError as e:return e.code
 def test_workflows(self):
  self.login('teacher1'); self.assertEqual(self.post('marks',csrf=self.csrf,student=1,title='SecretDraft',score=8,maximum=10,published=0),200); self.assertEqual(self.post('marks',csrf=self.csrf,student=1,title='PublishedQuiz',score=9,maximum=10,published=1),200); self.assertEqual(self.post('attendance',csrf=self.csrf,student=1,day='2026-12-12',status='present'),200); self.assertEqual(self.post('assignment',csrf=self.csrf,title='DemoTask',due='2026-12-20'),200)
  self.login('student1'); self.assertEqual(self.post('submission',csrf=self.csrf,assignment=1,answer='DemoAnswer'),200); self.assertEqual(self.post('submission',csrf=self.csrf,assignment=1,answer='Again'),400)
  self.login('parent1'); self.assertIn('PublishedQuiz',self.get()); self.assertNotIn('SecretDraft',self.get()); self.assertIn('DemoAnswer',self.get()); self.assertEqual(self.post('marks',csrf=self.csrf),403)
  self.login('teacher2'); self.assertNotIn('PublishedQuiz',self.get()); self.assertEqual(self.post('marks',csrf=self.csrf),403); self.assertEqual(self.post('attendance',csrf=self.csrf,student=999,day='2026-12-12',status='present'),400); self.assertEqual(self.post('attendance',csrf='wrong'),403)
 def test_admin(self):
  self.login('admin1'); self.assertEqual(self.post('student',csrf=self.csrf,name='SchoolOneOnly'),200); self.login('admin2'); self.assertNotIn('SchoolOneOnly',self.get())
if __name__=='__main__':unittest.main()
