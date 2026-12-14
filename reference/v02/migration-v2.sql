CREATE TABLE campuses(school INTEGER NOT NULL REFERENCES schools(id), id INTEGER NOT NULL, name TEXT NOT NULL, PRIMARY KEY(school,id), UNIQUE(school,name));
CREATE TABLE sections(school INTEGER NOT NULL, id INTEGER NOT NULL, campus INTEGER NOT NULL, year TEXT NOT NULL, grade TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(school,id), UNIQUE(school,campus,year,grade,name), FOREIGN KEY(school,campus) REFERENCES campuses(school,id));
CREATE TABLE teacher_sections(school INTEGER NOT NULL, username TEXT NOT NULL, section INTEGER NOT NULL, PRIMARY KEY(school,username,section), FOREIGN KEY(school,section) REFERENCES sections(school,id), FOREIGN KEY(username) REFERENCES users(username));
CREATE TABLE guardian_links(school INTEGER NOT NULL, username TEXT NOT NULL REFERENCES users(username), student INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), PRIMARY KEY(school,username,student), FOREIGN KEY(school,student) REFERENCES students(school,id));
CREATE TABLE invitations(school INTEGER NOT NULL, id INTEGER PRIMARY KEY, student INTEGER NOT NULL, username TEXT NOT NULL, token_hash TEXT NOT NULL UNIQUE, expires INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('pending','accepted','revoked')), created_by TEXT NOT NULL REFERENCES users(username), FOREIGN KEY(school,student) REFERENCES students(school,id));
CREATE TABLE audit(id INTEGER PRIMARY KEY, school INTEGER NOT NULL REFERENCES schools(id), actor TEXT NOT NULL, event TEXT NOT NULL, target TEXT NOT NULL, created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE import_previews(token TEXT PRIMARY KEY, school INTEGER NOT NULL, actor TEXT NOT NULL, section INTEGER NOT NULL, payload TEXT NOT NULL, expires INTEGER NOT NULL, FOREIGN KEY(school,section) REFERENCES sections(school,id));
ALTER TABLE schools ADD COLUMN timezone TEXT NOT NULL DEFAULT 'Asia/Karachi';
ALTER TABLE schools ADD COLUMN currency TEXT NOT NULL DEFAULT 'PKR';
ALTER TABLE students ADD COLUMN section INTEGER;
ALTER TABLE students ADD COLUMN roster_code TEXT;
ALTER TABLE assignments ADD COLUMN section INTEGER;
CREATE UNIQUE INDEX roster_code_unique ON students(school,roster_code) WHERE roster_code IS NOT NULL;
CREATE UNIQUE INDEX users_school_username ON users(school,username);
INSERT INTO campuses(school,id,name) SELECT id,1,'Main Campus' FROM schools;
INSERT INTO sections(school,id,campus,year,grade,name) SELECT id,1,1,'2026-2027','Grade 5','A' FROM schools;
UPDATE students SET section=1;
UPDATE assignments SET section=1;
INSERT INTO teacher_sections SELECT school,username,1 FROM users WHERE role='teacher';
INSERT INTO guardian_links(school,username,student) SELECT school,username,student FROM users WHERE role='parent' AND student IS NOT NULL;
-- SQLite ALTER TABLE cannot add composite foreign keys to existing tables.
-- These triggers enforce same-school section references on both insert and update.
CREATE TRIGGER student_section_insert BEFORE INSERT ON students WHEN NOT EXISTS (SELECT 1 FROM sections WHERE school=NEW.school AND id=NEW.section) BEGIN SELECT RAISE(ABORT,'invalid section'); END;
CREATE TRIGGER student_section_update BEFORE UPDATE OF school,section ON students WHEN NOT EXISTS (SELECT 1 FROM sections WHERE school=NEW.school AND id=NEW.section) BEGIN SELECT RAISE(ABORT,'invalid section'); END;
CREATE TRIGGER assignment_section_insert BEFORE INSERT ON assignments WHEN NOT EXISTS (SELECT 1 FROM sections WHERE school=NEW.school AND id=NEW.section) BEGIN SELECT RAISE(ABORT,'invalid section'); END;
CREATE TRIGGER assignment_section_update BEFORE UPDATE OF school,section ON assignments WHEN NOT EXISTS (SELECT 1 FROM sections WHERE school=NEW.school AND id=NEW.section) BEGIN SELECT RAISE(ABORT,'invalid section'); END;
CREATE TRIGGER teacher_scope_insert BEFORE INSERT ON teacher_sections WHEN NOT EXISTS (SELECT 1 FROM users WHERE school=NEW.school AND username=NEW.username AND role='teacher') BEGIN SELECT RAISE(ABORT,'invalid teacher'); END;
CREATE TRIGGER guardian_scope_insert BEFORE INSERT ON guardian_links WHEN NOT EXISTS (SELECT 1 FROM users WHERE school=NEW.school AND username=NEW.username AND role='parent') BEGIN SELECT RAISE(ABORT,'invalid guardian'); END;
PRAGMA user_version=2;
