# Decision log

Dated record of significant decisions and the reasoning. Newest at the bottom.
Add an entry whenever a choice would make a future reader ask "why is it like this?"

## 2026-07-21 — Leave WordPress entirely (the founding decision)
Sage's read: WordPress's "non-technical people edit their own site" promise failed at
CfA — only Sage and Vern (departing) ever touched it. Thesis: if people edit by
talking to an AI, participation goes up. That kills WordPress's reason to exist here:
content moves to git (Markdown/JSON), an AI session or email becomes the editor, a
static generator renders. Git also gives CfA's draft-and-stage governance for free
(branch = draft, preview = stage, merge = publish, revert = undo).

## 2026-07-21 — The audit: the site is ~30 real pages, not ~700 objects
Full inventory via WP REST: 349 published pages + 103 drafts + 273 posts + 52 events +
Ultimate Member. Sage confirmed Events Calendar and UM groups are UNUSED. The real nav
(from Sage) is ~30 designed pages; the rest is test/copy/orphan sediment. Notable: the
73-page WHS cluster is a course catalog with ZERO inbound links (Google-indexed
orphans — Sage, who works in that program, had never seen them). 68% of the 2,650
media-library images are referenced by no page.

## 2026-07-21 — Collapse the WHS catalog: 73 pages → courses.json
44 course pages (+ dupes) became one data file of 45 course records + one template.
Adding a course = adding a row. Same collapse pattern applies to any future
catalog-shaped content.

## 2026-07-21 — faculty.json and the "no tags = archived" rule
The old site's faculty page was an Elementor EAEL filterable gallery; filter buttons =
program tags. Sage's actual practice: removing all of someone's tags "keeps them in
the database but inactive." Encoded as `active: programs.length > 0`; archived people
are never deleted. Two misspelled ghost tags fixed during extraction. "Program
Directors" is a faculty tag, not a page.

## 2026-07-21 — Extraction method: WP REST content.rendered → Markdown
Elementor's rendered output IS in the REST `content.rendered` field on this site, so
no front-end scraping or Elementor-meta parsing was needed — strip the div soup to
Markdown. Gotchas: AIOS blocks the default python User-Agent (send a browser UA);
bulk page requests time out (fetch per-ID, skip-on-fail); one page (dead UM "Groups",
id 32946) 500s server-side. Full pipeline + 621-file archive: monorepo
`site-rebuild/`.

## 2026-07-21 — Stack: Astro + Render, repo = CMS
Astro for content-first static rendering; Render because SageRock already holds an
API key (service created programmatically), free static hosting, auto-deploy, and
**per-PR preview URLs** — which map 1:1 onto CfA's draft-and-stage governance.
Hosting cost ≈ $0 vs. WP hosting + NitroPack + security stack. Repo public (content
is already public); named `cfa-website` because an unrelated 2024 `CfA-Site` repo
exists. All 170 referenced images downloaded into the repo — zero runtime dependency
on the old server.

## 2026-07-21 — Design: "Notebook & Blackboard"
Deliberately not the AI-default warm-cream-serif. Light = oat paper / pine-viridian /
goldenrod; dark = literal Waldorf chalkboard (slate-green, chalk-luminous). Native
serif stack (Iowan/Palatino) — the anthroposophy book world, with no webfont risk.
Lemniscate (form-drawing figure) as the mark.

## 2026-07-21 — Forms: keep Authorize.Net, drop Gravity Forms (plan only)
Milan prefers Authorize.Net — which is a gateway API, not a WordPress feature, so
leaving WP doesn't disturb it. Plan (monorepo `site-rebuild/FORMS-PLAN.md`): Astro
form → Supabase edge function (server-side pricing, Accept.js tokenization) →
Authorize.Net. Grounded in live GF form #116's real requirements (US/CAD pricing,
deposit vs full, 10-check plans, discount codes, 3% card fee, courses-first).
Deferred; target Renewal 2027.

## 2026-07-22 — The email doorbell (Tier 1 of "others can edit")
Email sage+cfaedit@sagerock.com → headless-Claude cycle (doorbell/AGENT.md) makes the
edit on a `doorbell/*` branch → PR → Render preview → replies with link → merges ONLY
on an explicit YES reply. Chosen over a chat-box product (Tier 2) as first step:
email is where CfA staff already live, and it reuses SageRock's watcher patterns.
Sage explicitly approved creating the autonomous agent ("rolling back is never an
issue"). No cron yet — attended cycles during the pilot. First real ring correctly
DECLINED an out-of-scope template request — the guardrails' first live test passed.

## 2026-07-22 — Per-sender scopes + the anti-self-modification ceiling
`senders.json`: each sender gets glob-scoped edit rights and an approve flag.
Policy (Sage): program directors self-approve within their own pages; Milan and Sage
get full scope. Live roster: sage@ (both addresses), milan@ = everything; karine@ =
Kairos; karen@ = Mentor Training + Leadership Development; deborah@ = Explorations;
david@ = WHS + Starlight + courses.json; elsy@ staged. Hard ceiling for everyone:
the doorbell can never edit `doorbell/**` or infra — no email may grant email-editing
power. Enabled ≠ invited: CfA folks don't know the address exists yet.

## 2026-07-22 — CTAs + first-party tracking (the owned-data loop)
Header "Request Info" CTA → `/contact` (real form) → Supabase → `/thank-you`; leads AND
analytics land in the SAME database, so CfA owns both their leads and their traffic data
(vs. scattering across a form vendor + Google Analytics they don't understand).
- **Backend:** Supabase project `dplaqxqnczmnxkuccsph` (existing SageRock "ai-engagement-hub",
  reused to avoid a $10/mo new project for a PoC). Tables `public.cfa_contact_submissions`
  and `public.cfa_page_events` (RLS on, no policies — only the service-role edge functions
  touch them). Edge functions `cfa-contact` and `cfa-track`, both `verify_jwt=false` and
  public (no key shipped to the browser; validated server-side). Endpoint base in
  `src/data/site.js`.
- **Analytics:** first-party beacon (`src/components/Analytics.astro`) — pageviews, CTA
  clicks (`[data-track]`), form_start/submit. No cookies, no third parties, no IP stored;
  a random sessionStorage id groups a visit. No consent banner needed.
- **Spam:** honeypot `company` field; server drops silently.
- **Not built yet:** email notification to CfA on new lead (store-only for now), and an
  admin/reporting view. Production → dedicated Supabase project ($10/mo) for true isolation.
- Gotcha fixed: a 204 response must have a `null` body, not `""` (else the edge function
  500s after a successful insert).

## 2026-07-22 — Move leads into the Email Marketing Tool (leads = real CfA contacts)
Sage: "put the leads in the email tool — we have a ton of CfA leads in there already."
Backend moved from the borrowed ai-engagement-hub to the **Email Marketing Tool** Supabase
(`ckloewflialohuvixmvd`), where CfA is a real client (id `22500cd6-…`; 6,101 live contacts,
13,090 in `cfa_consolidated_people`).
- **Website leads now upsert into the live `contacts` table** via `public.cfa_website_lead()`
  — a SECURITY DEFINER fn that only ever writes CfA's client_id, deduped on the existing
  unique index `(email, client_id)`, and is **non-destructive**: fills blank names, keeps the
  existing `source_code`, MERGES tags, latest message wins. New leads get `source_code='website'`
  + tags `['website-inquiry', <program>]`; phone/message/program go in `intake_data`/`intake_summary`.
- CfA runs **opt-out** (Sage: "no opt-in stuff, just unsubscribes; everybody's opting in") — so
  website leads become full contacts like everyone else, just tagged. Purchase history
  (`total_spent`/`order_count`) auto-attaches via the existing WooCommerce sync (email-deduped).
- `cfa-contact` + `cfa-track` redeployed to this project; `cfa_page_events` table recreated here;
  frontend `FN` base repointed (`src/data/site.js`). ai-engagement-hub cfa_ tables dropped;
  its old functions are orphaned/unused (couldn't delete via MCP).
- **Gotcha:** a SECURITY DEFINER fn with `set search_path=public` broke the contacts
  unsubscribe-token trigger (uses `extensions.gen_random_bytes`); fix = `search_path=public, extensions`.
- **Action for Sage:** move the `SENDGRID_API_KEY` secret to THIS project (it's on the old one) to
  re-enable notification email. Leads still save without it (service role); only email is dormant.
- Security: enabled RLS on 4 exposed Cvent tables in this project (was off → anon-readable).
- Spam note: the contact endpoint is public and writes to production contacts (honeypot + email
  validation only) — add rate-limit/Turnstile before real launch; junk is filterable by source_code='website'.

## 2026-07-22 — Analytics/leads dashboard (/dashboard)
One-screen owned-analytics view — the thing CfA needs but Google Analytics never gave them
(they don't understand GA). Summary tiles (pageviews / visits / CTA clicks / leads + a
visit→lead rate), a 30-day daily-traffic bar chart (single brand-green series, hover tooltips),
top pages, and recent leads. Data via `public.cfa_dashboard_stats()` (jsonb, one call) behind a
token-gated `cfa-stats` edge function; **lead emails are masked server-side** before leaving.
Page is `noindex` + unlinked; the token lives only in the URL hash (viewer supplies it, never
baked into the built page). PoC token is a constant in the cfa-stats function (rotate by
redeploy); productionize with a per-user login. URL: `/dashboard#<token>`.

## 2026-07-22 — Referral / traffic-source tracking (ad attribution)
"Where do people come from?" The beacon already recorded `referrer`; now it also captures
UTM tags and stores a **first-touch source** per visit (sessionStorage), attached to any lead
that visit. `public.cfa_source_of()` classifies referrer/utm → Google / Facebook / LinkedIn /
Bing / Newsletter / Direct / Other. Dashboard shows a "Where visitors come from" panel + each
lead's source. Lead attribution persists in `contacts.utm_params` + `intake_data.source`.
Closes the SageRock-marketing loop: tag ad links with `?utm_source=linkedin` and leads trace
to the channel. Demo data seeded (110 pageviews across sources, 9 CTA, 3 leads — all
@example.com / session_id `demo-%`, clearable). Seed gotcha: `random()` in a non-correlated
`lateral` evaluates ONCE — use `id % N` into a weighted array for per-row variety.

## 2026-07-22 — Bring the blog in-house (/news section)
The About/Goetheanum "News & Views" and "Read All" linked back to WordPress; the content
(273 posts, incl. the Center & Periphery newsletters) was already in the archive. Imported all
273 as a `posts` collection with real publish dates (re-fetched from WP `date`), cleaned bodies,
and 414 local images (35 MB). Routes: `/news` + `/news/page/[page]` (paginated, 24/pg) for the
index, `/news/[slug]` for posts — kept on separate path segments to avoid the `[slug]`↔`[...page]`
Astro route collision. Added News to nav. Restored newsletter TOCs: empty extraction links
`[](wp-url)` relabeled from the target post's title; 1,392 cross-post links localized to
`/news/<slug>`, 59 dead empties dropped — blog is now internally self-contained. 23 images
failed to localize (still hotlink WP). Reusable prep in scratchpad prep_news.py.

## 2026-07-23 — Trusted doorbell edits publish directly to main
Sage found the preview → YES → merge round trip too frustrating for routine website
edits and explicitly chose WordPress-like immediacy. This supersedes the approval step
in the 2026-07-22 doorbell decision: an enabled sender's unambiguous, in-scope email is
itself authorization to publish. The agent builds first, creates one attributed commit,
pushes it directly to `main`, and emails a precise confirmation. Git history is the
rollback mechanism; a clear UNDO reply reverts that request's commit. Unauthorized,
out-of-scope, ambiguous, conflicting, or build-breaking requests never publish. The
anti-self-modification ceiling remains absolute: email can never edit `doorbell/**`,
sender permissions, or infrastructure. The current runner is still machine-local; moving
the same policy into an always-on hosted worker is a separate implementation step.

## 2026-07-23 — Host the doorbell on Ask via SendGrid, pilot in dry-run
The local Gmail poller is retired. `cfa-site@ask.sagerock.com` now uses the existing
SendGrid Inbound Parse → Railway Ask pipeline, so incoming mail triggers work immediately
without Sage's computer. A durable Postgres queue hands requests to a separate worker using
`openai/gpt-5.6-sol` at high reasoning. Runtime sender scopes live in Ask's encrypted mailbox
configuration, not in the editable target repository. The initial pilot authorizes only
`sage@sagerock.com`, has no GitHub write credential, and requires both mailbox `mode=live`
and `CFA_SITE_PUBLISH_ENABLED=true` before publishing is possible. Dry-run still clones the
real public repo, produces the smallest edit, deterministically checks scopes/protected paths,
preserves the PoC banner and noindex, runs the full Astro build, and emails the result. After
attended tests pass, live activation will implement the direct-to-main policy above.
Before the first external test, Milan was also added with full dry-run scope so he can try
the workflow safely; no publishing capability was added.
Later that day, Sage installed a fine-grained token restricted to `sagerock/cfa-website`.
The two publish gates remain off. This personal token is appropriate for the pilot; the
reusable production model should use a GitHub App installed per client repository, issuing
short-lived installation tokens instead of depending on Sage's personal credential.

## 2026-07-23 — Prefer per-repository GitHub App credentials
The hosted worker now supports the reusable credential model: when an App ID and private
key are configured, it signs a short-lived App JWT, discovers the App installation from
the fixed repository, and requests a token limited to `cfa-website` and `contents: write`
for each job. The token is available only to Git subprocesses, never to Sol or the Astro
build. Partial App settings fail closed. The fine-grained personal token remains a temporary
fallback until a real App dry-run verifies clone access; it will then be removed without
changing either publish gate.
The production credential preflight subsequently verified App JWT signing, installation
discovery, token issuance, and authenticated repository access. The personal token was
then removed from the worker and the service redeployed successfully; both publish gates
remain off.

## 2026-07-23 — Activate direct publishing for the private email pilot
Sage explicitly chose WordPress-like immediacy over continuing dry-run previews: seeing a
requested edit appear on the Render site is the point of the experiment, and every change
is recoverable with a normal Git revert. The encrypted mailbox mode and independent Railway
gate are therefore enabled for Sage and Milan. Unambiguous, in-scope requests publish one
attributed commit directly to `main` only after deterministic validation and a complete
Astro build; Render auto-deploys it and the worker replies with the result. Ambiguity,
authorization failures, protected paths, stale branches, and build failures still stop.
The PoC banner and `noindex` remain mandatory because this activates editing, not public
launch approval.

## 2026-07-24 — Host moved: Render → Cloudflare Pages
Same evening as the parallel sagerock-website move, and for the same reason: SageRock's
hosting consolidated onto Cloudflare, where DNS for all client zones already lives and
where multi-person account access is free (Render charges per seat). Nothing about the
site or its editing flows changed — the doorbell and AI sessions both end in a commit to
`main`, and only the service watching that branch is different. Production URL is now
https://cfa-website-bqx.pages.dev (Cloudflare appended the `-bqx` suffix to the pages.dev
subdomain). The Render service `srv-d9g2hvflk1mc739qd9e0` is retired. Historical entries
above that say "Render" describe the host as it was at the time and are left as written.

## 2026-08-15 — Prototype a first-party learning portal with Ignite
Sage chose the direction of leaving Thinkific as well as WordPress. The pilot is an
unlinked `/learn` experience for Ignite, using the 2026–2027 seminar sequence previously
managed as Starlight Rays. It extends the existing architecture rather than introducing
another all-in-one platform: Astro renders the interface, Supabase will own authentication
and entitlements, Mux will host recordings, and the existing CfA email tool will send and
log welcomes and reminders. Git remains the CMS for public content only; student records,
Zoom links, private resources, and signing credentials never enter this public repository.
The first commit is deliberately an interface and data-contract prototype. It does not
create live access, change the public Starlight page, or migrate participants.

## 2026-08-15 — Pilot on learn.centerforanthroposophy.org
The first learning portal preview uses `learn.centerforanthroposophy.org`, attached to the
existing Cloudflare Pages proof-of-concept project. A hostname-specific redirect sends only
that subdomain's root to `/learn`; it does not change the main Pages preview or the production
WordPress hostname. This is intentionally a low-infrastructure pilot. If CfA approves the
portal for real participant use, it should receive its own Cloudflare Pages project before
the authenticated application becomes operationally independent from the public site.

## 2026-08-15 — Authenticate the Ignite pilot through shared Supabase
Sage approved moving the preview into a real one-user access test. The shared Supabase
project already holds CfA contacts and Sage's Auth account, so the pilot uses isolated
`cfa_learn_*` tables there rather than creating another database. Direct grants to browser
roles are revoked: the `cfa-learn-course` Edge Function validates each bearer token and
active enrollment before returning course fields, including any future Zoom URL. The first
manual enrollment is `sage@sagerock.com`; no other contact becomes an Auth user or learner.
Magic links use PKCE and the existing Auth redirect allow-list was merged, not replaced.

## 2026-08-15 — Correct the pilot identity to Starlight Rays
The first portal prototype incorrectly used the name Ignite for Thinkific course `3357450`.
That course is Starlight Rays 2026–2027 (product `3683719`); Ignite! Summer Residency is
a separate course (`3075585`, product `3358198`). The live pilot is therefore renamed to
Starlight Rays, and future imports and payment mappings must use source IDs rather than names.
The old `/learn/ignite` path redirects to the corrected Starlight route.

## 2026-08-18 — Full cutover to the new platform for Sept 5
Elsy decided the migration question (option a in the Sept 5 launch map): all 74 Starlight
Rays participants move to the new portal for the Sept 5 first session, and Thinkific becomes
the archive rather than parallel-running the season. The contacts-and-enrollments half of
that migration already ran on 2026-08-17 (74 Thinkific-source enrollments, batch
`starlight-thinkific-2026-08-16`, zero Auth users — identity stays just-in-time). What the
decision adds is the second half: after the seven release gates in `docs/starlight-pilot.md`
pass, bulk magic-link invitations bring the 74 into the portal. Sequencing is explicit —
**gates first, then bulk invite**; nobody outside the internal test accounts gets an
invitation while any gate is open. Thinkific itself stays untouched (live, paid enrollees)
until the Nov 10 renewal decision; roster parity for David's per-school mailing groups must
survive the cutover.

## 2026-08-18 — Waive gate 6 (sandbox payment project)
Sage decided to skip the separate non-production Supabase project that release gate 6
called for. Payment verification rests on gate 5's purpose-built $1-charge-and-void
production test instead. The accepted trade-off, stated plainly: the failure paths
(declines, gateway timeouts, charge-succeeds-but-enrollment-fails) stay code-verified
only — reviewed in the deployed cfa-register source and enforced by the database's
one-active-registration index, but never exercised end-to-end against a sandbox
gateway. Sandbox checkout remains disallowed against the shared production database;
if tuition-scale payments (25-month HS program, Oct/Nov) warrant it later, a
disposable test project can be created then.

## 2026-08-19 — Coupon codes and live registration, built for the Elsy demo
Sage decided Elsy's Aug 20 walkthrough should be a real registration on the live form,
so percent-off coupon support was designed, built, and rehearsed in one day, and
`REGISTRATION_LIVE` was turned on permanently ahead of the cancellation-language nod
(Sage's explicit call: anyone who finds the unlinked form and pays is a legitimate
enrollee). Coupons are server-authoritative (`program_coupons`, atomic claim-before-
charge); a 100% code produces a $0 registration that skips Authorize.Net entirely and
records a synthetic `comp-` transaction reference — `amount_cents` now means "amount
charged," with `discount_cents`/`coupon_code` preserving the ledger. The live rehearsal
caught four production landmines (Turnstile global shadowed by `id="turnstile"`, the
`amount_cents > 0` constraint, the unsubscribe-token trigger breaking every brand-new-
contact registration, and idempotency-key pinning) — all fixed same-day. An adversarial
cross-model review is logged in `ai-collab/2026-08-19-starlight-coupon-live-registration.md`;
its verdict: demo-ready, but the GET coupon oracle needs throttling, declines must not
burn coupon uses, and the trigger fix must be schema-qualified in the email tool's own
repo before the invitation wave. `ELSY100` (100%) expires end of Aug 20.

## 2026-08-20 — PoC banner removed; noindex stays (the Elsy walkthrough call)
During Elsy's live walkthrough, Sage directed a round of CfA-owned branding changes —
the real 2024 logo replacing the placeholder mark, the slogan ("Discover your destiny,
practice your passion.") into the header, the corrected founding year (1996, not 1981),
and removal of the Wilton/Keene location language since the programs are fully online —
and then removal of the proof-of-concept banner. That instruction, given with CfA on the
call directing the session, is the formal approval the banner rule waited for. `noindex`
remains until the WordPress→new-site domain cutover is decided, so search engines never
see two competing copies of the content. The PO Box mailing address was kept in the
footer and contact page pending explicit direction.

## 2026-08-21 — Stage the new giving page before replacing donation checkout
Torin asked Sage for an upgraded annual-appeal experience, using Free Columbia's donation
page as a reference. The rebuilt site now has a native `/donate` campaign page and a
prominent Donate header action: concise appeal copy, CfA program photography, 2024-25
participation evidence, current fund designations, recurring/check/planned-gift guidance,
and first-party CTA tracking. It deliberately does not repeat the prior appeal's match
language because the next appeal's goal, deadline, and matching terms are not confirmed.
Payment still hands off transparently to live WordPress Gravity Form 97. That form has no
supported external-prefill parameters and cannot safely be embedded or posted to from the
static Astro site. A native donation checkout therefore waits for a donation-specific,
reconciled Authorize.Net endpoint and controlled payment test rather than pretending the
registration endpoint is interchangeable. `noindex` remains unchanged.

## 2026-08-26 — One classroom with session-scoped Starlight access
Elsy asked for the three featured $19 sessions to live inside the CfA classroom rather
than arrive as bare Zoom links, with locked previews and an “Unlock Full Series” path.
The platform therefore keeps one Starlight course and adds explicit offer and enrollment
session entitlements. Rawson, Blanning, and Kaliks each grant one session; the $44 bundle
grants all three; the $420 individual and $1,220 institution offers retain all twelve.
The course endpoint removes private Zoom/resource data from locked sessions, playback and
reminder endpoints enforce the same entitlement server-side, and the classroom shows the
rest of the schedule as locked previews. A full-series purchase upgrades the existing
enrollment to all-session access. It currently charges the published $420 price; no credit
for earlier single-session purchases is automatic without CfA approving that money policy.

## 2026-08-27 — Institutional purchases become self-service rosters
Elsy asked to remove the office back-and-forth after a school buys the $1,220 Starlight
institution offer. The purchaser now receives a private, expiring roster link instead of
being treated as the single learner; they may enter or import up to 20 participants and
review first name, last name, email, title/role, and middle/high-school teacher-training
completion before submitting. Each reviewed participant receives an individual full-series
enrollment and personal sign-in email automatically. Private roster tokens are stored only
as hashes, browser links carry the raw token in the URL fragment, participant rows stay
service-role-only, and the existing staff dashboard exposes masked delivery status plus
explicit resend/retry controls. Already provisioned participants cannot be silently removed
or have their login email changed from the public roster. The checkout card now states the
20-person limit, and institutional buyers who already have personal Starlight access are
still allowed to purchase for their school.

## 2026-08-27 — Per-person dashboard viewer tokens
Sage couldn't get into `/dashboard` and Sascha (HolyOps) needs a view of leads, registrations,
and revenue. Cause: `cfa-stats` had its token hardcoded in the function (source lived only in
the deployed copy) while `cfa-registrations` read a `DASHBOARD_TOKEN` secret — two different
tokens, neither recorded. Fix: `cfa-stats` is now vendored into this repo; both functions read a
comma-separated `DASHBOARD_TOKENS` secret (one token per person, prefixed by name, so any one can
be revoked alone), falling back to the legacy `DASHBOARD_TOKEN`. Tokens are handed out directly,
never posted in the shared Slack channel; the values live in `/mnt/d/dev/.env` on Sage's machine.

## 2026-08-31 — Publish Center & Periphery first on its own subdomain
Sage chose the rebuilt site's edition-and-article reader for the Fall 2026 Center & Periphery
instead of creating another Elementor issue in WordPress. `news.centerforanthroposophy.org`
points at the existing Cloudflare Pages project, but behaves as a publication front door:
its root opens a dedicated edition archive, issue articles retain their table-of-contents
sidebar, and non-publication navigation returns to the live WordPress site. This is a scoped
section launch, not the whole-site cutover. Center & Periphery pages carry an indexable robots
directive and canonical URL for the news hostname; Pages middleware adds an HTTP `noindex`
guard on every other hostname so the Pages preview cannot compete with production. The rest
of the rebuilt site remains `noindex`.

Elsy is invited to the existing `cfa-site@ask.sagerock.com` live editor with the narrow
repository scope `src/content/posts/**`. She can create and revise Center & Periphery issue
and article Markdown, while site code, layouts, deployment configuration, program data, and
the editor's own policy remain outside her authority. Sage and Milan retain full-site scope.

## 2026-08-31 — Optimize emailed publication images into S3
Sage chose to let Elsy attach article images directly to her Ask emails, while also preventing
the oversized original uploads common in WordPress workflows. After sender authorization,
Ask accepts only JPEG, PNG, or WebP raster images; rejects animation, oversized files and
pixel counts, SVG, and arbitrary binaries; applies camera orientation; caps the long edge at
2,400 px; strips embedded metadata; and encodes WebP at a web-appropriate quality. Optimized
objects use immutable, content-derived keys under
`sagerock-email-images/center-for-anthroposophy/center-periphery/YYYY/MM/`. Only the public
URL and dimensions enter the durable job and Markdown. This keeps binaries out of Git and
does not broaden Elsy's `src/content/posts/**` repository scope.

## 2026-09-02 — Incident: every individual and session registration since 08-26 failed at enrollment
Migration `20260826170000_starlight_session_entitlements` added statements referencing
`enrollment_session_access.enrollment_id` inside `cfa_complete_registration`, whose
`returns table (contact_id, enrollment_id, user_id)` OUT parameters are PL/pgSQL variables of
the same names. Every call raised `column reference "enrollment_id" is ambiguous`, so from
2026-08-26 on, each non-institution purchase charged the card and then landed in
`enrollment_pending` with no portal access and no welcome email. Two real customers were hit
($420 on 09-01, $44 on 09-02) before it was noticed on 09-02 while starting the payment-plan
work. Institution purchases were unaffected because they complete through a different function.
Fix: `#variable_conflict use_column` (migration `20260902120000`), signature unchanged, no
function redeploy. The two registrations were completed by re-running the repaired function and
their portal welcomes sent via `cfa-learn-welcome`. Lesson recorded: the daily gate-check does
not exercise a real purchase, so a broken completion path is invisible until a customer pays.
A `registrations.status = 'enrollment_pending'` row older than a few minutes is an alarm, not a
queue.

## 2026-09-02 — Starlight Rays five-payment plan: charge installment 1 now, ARB for the rest
Sage asked for a five-payment plan on Starlight Rays. Decisions, all Sage's: individual offer
only (not institution); same $420 total as paying at once, no surcharge; and the CIM-plus-ARB
hybrid over a pure ARB subscription or manual invoicing. The hybrid keeps installment 1 on the
existing synchronous charge path (so access is still granted only after money has settled and
gate 7's double-charge protections still apply), and hands the remaining four monthly charges to
Authorize.Net's scheduler rather than building a charger and dunning engine here. Full mechanism
and operating notes in `docs/starlight-pilot.md` → Payment plans. Known gaps accepted for the
launch: no automatic access revocation on a missed installment; reconciliation (`cfa-plan-sync`)
is run by hand or by a scheduler, not by webhook; the checkout authorization sentence has not
been reviewed by CfA.

## 2026-09-02 — Percent-off coupon codes
Sage asked for 10/20/30/50% coupons alongside the plan launch. Created `STARLIGHT10`,
`STARLIGHT20`, `STARLIGHT30`, `STARLIGHT50` on the Starlight program with no expiry and no use
cap; they apply to every offer, including the plan (discount taken from the total before the
split). Cap or expire them by updating `program_coupons` when CfA decides how they are used.

## 2026-09-02 — Plan path proven live; profile built from the first charge, not the nonce
The first plan design created the Authorize.Net customer profile from the Accept.js nonce and
charged installment 1 against the profile. The first live test showed that profile charge would
be the only CVV-less charge in the system (every real approved charge has CVV matched), so the
design was changed the same afternoon: installment 1 is the same nonce charge as a one-time
purchase, and the profile is built from that transaction. Three armed production tests were
needed to prove the chain: the $1 test charge is held by the merchant fraud filter (as every $1
test since gate 5 has been, unnoticed because the harness voided and reported success), a held
transaction cannot seed a profile, and the ARB request had `order` after `profile`. The third
run at $50 ($10 first installment) created and cancelled ARB subscription 74232976 end to end.
Recorded as gate 8 in `docs/starlight-pilot.md`. The $1 harness's blind spot is now documented
and the test amount is configurable per run.

Also today, on Sage's report that 1Password would not offer to fill the billing address: form
labels now pair explicitly with inputs, the street field is `address1`, and the honeypot is a
`display:none` field with a neutral name instead of an off-screen text box named `company` —
an autofilled company name could previously have tripped the bot trap and faked a successful
registration. The Authorize.Net card lightbox is unchanged; moving card fields onto our page
(Accept.js hosted by us) would change CfA's PCI footprint and was left as a separate decision.

## 2026-09-20 — Arming a production payment test is a row, not a redeploy

Sage asked for the payment gate to be runnable without him typing a card in a browser.
Server-side tokenization turned out to work (Authorize.Net mints the same Accept.js
nonce from a plain API call), but arming did not: Edge Function secrets only reach a
running deployment on redeploy, so `REGISTRATION_TEST_MODE` could be set and the live
function would keep reporting `test_mode: false`. Verified by polling for two minutes
and then waiting four minutes idle in case a warm isolate was holding stale env.

That made every armed run cost a production deploy of the payment function — and left
test mode on until someone removed the secrets by hand. So arming moved entirely into
`payment_test_authorizations`, which was already the hashed, expiring, one-use half of
the check. The row now carries `amount_cents` too, and `authorizeProductionTest()`
resolves the presented token against it per request. `REGISTRATION_TEST_MODE`,
`REGISTRATION_TEST_TOKEN` and `REGISTRATION_TEST_AMOUNT_CENTS` are gone.

Accepted trade-off, stated plainly: the env secret used to be a second factor
alongside the row, and now the row is the whole of it. Both always required the
service-role key, so this is the same trust boundary rather than a wider one, but it
is one fewer lock. In exchange the amount gained a hard ceiling in both the function
and a database check constraint (100–10000 cents), so no row, however created, can
authorize a charge that matters, and a run disarms itself on expiry even if the
caller dies.

The runner lives at `sagerock/clients/center-for-anthroposophy/payment-gate-run.py`,
in the private monorepo rather than here, because it names the path of the test card
and this repo is public.

## 2026-09-02 — Charged-but-not-enrolled is now self-healing, and watched
Sage asked whether the system checks itself after the enrollment incident. It did not: the
incident was found by accident. Decision: an hourly `cfa-registration-heal` Edge Function
finishes any registration the gateway confirmed as paid but the site failed to enrol (same
idempotent completion routines, then the welcome), and reports what it cannot finish or what
needs a human at the gateway. Run from the desktop cron with a Cron Monitor heartbeat, like the
daily plan sync: healed/broken/needs-human → Telegram + degraded; nothing found → silent;
missed run → monitor alert. The function never retries a charge and never touches the gateway.

## 2026-09-02 — Payment plan repriced to $445; card fees built in, never itemized
Milan (with Curtis) asked for 5 × $89 = $445 so paying in full at $420 carries an incentive, and
asked who absorbs the ~3% card fee. Sage's decision: reprice the plan to $445 and build processing
into every price rather than adding a card surcharge line. Reasoning: CfA already pays the
percentage on every card charge, plan or not (the plan only adds about four extra per-transaction
fees, roughly $1.20); a higher price for the installment product is clean everywhere, while an
itemized "processing fee" runs into card-network rules and state surcharge bans and annoys
customers. Suggested to CfA separately: offer eCheck/ACH for the $1,220 institution fee, where
3% actually adds up. Data-only change to `program_offers.individual-plan`; the checkout computes
installments from the offer, so no code changed.

## 2026-09-02 — CfA approves one standard cancellation policy
Milan approved the proposed cancellation and refund policy as the standard policy for all CfA
programs on the rebuilt site. The review label was removed from `/policies/cancellation/`. A
program page with different terms still wins. Every current native Starlight offer uses the same
registration form, whose required authorization links to the policy; the registration welcome
email also includes the policy URL. Future native product checkouts should preserve both links.

## 2026-09-03 — Starlight checkout shows only the primary offers by default
Curtis asked to remove the alternate purchase options from the public registration path because
he and Sascha want payment plans, single sessions, and the three-session bundle offered through
abandoned-checkout follow-up or targeted email instead of competing at checkout. Sage confirmed
that Sascha owns this conversion decision. The default registration page now shows only the $420
individual series and $1,220 institution registration, and the public program page no longer
advertises the alternate offers. The underlying offers remain active and a targeted direct link
with `?offer=<code>` renders only that requested offer, so no payment or entitlement capability
was deleted.

## 2026-09-03 — Checkout attribution is stored with the order
Curtis asked for order and traffic tracking across the new `learn.` checkout path so HolyOps
can measure ads. GA4 and the Meta Pixel already recorded page views and successful purchases,
but campaign fields and click IDs disappeared after the browser event and could not be joined
reliably to a registration. The checkout now stores first-touch UTM source, medium, campaign,
content and term; Meta, Google and Microsoft click IDs; and a query-free landing path and
referrer in a sanitized `registrations.attribution` object. It also sends Meta
`InitiateCheckout` and GA4 `begin_checkout` on the visitor's first form interaction, while the
existing purchase events retain the final value, offer and registration ID. The private hourly
HolyOps registration sheet exposes these order-level attribution fields. Old registrations are
not backfilled because their browser attribution was never retained.

## 2026-09-03 — Technical trouble on the portal goes to Sage, and a "check your inbox" that means nothing is a bug
Carol Gregory (Azure Fields) emailed that she could not get into the Starlight portal
two days before the first seminar. She was correctly enrolled the whole time. Her 8/31
launch email was delivered and its durable classroom link had never been used, and her
"enter my email" attempt left no trace at all — no sign-in event, no auth user — meaning
the address she typed did not match her registration.

The reason she was stuck rather than corrected: `/learn/sign-in` is anti-enumeration by
design and answers "Check your inbox" to *every* well-formed address, including ones we
have never seen. That is right for a public app. For a portal where every user is a known
paying registrant, it converts a typo into a silent dead end with nothing on screen to act
on. Anti-enumeration stays — the copy changes instead: the success message now says that
nothing arriving may mean the address does not match, and both dead-end pages
(`sign-in`, `learn/index` "no active enrollment") now name
sage@centerforanthroposophy.org rather than the office. Every reminder email already
routed technical trouble to Sage; the pages were the inconsistency. Program questions
still go to office@ — the split is technical vs. programmatic, not a general redirect.

Sage considered a separate AI-run support address and decided against it: one human
address, his, is clearer for a cohort this size.

## 2026-09-03 — Amendment: the five-payment plan stays on the public checkout
Curtis (HolyOps) clarified the same afternoon that the 5 × $89 payment plan was not meant to go.
HolyOps' Rays lander and the returning-school notes already advertise the $89 option, so the
checkout has to show it. The default registration page now lists the $420 individual series, the
5 × $89 plan ($445 total), and the $1,220 institution registration; the program page's tuition line
mentions the plan again. Single sessions and the three-session bundle remain email-only via
`?offer=<code>`.

## 2026-09-04 — Authorize.Net is mirrored through a read-only reporting boundary
CfA's new checkout records successful payments locally, but that alone cannot answer the
accounting question “what actually happened at the gateway?” An account-wide reconciliation
function now polls Authorize.Net settlement batches, their transactions, and the unsettled
transaction list, then stores a normalized mirror in service-role-only Supabase tables. It
matches charges and ARB installments to native registrations and traces refunds through their
original transaction. The function has an explicit allowlist of four reporting request types;
it cannot charge, refund, void, alter a subscription, or edit a customer profile.

The initial import covers 90 days. Ongoing operations use a daily seven-day overlap rather than
webhooks: settlement state changes are naturally picked up, retries are idempotent, and the
small current volume does not justify another public inbound endpoint. The private Orders sheet
shows local collected value beside gateway net and flags mismatches, declines, voids, refunds,
and native-looking gateway transactions with no registration. It reports discrepancies but
never “fixes” money or registration status automatically; a human must decide which system is
correct.

## 2026-09-07 — Every native Canadian order receives an automatic 20% adjustment
Sage confirmed Milan's proposed Canadian pricing should apply across the board to every
order handled by CfA's system going forward, rather than only to an individual Starlight
offer. Country pricing is therefore a client-wide, server-authoritative rule keyed to the
billing country. Canada receives 20% off before one-time or installment amounts are
calculated, and the checkout discloses the adjustment as soon as Canada is selected.
Automatic and manual discounts do not stack: the larger adjustment wins, with ties going
to the automatic rule so a limited coupon is not consumed unnecessarily. The registration
stores both the discount amount and its automatic rule code for accounting and audit.

## 2026-09-10 — Make checkout international; Australia is the first market, USD remains the currency
An Australian prospect exposed that checkout's two-country selector—not an established
gateway rule—was blocking every billing address outside the United States and Canada. Sage
approved making the cart structurally international instead of adding Australia as another
one-off exception. The selector now contains the complete 249-code ISO country list, with
United States, Canada, and Australia pinned first. US, Canadian, and Australian addresses get
their own state/province/territory and postal labels and requirements; other countries keep
flexible region and postal fields so North American assumptions do not create another block.
The Edge Function validates the same country and address rules before calling Authorize.Net.

This change enables checkout eligibility, not multi-currency settlement: every offer and
charge remains USD and the page now says so beside the country selector. Canada's existing
automatic 20% adjustment remains the only country pricing rule; Australia receives no new
discount. Adding AUD prices would be a separate merchant/account and accounting decision.

## 2026-09-11 — In-house certificate issuance starts staff-controlled

Milan asked CfA to replace SimpleCert with an in-house workflow and supplied an issued
certificate as the design reference. The first implementation lives on the existing learning
platform: versioned templates, explicit eligibility evidence, deterministic PDF generation,
private storage, issuance snapshots, hashes, and non-destructive revocation. The staff queue is
`/dashboard/certificates`; it uses its own write-capable admin token rather than the dashboard's
read-only viewer tokens.

The sample's static background includes signature artwork, so it is uploaded to a private
Supabase bucket and is never committed to this public repository. Until it is installed, the
renderer uses a built-in fallback. Automatic issuance and delivery remain off: CfA staff must
review eligibility and preview before issuing, and Milan must approve the recreated design before
the first real certificate. This creates the certificate half of `cfa-growth` #40 and a stable
handoff for attendance work in #35 without guessing that enrollment or a Zoom-name match equals
completion. See `docs/certificate-automation.md`.

## 2026-09-12 — The October residency registers here, not in Cvent

Torin Finser reported that twenty-eight WLCD participants moved to the Yuba River residency,
leaving the October 9–13 Keene residency at ten confirmed against a usual eighteen, a month
out. He opened the weekend as a standalone $850 registration, 20% off for three or more from
one school, and asked what could be done. The campaign to fill it was blocked on registration:
the WLCD page's REGISTER button goes to Cvent, whose only residency-only line item still reads
"Yuba River Residency Only - $850" for a residency that is closed and full. We hold read-only
Cvent credentials, so relabelling it means asking CfA staff to edit a platform they are leaving
— a reported (unconfirmed) October 31 end date, three weeks after this residency.

Sage chose to build it here instead. The work that paid for itself: the checkout is no longer
one program wide. `cfa-register` resolves a program from `?program=`, defaulting to Starlight,
and `programs.tag` — not a string literal — decides how a paying contact is tagged. A program
marked `portal: false` skips the magic link and sends an in-person confirmation with dates and
a place instead of a sign-in link. That is the un-hardcoding the Biography in Spanish portal
needs next, done once.

Two smaller generic pieces came with it. `program_offers.per_seat` prices one seat and lets the
buyer choose how many between `min_seats` and `max_seats`, so a school pays once for three
colleagues at $680 each; the browser sends a count and the server re-derives every amount.
`registrations.participants` records who a payment is for when the payer is not the attendee,
and the office order email lists them.

Starlight is deliberately untouched: its tag already matched the literal it replaced, per-seat
pricing defaults to off, and the payment-plan, institution-roster and production-test paths are
byte-identical. The WLCD program has no `cfa_learn_courses` row, so it will not appear in the
staff registrations dashboard; the ten-minute order email is the visibility for it.

## 2026-09-14 — Spanish Biography review at a CfA URL

The Spanish Biography and Social Art review page is available at
`https://learn.centerforanthroposophy.org/biografia`, with USD 175 displayed for
review. The longer `/register/biografia-y-arte-social-2026` path temporarily redirects
to it. This publishes the course information only: checkout is disabled and the page
remains noindex. The layout accepts a document language and translated portal label,
with existing English defaults preserved for all other pages.

## 2026-09-14 — Indexing and page chrome are Elsy's call, not a guardrail
The email editor validated two invariants on `src/layouts/Base.astro` on every run: a
site-wide `noindex` meta and the "proof of concept" banner. Both had already been retired
by CfA — the banner came out on the Elsy demo call (commit 2b39bef), and launching the
Center & Periphery publication subdomain (7a8cce1) made robots per-page, so the literal
`content="noindex"` the check looked for no longer exists in the source.

The check ran against the layout regardless of what a request actually changed, so it
failed edits that never went near it. It stopped Elsy's seven-article Fall 2026 Center &
Periphery build on 9/13 and would have stopped every later request too.

Sage removed it (Ask commit 3f3598a) and put the decision with the person who runs the
newsletter: **Elsy says what is indexed and what chrome a page carries.** A guardrail is
for things an agent must not decide alone; this was never one of those — it was a
description of a site that no longer exists. Everything else the editor checks is intact:
requester scope, forbidden paths, secrets, symlinks, submodules, file size, faculty
archives, course years, and that the build produced a homepage.

## 2026-09-14 — An edition can be published unlisted
Elsy sends the article addresses to reviewers and builds the Constant Contact buttons
against them before the issue is approved. Until it merges, those addresses serve the
home page, because the site answers an unknown path with the home page rather than a
404 — so an unpublished issue is indistinguishable from a broken site. She sent all
seven to David and Milan on 9/14 and reported one of them as misrouted; none of them
were.

A post can now carry `unlisted: true`. The page is built and live at its real URL, so
every link resolves and the edition's sidebar works, but it is `noindex` and
`indexPosts` drops it, which keeps it off the News index, its pagination, and the
Center & Periphery page. Nobody finds it without the address — the same exposure as the
branch preview we were already sending reviewers, on the address the mailer will use.

Publishing is then deleting the flag. That keeps the promise CfA makes its reviewers
("nothing goes public until you approve it") literally true while the links work, and
it means the approval doesn't ride on a deploy going right at the last minute.

## 2026-09-16 — A program declares its own language, and the receipt follows it
The Spanish biography course (Magnolia Ríos, eight Wednesdays, October 7 to November 25)
is CfA's first program sold and taught in a language other than English. The page was
already Spanish; the checkout behind it was not. The tempting fix — detect the browser's
language — is the wrong axis: someone who reads English can register for the Spanish
course, and a receipt in their browser language would describe a course they are not
taking. So `locale` is a property of the *program*, set once in `cfa-register`'s program
definition, and it decides the confirmation email's language. `getBillingAddressRule`
gained the same optional switch, translating labels only: which fields a country requires
is a fact about the country, so a Spanish page still asks for a US ZIP code.

The course registers like the Keene residency — one payment, a confirmation email, no
sign-in link. Nothing sits behind a portal here: by Deborah Dornemann's decision the
sessions are never recorded, so what a registrant needs is the Zoom room and the eight
dates, and `Base.astro` now takes `portalLabel={null}` so a page with nothing to sign
into stops offering a sign-in.

Priced at $175: Milan Daler proposed it on 9/11, Deborah agreed on 9/15. The two-payment
option they also agreed to is deliberately absent — the installment amounts and due dates
have never been decided, and an offer row is the wrong place to guess. It is one insert
with `installment_count = 2` when they are, with no code change. Note that a Spanish
plan receipt would need the installment lines added to `residencyEmail.js`, which today
only the portal welcome email prints.

## 2026-09-17 — Registrations tell staff, and the Canadian discount says its own name

Milan Daler asked two things of the registration system on 9/17: let the people who run a
program hear about each registration, and stop letting the automatic Canadian discount
appear at checkout unexplained.

`cfa-register` now sends a plain staff notice after a completed registration — tuition,
discount (with its code and whether it was typed or automatic), what was actually charged,
and the payment plan if there is one. Tuition and discount are separate lines because CfA
tracks tuition income apart from scholarship and exchange-rate discounts. Recipients come
from `REGISTRATION_NOTIFY_EMAILS`, or `REGISTRATION_NOTIFY_EMAILS_<PROGRAM_KEY>` for one
program, and live in the function's secrets: this repo is public, and a staff list is the
kind of thing that should not be in it. No recipients configured means no mail, so adding
this changed nothing for the programs that did not ask for it. The notice can never cost a
registrant their registration — it is sent after enrollment completes and its failures are
logged, not surfaced.

The automatic 20% for Canadian billing addresses (`CANADA20`) was invisible until the
address was typed. All three registration pages now say it plainly, in the language of the
page. Milan approved the English wording; the Spanish is the same sentence.

## 2026-09-25 — The Bridge Lectures register on the native checkout (preview)
The Kairos public course with Dr. Michaela Glöckler (three Sundays, January 24,
February 14 and February 21, 2027, $350 for six online sessions) gets a page at
`/kairos/gloeckler-bridge-lectures`, built as a copy of the Biografía pattern in English:
a lander, a separate checkout component, a `cfa-register` program definition
(`kairos-gloeckler-bridge-2027`) and one `series` offer. One payment, a confirmation
email, no sign-in link; the receipt says the Zoom details come before the first session.
The WordPress form's 3% card fee is not carried over: the new site absorbs it. The page
stays noindex until CfA says go. Staff notices use the per-program secret
`REGISTRATION_NOTIFY_EMAILS_KAIROS_GLOECKLER_BRIDGE_2027`, set to the list the WordPress
Kairos form notifies.

## 2026-09-28 — Track who watches Starlight recordings
Certificates count 80% of sessions (David, for Mountain Phoenix), and many people watch
recordings instead of joining live. Until today a recording view couldn't be tied to a
person. Now `cfa-learn-playback` writes a `cfa_learn_playback_events` row each time an
enrolled person opens a recording, and the player tags each Mux Data view with
`viewer_user_id` = enrollment id and `video_id` = session id, so Mux Data gives watch time
per person. Only the opaque enrollment id goes to Mux, never a name or email. Views before
2026-09-28 stay anonymous. The function change is backward compatible with the old page.
## 2026-09-29 — Meta Conversions API on every native checkout
HolyOps asked for it and Sage said go: browser-only pixel events were being lost to ad
blockers and Safari, and Meta could not see Biografía registrations its ads drove.
`cfa-register` now sends a server-side `Purchase` to the CFA Pixel after every real
(non-test) paid or free registration, from `_shared/metaCapi.ts`. Email, phone, name and
billing address go only as SHA-256 hashes; IP, user agent and the `_fbp`/`_fbc` cookies go
as Meta expects (a missing `_fbc` is rebuilt from the landing `fbclid`). The browser
Purchase now carries `eventID: purchase-<registration id>`, the same id the server sends,
so Meta dedupes rather than double-counts. A Meta failure is logged and never affects the
registration (2.5 s cap). Secret `META_CAPI_TOKEN` is the SageRock system-user token; with
no secret the call is skipped. `META_CAPI_TEST_EVENT_CODE` routes events to Test Events.
## 2026-10-11 — Site concierge (Jax chat), Phase 0 on a hidden test page
CfA's executive director said go on 10/10 to an on-site assistant that recommends programs, hands
over prefilled sign-up links and answers a verified person's "am I registered / Zoom link / payment
plan" questions. Built as Edge Function `cfa-concierge` (Claude Opus 5.5, low effort, strict tools,
on its own Anthropic key and spend-capped workspace) with `public/concierge/widget.js` and an
unlinked, noindex `/concierge` test page. The operating rules live in the `cfa_concierge_config`
table, not this public repo; the program facts live in `src/data/concierge-programs.json`, which
the function bundles, so editing that file needs a function redeploy. Personal lookups need an
emailed six-digit code, cover only the learn.* platform, and never include Kairos. Coupons are
only checked, never listed or created; no payment happens in chat. Register pages now accept
`?offer=&coupon=&email=&first_name=&last_name=` so the assistant's links arrive filled in; a bad
coupon fails soft to list price. Putting the widget on the WordPress home page is a later,
separate switch.

## 2026-10-15 — learn.* holds more than one course (Explorations Fall and Spring)

- `/learn` lists every course the person can open, from the new `cfa-learn-courses` function
  (published course + active, unrevoked enrollment in its program). It is no longer hard-wired
  to Starlight.
- Course pages share `src/components/LearnCourse.astro`; each course has a thin page in
  `src/pages/learn/` with its slug, wording and help contact (Explorations names Deborah). Its
  styles are global because the session list and resources are built at runtime, and Astro's
  scoped styles never reached them (the Starlight list had been rendering unstyled).
- Page resources other than the welcome letter open in place; addresses and links in course copy
  are clickable (built as DOM nodes, never innerHTML).
- Staff preview: an @sagerock.com or @centerforanthroposophy.org account enrolled in an
  unpublished course can open it (`cfa-learn-course`, `-courses`, `-playback`). Students cannot.
  Sage's internal account holds manual `explorations-learn-preview` enrollments for both cohorts.
  `scripts/explorations-gate-check.py` checks staff, outsider and anonymous access.
- Publishing a course is still a separate decision (`published` on `cfa_learn_courses`).

## 2026-10-15 — Mentor Training 2027 gets a lander with its own checkout (preview)
Sage approved the build and the pricing today. `/mentor-training` (a top-level lander like
`/biografia`; `/programs/mentor-training` belongs to the `[slug]` spine page) carries the 2027
schedule, faculty, tuition, FAQ and `MentorTrainingCheckout.astro`, split from the lander for the
same reason as Biografía and the Bridge Lectures. Layout follows the Explorations enroll page
Elsy pointed to, in this site's tokens. Stays noindex until CfA says go.
- Program `mentor-training-2027` (hybrid, native) with two offers, both `amount_cents` 265000
  (the total; cfa-register splits a plan): `tuition` once, `plan` ten monthly payments of $265.
  No premium for paying monthly.
- Registration opens October 28, 2026. Both offers carry `starts_at`, which cfa-register already
  filters on for listing and for checkout, so the server will not sell early; the page also keeps
  the form closed until then (`?preview=form` shows it early). Offers close 9:00 AM ET on
  January 23, 2027.
- Visible discount-code field (Starlight's), plus `?coupon=`. `MTWEBINAR` is 10% off, valid
  October 28 – November 1, and works on both offers because the server discounts the total before
  splitting it ($238.50 × 10). The code is never printed on the page. No same-school discount for
  2027; CANADA20 applies as it does everywhere.
- The checkout refuses to show offers unless cfa-register answers with the program name
  "Mentor Training 2027": an older deploy falls back to Starlight for an unknown key.
- `cfa-register` gains the program definition, and the ARB subscription name and description
  now come from the program (they were hard-coded to Starlight; Starlight's text is unchanged).
  Staff notices: secret `REGISTRATION_NOTIFY_EMAILS_MENTOR_TRAINING_2027`.
- `WELCOME_VIDEO_YOUTUBE_ID` (Karen's welcome video, youtube-nocookie) and
  `WEBINAR_REGISTRATION_URL` are empty constants at the top of the lander; nothing shows until set.
- Testimonial: only the one already published with a name (Jenna Martin). Residency photos are
  from the 2026 residency folder, WebP, metadata stripped.
- Concierge catalog entry renamed to key `mentor-training-2027` (it looks programs up by tag) and
  pointed at the new page; it needs a cfa-concierge redeploy to take effect.

## 2026-11-03 — Institution session packs (`institution-<pack>` offer codes)

Institution checkout used to key on the literal offer code `institution`. A school can now buy a
session pack the same way: any offer whose code is `institution` or starts with `institution-` gets
the organization field, roster link and roster provisioning, and roster seats inherit the offer's
access scope (a `sessions` offer seats teachers in only its mapped sessions). First use: Starlight
Rays `institution-eight-session` (remaining eight sessions, 20 seats, paid in full). Why a prefix
rule rather than `seat_count > 1`: it keeps the behavior explicit per offer and needs no change to
the full-season row. SQL side: `cfa_complete_institution_registration` and
`cfa_provision_institution_roster_member` (migration 20261103140000).

## 2026-11-03 — Mentor Training 2027 confirmation carries Karen's welcome letter

Karen Atkinson (program director) found that the first three registrants' confirmations went out
without her welcome letter; Jax sent it to each by hand the same day. A program definition can
now list `attachments`, sent with the in-person confirmation (`sendResidencyEmail`); the letter is
embedded as base64 in `cfa-register/attachments/` (her PDF holds only public program facts). The
confirmation text says the letter is attached. Director's own-program edit; deployed as
cfa-register v108 through the Management API. To change the letter: regenerate that file, redeploy.

## 2026-11-04 — Free events on learn.* (first: Mentor Training Open House, December 9)

CfA's rule since 2026-10-30: Constant Contact is for promotional mail; CfA's own registration
system is for registrants. Sage approved building free-event registration on learn.* for the
December 9 Mentor Training Open House (7:00 PM ET, Zoom room 3, host Karen Atkinson; Karen
confirmed the details 11/03).

- Schema: `program_offers` and `registrations` amount checks relaxed to `amount_cents >= 0`
  (migration 20261104150000). A $0 registration has no gateway transaction, so reconciliation
  (gateway → registration) is unaffected; fully discounted registrations already used this path.
- `cfa-register`: a program definition can set `freeEvent`. Its confirmation is a plain "you're
  registered" note with the details and joining link (no amount, transaction or refund policy);
  no Meta Purchase event and no per-registration staff notice. A $0 total with no discount is
  recorded as "Free registration (no payment)".
- Page: `/mentor-training/open-house/` (copy from the October invitation). No billing fields.
  The opt-in box is stored as `registrations.marketing_opt_in`; only those people go to
  Constant Contact. Registering alone grants no list permission.
- Next open house: copy the page, add a program row, a $0 offer and a program definition.

## 2026-11-05 — WHiSTEP Open House, December 12 (second free event), held on a branch

Same pattern as the December 9 Mentor Training open house: page `/whistep/open-house/`, program
`whistep-open-house-2026-12-12` with one $0 offer (migration 20261105120000), a `freeEvent` program
definition in `cfa-register`. Saturday, December 12, 4:35 to 5:00 PM ET, Zoom room 4, host David
Barham, right after that day's Starlight Rays talk. Free; registrants get the recording afterward.
Built on branch `events/whistep-open-house-1212` and not merged: the migration is not applied and
`cfa-register` is not redeployed until CfA settles the host line and the talk invitation. To publish:
adjust copy, merge, apply the migration, deploy `cfa-register`, then test-register.

**Published 2026-11-09.** David confirmed (11/09) that Cedar Oliver presents that day's 3:00 PM Starlight
Rays talk, "True Equality": How and Why We Sort Our Students, and stays for the open house. The page and
confirmation email invite registrants to come early for the talk in the same Zoom room (Caitlin's 11/04
suggestion). No enrollment bonus or Kaliks pass line on the page unless Caitlin asks. Merged, migration
applied, `cfa-register` v111 deployed; every program's GET checked after. No end-to-end test
registration: Turnstile needs a human click, and the one-time test token path requires a card payment,
so it can't run on a $0 offer. The freeEvent confirmation path is the same one Dec 9 registrants use.

## 2026-11-10 — Free-event reminders: one generic sender, once per registrant

The $0 events on learn.* (Mentor Training workshop Dec 9, WHiSTEP open house Dec 12) promise a reminder
the day before and an hour before. `cfa-learn-remind` can't send them: it needs a cfa_learn course and
session, and free events have neither. So migration `20261110120000_cfa_event_reminders.sql` adds
`cfa_event_reminders` (one row per event + timing: subject, body with `{first_name}`, send window, cc and
skip lists, `enabled`) and `cfa_event_reminder_sends` (unique per reminder + registration), and the
ops-only edge function `cfa-event-remind` sends one reminder to one registrant. Why this shape:

- **Never twice.** The function reserves the send row before calling SendGrid; any later call for the same
  pair returns `already_sent` / `in_flight`. Only a SendGrid refusal is retried; unknown delivery is not.
- **Eligibility in one place.** `cfa_event_reminder_recipients()` (paid, not `is_test`, not voided,
  enrollment active, not on the row's skip list, one per address) is used by both the runner and the
  function, so no caller can reach anyone else. Staff test sign-ups that aren't flagged `is_test` go on
  the row's skip list, or get the test copy first so the real run finds them already sent.
- **Wording is data, schedule is a switch.** Rows start disabled. CfA (Caitlin) decides wording and timing;
  enabling a row after she OKs a test copy is the scheduling step. The runner is the sagerock-jobs job
  `cfa-event-reminders` (every 10 minutes, sends rows with `send_at <= now < stop_at`).
- Applied and deployed 2026-11-10 with both Dec 9 rows disabled. WHiSTEP Dec 12 reuses it by adding its rows.

**2026-11-11 — December 9 question-form line removed.** Karen asked (via Caitlin, 11/10) to take the
"Is there a question you'd like to bring?" line out of the confirmation. Removed from the
`mentor-training-open-house-2026-12-09` details; deployed as `cfa-register` v113, live `index.ts` diffed
equal to the repo, every program's GET returned 200.

## 2026-12-02 — La filosofía de la libertad 2027: second Spanish course, with a live two-payment offer

Eduardo Yi's Spanish Explorations course (eight Tuesdays, Jan 19 - Mar 9, 2027, 7:00-8:30 pm ET, online)
gets its own `cfa-register` entry (`filosofia-de-la-libertad-2027`, locale `es`) and migration
`20261202130000_filosofia_libertad_spanish_registration.sql` with two offers, both closing at the first
session: `curso-completo` ($300) and `curso-completo-2-pagos` ($300 in two monthly card payments, the second
an ARB subscription a month after purchase). Why the plan offer is active here when Biografía's stayed
inactive: CfA's administrator, Milan Daler, set the price and the plan on 2026-12-02 ("I would allow a
two-installment payment plan if backed by a credit card plan set up in Authorize"), so nothing is guessed.
The plan's description gives no dollar figure because discounts (CANADA20, coupons) split the discounted total.

- The registry entry ships before any page points at the slug (unknown keys fall back to Starlight).
- Both offers land **inactive**; go-live is one update (in the migration header) once the two gates below hold.
- Eduardo's cap of 20 is not enforced in code (`max_seats` is per order); it is watched, and the offers are
  set `active = false` again at 20 registrations.
- Zoom Room Two (the Biografía room) and recorded sessions, confirmed by Caitlin Rooney 2026-12-02; both are
  in the receipt details. At 20 the page shows a waitlist note (office@) once the offers are inactive.
- Two-payment receipts no longer print the one remaining date twice ("y cada mes hasta" the same day):
  `residencyEmail.js` and `email.ts` add the final date only when more than one payment remains.

## 2026-12-03 — Payment plans: retry ARB creation on E00040 only
Every installment plan sold from 2026-10-29 to 2026-12-03 failed at checkout with
E00040 "The record cannot be found": `cfa-register` called ARBCreateSubscription the
instant `createCustomerProfileFromTransaction` returned, before Authorize.Net made the
new profile visible. Milan built those subscriptions by hand. Decision: retry after 3, 6 and 9 s, and only on E00040, because that code
means nothing was created, so a retry can't make a second subscription. A call that gets no
answer may still have created the subscription, so the office alert then says to look
in Authorize.Net before building one (two would bill the participant twice). The
alert subject now names the program instead of always "Starlight". Watch the first
real plan sale after this.

## 2026-12-02 — WLD program page gets its own .astro page
Caitlin asked for the 2026 Yuba River photos as a carousel and the page restyled like
/mentor-training/, keeping all WLD text, dates, schedules and contacts. The spine template
can't do that layout, so `src/pages/programs/waldorf-leadership-development.astro` now builds
the page and `programs/[slug].astro` skips that slug. The spine `.md` stays as the rollback
copy (marked not rendered). Rollback: delete the new page and the one-line exclusion, or
git revert. Open gap: the doorbell's WLD edit scope still names the spine `.md`; moving it is
a direct-session change with Sage (doorbell edits never come from email).

**2026-12-03 — gap closed.** Sage answered on his Today page ("yes, move Karen WLD doorbell scope
to the new page file, then ship the redesign"; Jax item #5700). Karen's live `sender_scopes` entry in
Ask's cfa-site@ config and this roster now name `src/pages/programs/waldorf-leadership-development.astro`
in place of the spine `.md`. Only her entry changed. This was Sage's own answer, not an email request.
Karen's scope is now a full `.astro` page (build-time frontmatter and a client script), the same kind
of grant she and Elsy already hold for `src/pages/mentor-training.astro`; Sage's answer named the new
page file. If WLD copy later moves into a data file, narrow her scope to that file.

## 2026-12-04 — Explorations cancellation wording: two points only

Deborah Dornemann (Explorations director) asked that the Explorations pages state only that there is a
$100 cancellation fee and that anyone who must cancel because of extenuating circumstances emails her to
make a request. She decides each request herself, so the page no longer describes refunds, credits or
stopped payments, and the Ask Jax catalog note says the general cancellation policy doesn't apply to
Explorations. This replaces the 15-day full refund and in-session credit text.
