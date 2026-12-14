# Verification record

## Automated HTTP and database integration tests

Run `python -m unittest -v` in the source folder. Nine test methods passed in the supplied environment, covering:

- Existing v0.1 roster and teacher/student/parent flows, CSRF rejection, disabled modules, duplicate submissions and cross-school boundaries.
- Campus and section creation; class-specific student/assignment access; immediate teacher reassignment; foreign-school teacher rejection.
- CSV preview before commit, duplicate rows, duplicate existing codes, replayed preview token, cross-tenant preview/commit and export denial.
- Guardian approval required, invite acceptance, replay prevention, expiry, revocation, cross-tenant invite rejection and loss of access after guardian link revocation.
- Concurrent acceptance of one invitation: one success, one denial and exactly one guardian link.
- Draft mark publication and disabled-module denial.
- Session expiry; database checks for invalid section and teacher membership.
- Upgrade of a synthetic v1 database without losing its attendance record; repeated initialization remains safe.

The tests use fresh temporary fictional databases. These are functional and targeted security tests, not a full penetration test or production assurance.

## Browser smoke test

`browser_smoke.py` is optional and checks actual browser login/logout, role dashboard and page width at 1440x900 and 390x844. It was attempted using the installed system Chromium. The environment blocked the initial localhost navigation (`net::ERR_BLOCKED_BY_ADMINISTRATOR`); no browser test assertions could run. `browser-results.txt` preserves the actual failure. Run locally with Playwright and Chromium installed; optional `CLASSUPDATE_CHROMIUM` points to an installed Chromium executable. Do not disable organizational security controls to run this check.

## Remaining test gaps

Real mobile layout and accessibility, keyboard and screen reader testing, localization, performance, production PostgreSQL policies, authentication recovery/MFA, private files, messaging, QR, finance/billing, backup restore and production deployment all remain unverified or unimplemented.
