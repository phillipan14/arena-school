# Private service: Lux winter questionnaire, Lux bootcamp resources and ISB winter registrations

This Vercel project (`arena-lux-private-service`) holds two private flows and the bootcamp resources. Each private flow has its own password, session secret and cookie, so access to one never opens the other: the Lux results may be shared with the partner, the ISB registrations are for the Arena team only. Both use `lib/session-auth.js`.

## Lux winter questionnaire

The survey and password-protected results UI live under `/zero-to-launch/lux-scholar/` on arenaschool.org. The main site's two API rewrites route to this separate Vercel project (`arena-lux-private-service`). Deploy changes to this directory with `vercel deploy --prod --cwd services/lux-api`; this project is not connected to GitHub auto-deployment.

Student answers are saved as separate JSON records in a **private** Vercel Blob store before submission succeeds. They are never committed to Git, served as static files, or included in build logs. Slack notifications are secondary. The results API requires an eight-hour signed, HttpOnly, Secure session cookie; both API and page responses exclude caching/indexing. All answer text is rendered using textContent, including names. CSV exports escape spreadsheet formula prefixes.

Production environment variables:

- `LUX_BLOB_READ_WRITE_TOKEN`: private store access, also used by the digest workflow.
- `LUX_RESULTS_PASSWORD_HASH`: `salt:scrypt(password, salt, 32).hex`.
- `LUX_SESSION_SECRET`: random server-side signing secret; rotate with the password to invalidate existing sessions.
- `ARENA_SLACK_BOT_TOKEN`: optional notification delivery using the existing enrollment channel.

The GitHub workflow `lux-digest.yml` runs daily at 09:00 UTC and sends every third day measured from 2026-11-25. It reads private records at runtime and DMs the configured recipient through JJOps. It requires the storage secret above plus `JJOPS_SLACK_BOT_TOKEN` and `JJOPS_USER_ID` as GitHub Actions secrets. No data is saved in artifacts or logs. GitHub scheduled tasks can be delayed and, in public repositories, disabled after 60 days of repository inactivity. Disable the workflow when reporting is no longer needed.

`npm run test:lux` at the repository root covers access control, session expiry, language switching, skip logic, selection limits, safe answer rendering, and digest cadence. Verify both API rewrites after deployment. Never put a password, storage credential, or student answer in a public source file.

Counts are submissions and distinct self-reported names, not verified unique students. Nonrespondent tracking requires a cohort roster. The results page exports all records for offline comparison.

## Lux bootcamp resources

`/zero-to-launch/lux-scholar/resources` lists the handouts by day. `GET /api/lux-resources` reads them from their own private Blob store (`LUX_RESOURCES_READ_WRITE_TOKEN`, store `arena-lux-resources`). A locked day returns only its titles: no page, text or link leaves the server, and if the open/locked state can't be read, nothing opens. Guides and slides are shown as page images, never as a PDF, in Chinese or English to match the page's toggle. A day's slides open separately (`open 2 slides`) and aren't listed until then. That makes copying harder, not impossible: anyone can still take a screenshot.

Open or lock a day with `node tools/lux-resources.js open 2` or `lock 2` (no deploy needed). To open one guide before the rest of its day, name it: `open interview-guide`. Locking the day locks it again. Check with `status`, upload with `publish DIR`. The handouts and the script that makes the page images are private and must never be committed here. Tests: `npm run test:lux`.

## ISB winter 2027 registrations

Families register for AI Fundamentals for Students @ International School of Beijing (Jan 5 to 8, 2027) at the unlisted page `/events/isb-winter-2027/register` (linked only from the registration email; `?lang=en|zh`, `?ref=ISB-XXXX#pay` reopens the pay step, with the generic note pattern since the name is not in the link, and `#group` reopens step 3, joining the parent WeChat group from `/pay/wechat-group-qr.png`, or by adding Jing Jing on WeChat while that file is missing). Parents put `ISB-[child's name]-1` in the deposit's payment note and `ISB-[child's name]-2` in the balance's (name trimmed, inner spaces collapsed); the reference is only the record key. The team matches payments by those notes at `/events/isb-winter-2027/registrations`, which shows the expected notes per registration.

- `POST /api/isb-register` validates the form, then saves the registration to the private Blob store under `isb-winter-2027/registrations/<REF>.json` (never overwritten) **before** returning the reference. References are `ISB-` plus four characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (no 0/O/1/I), unique by construction (`allowOverwrite: false`, then a fresh draw). A retried submission with the same `submissionId` returns the same reference. Only after the save: a Slack post to #p-isb (reference, parent name, grade, school; never the student name or contact details) and a bilingual confirmation email to the parent through Resend with the amounts, the deadline, the payment note pattern (never the child's name), the reference for questions, and a link back to the pay step. Neither can fail a saved registration.
- `GET/POST /api/isb-registrations`: sign in, sign out, list (signed-in only), and status updates (`registered` → `deposit` → `paid`). Statuses live in `isb-winter-2027/status/<REF>.json` with their history and are written with ETag conditions, so two people updating at once get a conflict instead of a silent overwrite; the registration itself is never rewritten.
- Children's names: never in Git, logs, Slack or static files; rendered with textContent; CSV exports escape formula prefixes.

Production environment variables (in addition to the Lux ones):

- `ISB_ADMIN_PASSWORD_HASH`: `salt:scrypt(password, salt, 32).hex`, a different password from the Lux results.
- `ISB_SESSION_SECRET`: a different random secret from `LUX_SESSION_SECRET`.
- `RESEND_API_KEY` and `RESEND_FROM` (for example `Arena School <notes@arenaschool.org>`): the parent confirmation email. Without them registrations still work, and the pay page simply does not say an email was sent.
- `ISB_BLOB_READ_WRITE_TOKEN`: the private Blob store `arena-isb-winter-2027`, kept apart from the Lux store (connected to production since 2026-12-07). If it were missing, the code would fall back to `LUX_BLOB_READ_WRITE_TOKEN` under its own prefix; don't rely on that.
- Optional: `ISB_SLACK_CHANNEL` (defaults to #p-isb, `C0C4U3NS4TB`; the `arena_ops` bot behind `ARENA_SLACK_BOT_TOKEN` is a member).

Make a hash: `node -e "const c=require('crypto'),s=c.randomBytes(16).toString('hex');console.log(s+':'+c.scryptSync(process.argv[1],s,32).toString('hex'))" 'the-password'`. Make a secret: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

`npm run test:isb` (or `npm run test:private` for both flows) covers references, storage-first saving, notification failures, the drop-off and pick-up rule, session separation from Lux, status conflicts, and safe rendering.
