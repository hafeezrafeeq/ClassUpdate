# ClassUpdate v0.2 — Milestone A, increment 2

**Local fictional-data prototype only.** This is a continuation of v0.1, not a production SaaS. No external services are contacted, no payments are taken, and no real school records should be used.

## Start on Windows

1. Extract the ZIP to a new folder. Install Python 3.11+ if needed.
2. Open the `classupdate` folder and double-click `start-windows.bat`, or open Command Prompt here and run `python app.py` (or `py app.py`).
3. Open http://127.0.0.1:8000 in your browser. Keep the terminal open while using the app. Press Ctrl+C in the terminal to stop it.

On macOS/Linux: `python3 app.py`. The main application uses Python standard library only; no package installation is required. A local `classupdate.db` is created automatically. `CLASSUPDATE_DB` can override its location. The server listens only on localhost. Other IANA timezones may require the optional `tzdata` package on Windows; Karachi and UTC have built-in fallbacks.

## Demo accounts

| Role | Sunrise Academy | Cedar School |
|---|---|---|
| School admin | admin1 | admin2 |
| Teacher | teacher1 | teacher2 |
| Student | student1 | student2 |
| Parent | parent1 | parent2 |

All seed accounts use `DemoOnly123!`. Sunrise enables attendance, marks and assignments; Cedar enables attendance only. These are deliberately shared, insecure demo credentials and must never be used in production.

## Try the new workflows

1. Sign in as `admin1`. Under School setup, edit the fictional school name, timezone and currency.
2. Add a campus and a section. Assign the existing teacher to that section (this replaces the previous assignment).
3. Use Student onboarding to add a student or download the CSV template. Paste CSV text from `sample-roster.csv` into the import field. Preview, review validation results, then confirm. Duplicate roster codes block the entire import; there is no silent overwrite. Export the school's roster as CSV.
4. Under Guardian access, select a fictional student and enter a new username. Confirm the demo approval checkbox, generate a one-time code, and copy it. Sign out. Use the Accept a guardian invitation form to enter that code and a new password of at least 12 characters. Sign in with the new username. The administrator can revoke a pending invitation or active guardian link. An active session loses access immediately after link revocation.
5. Sign in as the teacher to record attendance, create a draft mark and explicitly publish it, or create a class assignment. The existing student account is linked to the original demo student in section 1; keep or return the teacher to section 1 for the student submission walkthrough. A student can submit a text response; the linked parent can see the authorized records and Today summary.

## Upgrade from v0.1 without losing local demo data

Stop both versions before moving or copying a database. Make a separate backup copy of the old `classupdate.db`. Extract v0.2 into a new directory. Copy the old database to the new `classupdate` folder (do not move or overwrite your backup). Start v0.2. Its tracked v2 migration creates a default campus and section for each existing school, associates existing teachers, students and assignments with that section, and creates explicit guardian links for existing parent accounts. The existing v1 records are preserved. Migration is tested on a synthetic legacy database. A failed migration is transactional; keep your backup regardless.

Rollback: stop v0.2, then restart the old application using the unchanged v1 backup. Do not point v0.1 at an upgraded database. This is backup-based rollback; there is no in-place reverse migration. To reset a demo, stop the server and rename the local database to keep a backup, then restart.

## Tests

Run `python -m unittest -v`. The included `test-results.txt` records the actual result: 9 integration tests passed. No external packages are needed. See `TESTING.md` for coverage and limitations. Optional `browser_smoke.py` requires Playwright and Chromium; it was attempted in this environment, but Chromium blocked navigation to localhost with ERR_BLOCKED_BY_ADMINISTRATOR. No browser or mobile visual verification is claimed. The application HTTP tests exercised the running local server directly.

## Architecture and remaining launch gates

- Current stack: Python standard-library HTTP server and SQLite, using scoped queries, tenant references/triggers, transaction-scoped writes, expiring in-memory sessions, salted password hashes and CSRF tokens. This is not a PostgreSQL RLS implementation. No PostgreSQL service or existing production repository was available.
- CSV import currently uses paste-and-preview, not file upload. Maximum 500 rows, case-sensitive unique roster codes per school. Imported students are records, not login accounts. Teachers are existing seeded accounts; class assignment is replacement of one class, not a complete subject/staff onboarding workflow.
- Guardian invitations use an administrator-attested external check; the app does not independently verify phone/email or deliver messages. New guardian accounts get one child link through an invitation; no sibling-link management or multi-school account switching yet. No MFA or recovery flow.
- Class scoping is based on current section membership, not historical enrollment or subject assignments. The Today summary uses current stored records; no scheduled digest, confirmed register or absence notification yet. Assignments are text-only without files, review, late flags or resubmissions. Draft/published marks work; no complete exam/term reports, grading scales, missing-mark statuses or correction reasons.
- No QR attendance, student fee collection, subscription billing, payments, messaging adapters, Urdu/RTL, production deployment, file storage, full accessibility audit or independent security review yet. The local server lacks production protections including TLS, hardened authentication, login rate limits, centralized session storage, database RLS and automated backups/restore drills. Audit events are basic, not tamper-proof. No legal or security compliance claim.

Next exact development step: establish PostgreSQL migrations and tenant policies plus established authentication; then finish subject/enrollment/staff onboarding, confirmation and audit workflows, private assignment uploads and digests before Milestone B. Keep all existing integration tests and add production-stack isolation tests.
