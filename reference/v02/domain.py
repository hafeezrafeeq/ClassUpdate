"""Local prototype domain operations. All school IDs come from authenticated context."""
import csv
import hashlib
import io
import json
import re
import secrets
import time
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


def required(value, limit=120):
    value = value.strip()
    if not value or len(value) > limit or any(ord(ch) < 32 for ch in value):
        raise ValueError('Invalid text')
    return value


def audit(c, school, actor, event, target):
    c.execute('INSERT INTO audit(school,actor,event,target) VALUES(?,?,?,?)', (school, actor, event, str(target)))


def next_id(c, school, table):
    if table not in ('campuses', 'sections', 'students'):
        raise ValueError('Invalid ID source')
    return c.execute(f'SELECT coalesce(max(id),0)+1 FROM {table} WHERE school=?', (school,)).fetchone()[0]


def section_exists(c, school, section):
    return c.execute('SELECT 1 FROM sections WHERE school=? AND id=?', (school, section)).fetchone() is not None


def teacher_section(c, school, actor, section):
    return c.execute('SELECT 1 FROM teacher_sections WHERE school=? AND username=? AND section=?', (school, actor, section)).fetchone() is not None


def student_allowed(c, school, role, actor, student):
    row = c.execute('SELECT section FROM students WHERE school=? AND id=?', (school, student)).fetchone()
    if not row:
        return False
    if role == 'admin':
        return True
    if role == 'teacher':
        return teacher_section(c, school, actor, row['section'])
    if role == 'parent':
        return c.execute('SELECT 1 FROM guardian_links WHERE school=? AND username=? AND student=? AND active=1', (school, actor, student)).fetchone() is not None
    return c.execute('SELECT 1 FROM users WHERE school=? AND username=? AND role=? AND student=?', (school, actor, role, student)).fetchone() is not None


def students_visible(c, school, role, actor):
    return [r for r in c.execute('SELECT id,name,section,roster_code FROM students WHERE school=? ORDER BY name,id', (school,)) if student_allowed(c, school, role, actor, r['id'])]


def roster_rows(c, school, raw):
    reader = csv.DictReader(io.StringIO(raw.lstrip('\ufeff'), newline=''))
    if reader.fieldnames != ['roster_code', 'name']:
        raise ValueError('CSV header must be roster_code,name')
    existing = {r[0] for r in c.execute('SELECT roster_code FROM students WHERE school=? AND roster_code IS NOT NULL', (school,))}
    seen = set()
    result = []
    for line, row in enumerate(reader, 2):
        if line > 501:
            raise ValueError('Maximum 500 rows per import')
        code = (row.get('roster_code') or '').strip()
        name = (row.get('name') or '').strip()
        error = ''
        if None in row or not re.fullmatch(r'[A-Za-z0-9_-]{1,40}', code):
            error = 'Invalid roster code or column count'
        elif not name or len(name) > 120 or any(ord(ch) < 32 for ch in name):
            error = 'Invalid name'
        elif code in seen:
            error = 'Duplicate code in CSV'
        elif code in existing:
            error = 'Code already exists; no overwrite'
        seen.add(code)
        result.append({'line':line,'code':code,'name':name,'error':error})
    if not result:
        raise ValueError('CSV has no data rows')
    return result


def preview_import(c, school, actor, section, raw):
    if not section_exists(c, school, section):
        raise ValueError('Invalid section')
    rows = roster_rows(c, school, raw)
    token = None
    c.execute('DELETE FROM import_previews WHERE expires<? OR (school=? AND actor=?)', (int(time.time()), school, actor))
    if not any(r['error'] for r in rows):
        token = secrets.token_urlsafe(24)
        c.execute('INSERT INTO import_previews VALUES(?,?,?,?,?,?)', (token, school, actor, section, json.dumps(rows), int(time.time())+600))
    return rows, token


def commit_import(c, school, actor, token):
    p = c.execute('SELECT * FROM import_previews WHERE token=? AND school=? AND actor=? AND expires>=?', (token, school, actor, int(time.time()))).fetchone()
    if not p:
        raise ValueError('Preview expired or invalid; create a new preview')
    rows = json.loads(p['payload'])
    for row in rows:
        c.execute('INSERT INTO students(school,id,name,section,roster_code) VALUES(?,?,?,?,?)', (school,next_id(c,school,'students'),row['name'],p['section'],row['code']))
    c.execute('DELETE FROM import_previews WHERE token=?', (token,))
    audit(c, school, actor, 'roster.import', f'section:{p["section"]};count:{len(rows)}')
    return len(rows)


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue_invite(c, school, actor, student, username):
    username = required(username, 50)
    if not re.fullmatch(r'[A-Za-z0-9_.-]+', username):
        raise ValueError('Invalid username')
    if not student_allowed(c,school,'admin',actor,student):
        raise ValueError('Invalid student')
    if c.execute('SELECT 1 FROM users WHERE username=?', (username,)).fetchone():
        raise ValueError('Username unavailable')
    if c.execute('SELECT 1 FROM invitations WHERE username=? AND state=? AND expires>=?', (username,'pending',int(time.time()))).fetchone():
        raise ValueError('Username unavailable')
    token = secrets.token_urlsafe(32)
    cur = c.execute('INSERT INTO invitations(school,student,username,token_hash,expires,state,created_by) VALUES(?,?,?,?,?,?,?)', (school,student,username,token_hash(token),int(time.time())+86400,'pending',actor))
    audit(c,school,actor,'guardian.invite',cur.lastrowid)
    return token


def school_settings(c, school, actor, name, timezone, currency):
    name = required(name)
    if timezone not in ("Asia/Karachi", "UTC"):
        ZoneInfo(timezone)
    if not re.fullmatch(r'[A-Z]{3}',currency):
        raise ValueError('Use a three-letter currency code')
    c.execute('UPDATE schools SET name=?,timezone=?,currency=? WHERE id=?',(name,timezone,currency,school))
    audit(c,school,actor,'school.settings',school)
