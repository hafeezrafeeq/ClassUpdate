"""Optional browser smoke test. Requires Playwright and Chromium."""
import os, tempfile, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
import app

with tempfile.TemporaryDirectory() as temp:
    app.DB=str(Path(temp)/'smoke.db');app.init()
    server=app.ThreadingHTTPServer(('127.0.0.1',0),app.Handler)
    thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
    url='http://127.0.0.1:'+str(server.server_port)
    try:
        with sync_playwright() as pw:
            opts={'headless':True}
            if os.environ.get('CLASSUPDATE_CHROMIUM'):opts['executable_path']=os.environ['CLASSUPDATE_CHROMIUM']
            browser=pw.chromium.launch(**opts)
            for width,height in [(1440,900),(390,844)]:
                for user,heading in [('admin1','School setup'),('teacher1','Class roster'),('student1','Today'),('parent1','Today')]:
                    page=browser.new_page(viewport={'width':width,'height':height});page.goto(url)
                    page.get_by_label('Username',exact=True).fill(user);page.get_by_label('Password',exact=True).fill('DemoOnly123!');page.get_by_role('button',name='Sign in',exact=True).click();page.get_by_role('heading',name=heading,exact=True).wait_for()
                    assert page.locator('h1').inner_text()=='Sunrise Academy'
                    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'),(width,user,'page overflow')
                    if user=='admin1':
                        page.get_by_label('New campus name').fill('Browser Test Campus '+str(width));page.get_by_role('button',name='Add campus',exact=True).click();page.get_by_text('Browser Test Campus '+str(width),exact=True).first.wait_for()
                    page.get_by_role('button',name='Sign out').click();page.get_by_role('heading',name='Sign in',exact=True).wait_for();page.close()
                    print(f'PASS {width}x{height}: {user} login, dashboard, no page overflow, logout')
            browser.close()
    finally:server.shutdown();server.server_close();thread.join()
