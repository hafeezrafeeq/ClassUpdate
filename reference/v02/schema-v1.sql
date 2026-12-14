CREATE TABLE IF NOT EXISTS schools(id INTEGER PRIMARY KEY,name TEXT NOT NULL,modules TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS students(school INTEGER REFERENCES schools(id),id INTEGER,name TEXT NOT NULL,PRIMARY KEY(school,id));
CREATE TABLE IF NOT EXISTS users(username TEXT PRIMARY KEY,school INTEGER REFERENCES schools(id),role TEXT,student INTEGER,salt TEXT,password TEXT,FOREIGN KEY(school,student) REFERENCES students(school,id));
CREATE TABLE IF NOT EXISTS attendance(school INTEGER,student INTEGER,day TEXT,status TEXT,PRIMARY KEY(school,student,day),FOREIGN KEY(school,student) REFERENCES students(school,id));
CREATE TABLE IF NOT EXISTS marks(id INTEGER PRIMARY KEY,school INTEGER,student INTEGER,title TEXT,score INTEGER,maximum INTEGER,published INTEGER,FOREIGN KEY(school,student) REFERENCES students(school,id));
CREATE TABLE IF NOT EXISTS assignments(id INTEGER PRIMARY KEY,school INTEGER REFERENCES schools(id),title TEXT,due TEXT,UNIQUE(school,id));
CREATE TABLE IF NOT EXISTS submissions(school INTEGER,assignment INTEGER,student INTEGER,answer TEXT,submitted TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(school,assignment,student),FOREIGN KEY(school,assignment) REFERENCES assignments(school,id),FOREIGN KEY(school,student) REFERENCES students(school,id));
