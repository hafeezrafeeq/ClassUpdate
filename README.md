# ClassUpdate v0.4.1

This private release adds a school storefront, ChatGPT account sign-in with a mandatory authenticator, sandbox subscriptions, independent workspaces, school setup and guardian reports. Use fictional records only. The hosted release is restricted to the owner. The public-facing homepage is available within that restriction. No real payment, school invitation, email or WhatsApp message leaves the application.

## Homepage motion

The homepage uses Locomotive Scroll for wheel smoothing and layered movement, GSAP for the headline, school, cards and section entrances, and Motion for the role preview and plan interval switches. Use **Features** to switch from admin to teacher or parent, then **Pricing** to compare annual and monthly prices. The controls update immediately. Touch gestures use native scrolling.

The homepage skips the optional animation bundle when the device requests reduced motion. Account and school pages stay outside the animation setup. The libraries are served from the same site. The checked-in bundle, versions and rebuild instructions are in vendor/animation.

## Start locally

Use Node.js 22.13 or newer. Unzip ClassUpdate-v0.4.1.zip, then run these commands from the directory containing the extracted folder.

```sh
cd classupdate
npm start
```

Open [ClassUpdate](http://127.0.0.1:8000/) and choose **Explore demo** for a populated school or **View plans** to create an empty school. No dependency installation is required. Stop with Ctrl+C. The development server builds the Worker at startup and reads HOST and PORT from the environment. Keep this server on loopback.

The local server always supplies the fictional identity owner@example.test. All browser profiles share that local buyer account. Each profile has its own demo schools. The local authenticator check is real, so keep the test codes separate from personal accounts. Use the hosted link for your actual account. The local database and encryption key are in .local/ and excluded from the source bundle.

## School owner walkthrough

1. Open **Sign in**. On the private site the platform authenticates your ChatGPT account first. ClassUpdate uses its stable site-specific identity and supplied email. There is no additional email or SMS verification service.
2. Choose **Set up authenticator**. Scan the QR code in your authenticator app or type the setup key directly into that app. Enter its six-digit code in ClassUpdate. Store all six recovery codes privately before choosing **I’ve saved my codes**. Each code can be used once after account sign-in. Never send these values to support or paste them into chat.
3. Choose **Add a school** or return to **View plans**. Select the billing period and buy a plan. Enter a fictional school name and review the sample total. Choose **Successful payment** for instant setup. **Failed payment** leaves the order unpaid. **Verified payment with delayed setup** lets you resume from **My workspaces** without a second charge. **View invoice** opens a printable sandbox invoice on an active order.
4. Save the school profile with a name, colour, first class and section, comma-separated subjects, currency, timezone and dashboard widgets. The subscription is always priced in PKR. The school currency affects student invoices and locks after the first invoice.
5. In **School setup**, add sections and campuses, then use **Import CSV**. Preview and commit two-column CSV such as the example below. **Invite member** assigns a teacher to a section and subject, a campus administrator to a campus or an approved guardian or student to a roster entry. The recipient needs the matching ChatGPT email, their own verification and site access. An invitation cannot grant site access on its own. In this owner-only preview, use the demo or automated fixtures to try the other roles.
6. Invitation codes expire after 24 hours. The recipient enters their code under **Join a school**. Choose **Revoke access** to cancel an invitation or membership. No invitation emails are sent. **My workspaces** lists only active memberships and the buyer's own orders. Reopen a workspace if another tab switches schools.
7. Choose **My workspaces → Sign out** to end the session. Future sign-ins require a new authenticator code or unused recovery code.

```csv
roster_code,name
A001,Sample Student
A002,Practice Student
```

## Pricing and payment adapter

| Sandbox plan | PKR per month | Students | Staff including owner | Campuses | Messages per month |
|---|---:|---:|---:|---:|---:|
| Starter | 3,500 | 250 | 15 | 1 | 0 |
| Growth | 7,500 | 750 | 50 | 1 | 1,500 |
| Multi-Campus | 15,000 | 2,000 | 150 | 5 | 5,000 |

All plans include attendance, assignments and reports. Growth and Multi-Campus include QR attendance, student fees and simulated WhatsApp. Annual plans use ten monthly prices. Extra messages pause at the allowance. This release records a single sample purchase. There is no recurring charge, renewal, proration or automatic suspension.

Edit schoolPlans and increment planVersion in src/purchases.js when changing the sample catalog. Use integer minor units. Include attendance with QR. Keep the annual display and quote calculation aligned, update the FAQ, and rerun the tests. Existing purchases retain their accepted prices. The fictional operator catalog is separate.

The browser chooses a test outcome. The sandbox creates its own reference, amount and currency on the server. An active school requires a verified order. Each request key belongs to one buyer. Each school, membership and payment reference has a database uniqueness constraint. A delayed order keeps its reference until provisioning succeeds.

Before live billing, confirm merchant eligibility and supported payment types with a provider. Replace the outcome selector with a provider checkout. Reconcile signed server events against the buyer, order, current status, currency and amount. Store unique provider event IDs and reconcile uncertain payments before fulfillment. Add renewal, change, grace, suspension, cancellation, tax and refund rules and rehearse reconciliation with the selected provider before enabling charges.

## Daily WhatsApp sandbox

For an immediate walkthrough, use **Explore demo** at Sunrise Academy.

1. In the parent portal, open **WhatsApp**, tick consent and save the preference.
2. Use **Switch demo role → Admin → Change workspace**. In **WhatsApp** select the language, school days, send time, holidays and no-update rule. Enable simulated delivery and save.
3. Choose **Run sandbox**. The manual run ignores the clock and calendar. For a failed message choose **Retry**. For a submitted message choose **Simulate delivery** to acknowledge the pending callback. Filter by status in the delivery log.
4. Switch back to Parent and open **WhatsApp → Sandbox inbox → Open daily report**. The report uses records visible to that guardian. The notification itself contains no marks or fees. Test opt-out by clearing the consent checkbox. A repeat run on the same school date skips existing entries.

The local Node process checks active purchased workspaces every minute while it runs. The hosted preview has a scheduled Worker handler but no attached periodic trigger. Use **Run sandbox** there. Demo schools run manually. The scheduler checks each school’s timezone and calendar and rechecks the current recipient relationship and consent during dispatch. Scheduled submissions wait for a simulated callback. A school, child, recipient and date identify one update. A report link requires current school access and a matching recipient. Neither a demo cookie nor the link grants private membership.

A live integration needs a durable scheduler, per-school sender onboarding, approved templates, verified phone numbers, consent records, authenticated provider callbacks, cost controls and retry reconciliation. Replace sandboxDispatch with a durable outbox and a provider adapter. Validate provider receipts and distinguish submission, delivery, failure and unknown outcomes. Route each receipt by sender and school. Do not enable sending until provider setup, privacy review and owner approval are complete.

## Account and storage design

The hosted Worker relies on the trusted Sites account gateway. Never serve the Worker directly behind a gateway that accepts caller-supplied identity headers. Do not use the Node adapter as an authentication gateway. MFA is required for every private account, including administrators. A challenge expires in ten minutes. A verified, identity-bound session expires in eight hours. Five invalid attempts pause verification for five minutes. Authenticator seeds are encrypted using AES-GCM. The application stores digests of recovery codes, invitations and session proofs.

Private workspaces use named memberships. The separate demo at /demo has a seven-day browser cookie and lets visitors switch between fictional roles. Both implementations use the same Worker and filtered school records. Updates use optimistic revisions. Small school datasets are stored in versioned JSON snapshots with separate account, order, membership, invite and attachment tables. This model has limited write throughput and record size. Plan limits are sample billing rules, with no capacity guarantee.

The retained v0.2 Python project is in reference/v02. Its data is separate. The new migrations preserve the v0.3 demo tables. No one is automatically promoted from a demo role to a paid workspace.

## Fictional demo walkthrough

1. Select **Switch demo role → Admin → Change workspace** at Sunrise. Use **School setup** to name the school, set its IANA timezone, create a campus and section, and assign the seeded teacher. Changing an assignment updates existing role permissions immediately.
2. Under **Import CSV**, select the section and upload or paste CSV with header `roster_code,name`. Preview all rows, fix flagged duplicates and commit. A preview expires after ten minutes. Use **Export CSV** for the current roster. **Historical records** exports confirmed attendance and published marks even after those modules are switched off.
3. **Invite guardian** links a named fictional guardian to one student after admin approval. Use the invitation from the role chooser in the same browser. Invitations expire after 24 hours, work once and can be revoked. This simulates an approved contact. The demo does not verify an email address or phone number.
4. In **Subscription**, review the sample monthly line items, dependencies and total, then confirm the sandbox selection. QR requires Attendance. A school subscription has a SUB- series. A student challan has an F- series. A successful student payment has an R- receipt. Subscription changes affect access immediately, with zero proration in this demo. Historical academic records stay in the admin export.
5. **Operator** can adjust sample prices for the selected school. Each change increments its catalog version. Previous subscription invoices retain the prices and total that were accepted. Operator views have no student roster, marks or submissions.

### Demo roles

| Role | Try this |
|---|---|
| Parent | Switch between Zoya and Omar. Compare due assignments, attendance and published marks. Open a fee challan or mark a notice as read. Recent activity → View all opens the digest grouped by date. Enable email simulation and queue a generic in-app sandbox message. A repeated send with no changes does nothing. |
| Teacher | Confirm a complete section register. Corrections to confirmed attendance require a reason. Enter class marks by keyboard, or save one assessment as a draft and publish it later. Use a reason for a published score correction. Create assignments, review submissions and post notices. |
| Student | Open an assignment to submit text or a PDF/JPEG/PNG up to 256 KB. A receipt records the server time. Revisions preserve prior work. Use the supplied practice PDF for a full authorized download. Other type-valid files enter quarantine until a real scanner is integrated. |
| Campus admin | Work with students in sections in the administrator’s assigned campus. The seed account is assigned to Main campus. |
| School admin | Import students, approve and revoke guardian links, configure modules and export school records. |
| Finance | Issue a dated student challan, simulate a failed payment, then record a partial or full successful payment. Failure leaves the balance open. Reusing a successful payment reference returns its original receipt. |
| Platform operator | Inspect demo service status and edit sample prices. |

Sunrise initially enables all five modules. Cedar initially enables attendance only. The operator, admin, campus admin, finance, teacher, student and parent roles are selectable at either fictional school. Account switching is an explicit demonstration feature, available to the preview owner within that browser's workspace.

### Demo QR, files and messaging

A teacher opens Attendance and generates a five-minute QR for one section and school date. The QR contains an opaque session token in a URL fragment. Use **Try as student** to exercise the scan in the same demo space. A matching student can scan once per dated register. Later scans return the existing result. Rotating the code, confirming the register or expiry invalidates the old code. Switch back to the teacher, open the register and refresh to see the names awaiting review. The manual register is available without a phone. Cross-device sign-in and proof of physical presence are outside this demo.

Attachment bytes are stored in a separate, tenant-keyed table. A download checks the current assignment entitlement, current role, visible submission, tenant and scanning decision. The sandbox scanner approves only the exact supplied practice PDF. All other accepted bytes remain quarantined. Do not use real student files. No provider secret, merchant account or email address is required. An email simulation writes generic text to the local outbox only. SMS, WhatsApp and live email are unconfigured.

## Verification

```sh
npm test
node scripts/read-smoke.mjs
npm run build
npm run validate
cd reference/v02
python3 -m unittest -q
```

The animation update passed 30 Node tests on Node 24, including bundle availability and reduced-motion behavior. The prior release also passed nine retained Python tests. Coverage includes fresh and repeated authenticator use, single-use recovery, timeouts, concurrent verification, school isolation, failed and delayed provisioning, revocation, role-specific school workflows, calendar exclusions, delivery receipts, roster import, attachments, QR, fees and SQLite restore. The account fixtures use synthetic identities and generated test factors.

A local smoke test targeted 500 successful reads in 25 batches across 20 independent synthetic demo sessions. One in-memory run completed all 500 reads in 253 ms with a 10.3 ms 95th percentile per handler call. It omits hosted storage, networking, realistic datasets and concurrent school edits. Desktop and simulated 390 × 844 mobile layouts were checked in the browser. Browser checks included the pricing-to-setup screen and consent through delivery to two separate child reports. Hosted personal enrollment, live callbacks and real devices remain unverified.

## Deployment, backup and rollback

Deploy the generated ESM from dist/server with the manifest and tracked drizzle migrations 0001 through 0004 in sequence. Use a separate owner-restricted staging project with its own DB binding and site identity. Configure CU_MFA_KEY in the hosted secret manager as 32 random bytes in standard base64, unique per environment. Keep the key stable across deployments. Migrating the key requires re-encrypting enrolled factors. Exclude runtime databases, secret values and uploads from every source archive.

For local backups, stop the process, copy the whole .local/ directory into protected storage, and retain the corresponding source version. Restore the copy into an isolated directory with that same version. Run integrity checks and verify school boundaries before resuming work. The automated SQLite restore test uses a separate file-backed database and VACUUM INTO.

Before a hosted rollout, make a restorable database backup and test a restore in a separate restricted environment. Keep the matching version of the factor key available via the secret manager. Validate all role boundaries, migration outcomes and school counts before promoting. To roll back, use the prior private version with a compatible schema. Restore its matching backup if needed. A code rollback alone leaves database changes in place.

## Remaining launch work

Keep real student data, commercial access, public publishing and live integrations disabled. Before launch, define school retention, archival and deletion windows, access review, account recovery, incident response, consent evidence and audited support approvals. On a suspected incident, pause sending, restrict affected memberships, preserve audit evidence, reconcile provider activity and validate a clean recovery before restoring access.

Remaining product work includes complete term histories, grading scales, report formats, multiple guardian links per private account, a full subscription lifecycle, direct student notifications, real school sender connections, private object storage and malware scanning. Large imports, exports and delivery need durable jobs. Complete Urdu coverage, device and assistive technology checks, independent isolation review, hosted load and restore tests and operational monitoring are pending.
