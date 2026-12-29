# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project overview

"マヤ暦占い" (Maya Calendar Fortune-Telling) — a Nuxt 3 site that calculates a visitor's KIN from their birthdate and reveals an increasingly deep reading behind a paywall. Requirements are documented in Japanese at [docs/要件定義.md](docs/要件定義.md); `docs/参考画像.png` and [mockup/maya-mockup.html](mockup/maya-mockup.html) are visual references for the target design (a static HTML mockup covering the free/paid views and the admin console — not wired to the app, but the source of truth for styling intent).

**Current state: the KIN diagnosis, its CMS content, signup/login, member statuses, the purchase-plan page, the checkout screens and the admin console are all real and Firestore-backed. Real payment (Stripe) is the only thing still not implemented** — see "Payment roadmap (Phase 2)" at the end for the agreed design.

**The paid area is really gated now** (2026-09-23): only 有料会員 (`plan == 'paid'`), チーム会員 (`teamId`), or a member who bought that KIN's article (`users/{uid}/unlocks/{docId}`) can read `diagnosisContentPremium`; 無料会員 see LockedVeil. Since no money moves yet, the mock checkout writes `plan` / `unlocks` **with the member's own credentials** under a rules branch marked 【決済モック期間限定】 — see "Member status and the paid-area gate". The decision is centralised in [composables/useEntitlement.ts](composables/useEntitlement.ts) (`canRead(docId)`) and [firestore.rules](firestore.rules) (`isEntitledFor(docId)`).

**Membership tiers**: 無料会員 / チーム会員 / 有料会員 / 利用停止 (チーム会員 was called 有料会員(紹介) until 2026-09-17 — renamed because those members don't pay). A member who belongs to a team (joined with a referral code, or added by an admin) is **チーム会員** for as long as they stay in the team and reads everything; 有料会員 reads everything; 無料会員 reads only what they bought per article.

Real and Firestore-backed: the diagnosis, 相性診断 ([pages/compatibility/index.vue](pages/compatibility/index.vue) → [pages/compatibility/result.vue](pages/compatibility/result.vue)), ピッタリ到達度テスト (formerly 到達度診断テスト, renamed 2026-11-19; [pages/test/**](pages/test), open to everyone since 2026-11-19 — see "Achievement test"), the 20-seal list アーキタイプ一覧 ([pages/archetypes.vue](pages/archetypes.vue); was 20の紋章 at /seals until 2026-11-22, no redirect kept), password reset ([pages/password-reset.vue](pages/password-reset.vue), Firebase's reset mail), the per-seal and per-KIN detail pages ([pages/kin/[sealIndex].vue](pages/kin/%5BsealIndex%5D.vue), [pages/kin/[kin]/detail.vue](pages/kin/%5Bkin%5D/detail.vue)), the CMS ([pages/admin/content/**](pages/admin/content)), 診断履歴 ([pages/admin/history/index.vue](pages/admin/history/index.vue)), チーム管理 ([pages/admin/teams/**](pages/admin/teams)), ユーザー管理 ([pages/admin/users/index.vue](pages/admin/users/index.vue)) and 紹介コード入力 ([pages/account.vue](pages/account.vue)).

Still a mock: [pages/admin/index.vue](pages/admin/index.vue) (dashboard stats, hardcoded `ref()` arrays). The old `/checkout` prototype and its `localStorage`-only `useMembership` flag were deleted on 2026-09-17; [pages/plans.vue](pages/plans.vue) replaced them.

デイサイン/トレセーナ/古代マヤ暦全書 are not displayed anywhere in the current UI. `/admin/**` requires a Firebase Auth session carrying an `admin: true` custom claim, enforced by both a client-side route guard and [firestore.rules](firestore.rules) itself — see "Admin authentication" below.

**The app is a fully static SPA (`ssr: false`) with no server at all** — deployed to Firebase Hosting's free "Spark" plan, not Cloud Functions (which require the paid "Blaze" plan). There is no `server/` directory; every read/write goes directly from the browser to Firestore/Firebase Auth, authorized by Firestore Security Rules and Firebase Auth custom claims rather than any backend code. See "Deployment" below.

## Commands

```bash
npm run dev                    # ONE command for local dev — see below, this does everything
npm run generate                # production build (fully static — outputs .output/public only, no server). This is the deploy build; `firebase deploy` after this.
npm run build                  # same Nitro build, non-static-optimized — mainly useful with `npm run preview` for a quick local smoke test
npm run preview                # preview a build

npm run dev:nuxt                # just the Nuxt dev server, no emulator orchestration (assumes Firestore emulator already reachable at 127.0.0.1:8080)
npm run emulators               # just the Firebase Local Emulator Suite (Firestore + Auth + Hosting), data persisted to .firebase-emulator-data/ across restarts
npm run seed:characters:emulator   # seed the diagnosisContent collection into the emulator (no credentials needed) — see seed:tones/seed:kins/seed:celebrities/seed:tests/seed:feedback for the rest
npm run seed:characters            # seed the REAL Firestore project instead — requires FIREBASE_SERVICE_ACCOUNT_KEY in .env
npm run admin:create:emulator -- --email=you@example.com --password=xxxx   # create/promote an admin login in the emulator (no credentials needed) — see "Admin authentication"
npm run admin:create -- --email=you@example.com --password=xxxx            # same, against the REAL project — requires FIREBASE_SERVICE_ACCOUNT_KEY in .env

npm run verify:kin                 # dateToKin() が mayadan.jp と一致するかの検証。単体で動く(エミュレータ不要)
npm run verify:compatibility       # 相性診断の判定が mayadan.jp の相性診断と一致するかの検証(エミュレータ不要)
npm run verify:scoring             # 到達度診断テストの採点(配点・「どちらでもない」5つ以上で減点)と結果画面の段階の境目の検証(エミュレータ不要)
npm run verify:rules:emulator      # firestore.rules の検証(80項目)。エミュレータ起動中に実行する — 下記参照
npm run migrate:premium:emulator   # 有料項目を diagnosisContentPremium へ切り出す移行。--dry-run で件数だけ確認できる
npm run migrate:premium            # 同上、REAL project に対して。リリース時に一度だけ実行する(冪等)
npm run backfill:public-teams:emulator  # 既存チームぶんの publicTeams を作る(冪等、--dry-run 可)
npm run backfill:public-teams           # 同上、REAL project に対して。publicTeams 導入時に一度だけ
npm run reset:mock-purchases:emulator   # 仮の決済で付いた有料会員・単体購入を無料会員に戻す(冪等、--dry-run 可)
npm run reset:mock-purchases            # 同上、REAL project に対して。本番決済(Stripe)導入時に一度だけ — 下記 Phase 2 参照
npm run backfill:mock-marker:emulator   # 印(source/paidSource='mock')が付く前の有料会員・単体購入に印を付ける(冪等、--dry-run 可)
npm run backfill:mock-marker            # 同上、REAL project。2026-09-23 に一度実行済み。Stripe 導入後は実行しないこと
```

No linter or formatter is configured in this repo. There are two automated checks:

`npm run verify:kin` ([scripts/verifyMayaCalc.ts](scripts/verifyMayaCalc.ts)) asserts `dateToKin()` against values read
off mayadan.jp, and sweeps 1900–2050 for日ごとの進み方. It also checks that `relationSealIndices()` / `destinyKins()`
agree with `kinInfo()` for all 260 KINs. It needs nothing running.
**Run it after touching `utils/mayaCalc.ts`** — a wrong KIN is silently wrong, every reading on the
site derives from it, and this file has already shipped two different leap-year bugs.

`npm run verify:rules:emulator` ([scripts/verifyReferralRules.ts](scripts/verifyReferralRules.ts)) drives the raw
Firebase SDKs against the emulator and asserts what [firestore.rules](firestore.rules) does and doesn't allow.
**Run it after touching `firestore.rules`.** This app has no server, so those rules are the only
thing standing between a visitor and the paid content / other people's PII; a mistake there is
invisible in the UI. Start the emulators in another shell first (`npm run dev` or `npm run emulators`).

Two historical migration scripts, [scripts/migrateBulletFields.ts](scripts/migrateBulletFields.ts) and
[scripts/backfillCautionSplit.ts](scripts/backfillCautionSplit.ts), now **refuse to run**. They were written when the
premium fields still lived in `diagnosisContent`, and running them today would write those fields
back into the world-readable collection — silently re-publishing the paid content. They're kept
only as a record of what those migrations did.

### `npm run dev` is a one-command orchestrator, not just `nuxt dev`

It's [scripts/dev.mjs](scripts/dev.mjs), which: starts the Firebase emulators (Firestore/Auth/Hosting) unless one's already reachable at `127.0.0.1:8080` (in which case it reuses that one and won't touch its lifecycle) → waits for Firestore to respond → runs the six seed scripts in order — `seed:characters` / `seed:tones` / `seed:kins` / `seed:celebrities` / `seed:tests` / `seed:feedback`, all idempotent and skipping docs that are already seeded, so this is safe on every start → starts `nuxt dev`. On Ctrl-C (SIGINT/SIGTERM) it stops whatever it itself started — including the Nuxt dev server, which is *always* its own to stop — and waits for the emulator's own `--export-on-exit` to actually finish (so `.firebase-emulator-data/` stays current) before exiting; a reused, externally-started emulator is left running. Each spawned child (`npm run emulators` / the `seed:*:emulator` scripts / `npm run dev:nuxt` — same scripts as above, not duplicated commands) runs `detached: true` in its own process group specifically so this shutdown can reliably signal every descendant (npm → firebase-tools → java, or npm → nuxt) with one `process.kill(-pid, 'SIGINT')`, regardless of how many wrapper layers are in between — plain `child.kill()` only reaches the immediate child, which isn't enough here.

Requires a JRE on PATH (the Firestore emulator is Java-based) — `brew install openjdk` if missing; it's keg-only, so either symlink it or export `PATH="/opt/homebrew/opt/openjdk/bin:$PATH"` before running `npm run dev`/`npm run emulators`. `scripts/dev.mjs` checks for this upfront (only when it's the one starting the emulator) and fails fast with that exact instruction if Java is missing, rather than surfacing firebase-tools' own less obvious error.

- [plugins/firebase.client.ts](plugins/firebase.client.ts) calls `connectFirestoreEmulator(firestore, '127.0.0.1', 8080)` and `connectAuthEmulator(auth, 'http://127.0.0.1:9099')` whenever `import.meta.dev` is true — the client SDK never talks to the real project during `npm run dev`. The seed scripts similarly default to their `:emulator` targets via the `FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST` env vars set in their respective `npm run *:emulator` script definitions — no real service account is needed locally; `FIREBASE_SERVICE_ACCOUNT_KEY` is only required for the non-`:emulator` variants (real project / production).
- Port 5000 (Hosting emulator default) collides with macOS AirPlay Receiver, hence `firebase.json`'s `emulators.hosting.port` is set to `5050` instead.
- **Only Firestore is persisted across restarts, not Auth.** `.firebase-emulator-data/` contains a
  `firestore_export` but no `auth_export`, so every emulator restart loses all local accounts —
  re-run `npm run admin:create:emulator` and re-register any test members. Firestore data (seeded
  content, teams, users docs) survives. Note this also means a `users/{uid}` document can outlive
  the Auth account it belonged to locally.
- `npm run dev` imports `.firebase-emulator-data/`, and the seed scripts **skip documents that
  already exist**. So if that snapshot predates the premium split, seeding will not fix it — run
  `npm run migrate:premium:emulator` once after starting, or the paid sections silently render
  empty (`premiumCharCount` missing ⇒ LockedVeil not shown at all).

## Architecture

### Diagnosis pipeline
`birthdate` → [utils/mayaCalc.ts](utils/mayaCalc.ts) → [utils/mayaData.ts](utils/mayaData.ts) → [composables/useDiagnosis.ts](composables/useDiagnosis.ts) (+ [composables/useDiagnosisContent.ts](composables/useDiagnosisContent.ts) for DB text) → [pages/result.vue](pages/result.vue).

- `mayaCalc.ts`'s `dateToKin()` replicates the "KIN早見表" (quick-reference table) method, **not** a
  Dreamspell/GMT astronomical correlation. **The reference implementation is https://mayadan.jp/** —
  the same site this project's KIN readings and relation formulas come from. It advances the KIN base
  by exactly 365 days per calendar year (never 366), adds a fixed per-month offset from a **non-leap**
  day table, and adds the day of month. **There is no leap-year correction and no special case for
  February 29** — both fall out of the table on their own (2/29 → 31+29 = 60, 3/1 → 59+1 = 60, so
  Feb 29 lands on the same KIN as March 1, which is what mayadan.jp returns). Every date after Feb 29
  in a leap year therefore sits one behind a true continuous day count; that is inherent to the
  早見表 method, not a bug. Run `npm run verify:kin` after touching the constants
  (`REFERENCE_YEAR`/`REFERENCE_JAN_VALUE`/`YEAR_STEP`/`CUMULATIVE_DAYS_BEFORE_MONTH`).
  **Do not add a leap correction back from another site's worked examples.** unkoi.com publishes a
  table that disagrees with mayadan.jp (e.g. 1964-03-05 → KIN77 there, KIN76 on mayadan.jp), and
  following it is exactly how this file carried a wrong +1 for leap-year March until 2026-09-09.
- `kinInfo()` derives `sealIndex` (0–19, one of 20 day-signs/紋章), `toneIndex` (0–12, one of 13 galactic tones/音), `wavespellSealIndex` (the seal opening the current 13-day wavespell), and `occultSealIndex` (`sealIndex + 10`, the "hidden power" counterpart seal) — these are universal mod-20/mod-13 relationships independent of the date→KIN correlation, so they didn't need to change when the correlation was fixed.
- `mayaData.ts` holds the static *structural* tables: `SEALS` (20 day-signs with name/english/keyword/essence) and `TONES` (13 tones), plus `sealColor()` mapping a seal index to its 4-color cycle (red/white/blue/yellow) used for glyph styling. `SEALS[i].essence`/`TONES[i].keyword` are also the seed source for Firestore content (see below) — treat them as the canonical names/keywords, but not as the editable body copy anymore.
- `useDiagnosis(input)` combines a birth KIN and today's KIN into the reading sections shown on the result page: `sun` (太陽の紋章, birth seal), `wavespell` (ウェイブスペル, potential), `tone` (銀河の音, birth tone), `daysign` (デイサイン, hidden pattern — `occultSealIndex`), and `tresena` (トレセーナ, current 13-day cycle based on *today's* date, not birthdate). Each of `sun`/`wavespell`/`tone` carries a hardcoded `.text` template string that now serves only as the **fallback** shown before/without Firestore content — see below.

### Other reading pages
- **相性診断** ([pages/compatibility/index.vue](pages/compatibility/index.vue) form, [pages/compatibility/result.vue](pages/compatibility/result.vue) result, [composables/useCompatibility.ts](composables/useCompatibility.ts)) — free, no gate.
  **Form and result are separate routes since 2026-11-19** so the browser's back button returns to the form: the result reads
  everyone from repeated `p=YYYY-MM-DD_gender_name` query params ([utils/compatibilityQuery.ts](utils/compatibilityQuery.ts)),
  and the form keeps its inputs in `useState` ([composables/useCompatibilityForm.ts](composables/useCompatibilityForm.ts)), so they
  survive in-app navigation but not a reload. Both show the site header. The 相性 lines sit **above** the participant cards
  as plain text (no heading/box) and copy mayadan.jp's wording and order (2026-11-22): 「KIN7のあなた（赤い竜）から見てKIN138の
  Aさん（青い猿）は反対KINです。」, one line per seal pair (`lineGroups` in useCompatibility.ts), grouped by the viewing person, then
  relation type, then target. Unlike mayadan, each pair is written only from the earlier participant's side (the reverse
  just repeats the symmetric relations); guide KIN is directional, so a reverse-only guide line is kept. Exact duplicate lines (tone-1 KINs) are collapsed even though mayadan repeats
  them. 運命数字 同じ番号/連番 (not in mayadan) follow as undirected lines (`destinyLines`).
  The 関係の説明 section (per-relation explanation text) was removed on 2026-11-22 at the user's request. The per-person card
  is larger and shows `KIN n`.
  Self plus up to `MAX_OTHER_PEOPLE` (6) others; six slots are rendered up front rather than behind an
  "add" button. Untouched slots are excluded by "name entered **or** birthdate moved off the default",
  because `BirthdateSelect` always fills a default and so can never be empty — the known cost is that
  an anonymous person born exactly on `DEFAULT_BIRTHDATE` must type at least one character.
  The form always starts empty — result.vue's CTA no longer passes name/birth/gender (removed 2026-09-17 on request).
  **Results cover every pair of participants** (自分×A, 自分×B, A×B …), and each pair shows both directions,
  because the relations are directional. **The relations replicate mayadan.jp's 相性診断**
  (https://mayadan.jp/congeniality/result), established by submitting real birthdates there — see
  [utils/compatibility.ts](utils/compatibility.ts) `kinRelationMatches()`:
  神秘/反対/類似KIN compare seals across all 4 sun/wavespell combinations; ガイドKIN compares X's guide seal
  **only against Y's sun seal**; 鏡の向こうの自分KIN/絶対反対KIN compare KIN numbers. Only matches are shown, each as a card with the two archetype icons and a relation chip (a direction with no match is omitted, the 運命数字 card only appears when it matches, and a pair with nothing at all shows a "no relation" note),
  a tone-1 KIN (sun seal = wavespell seal) produces the same relation twice exactly as mayadan does, and only
  絶対反対KIN rows are red. The separate 運命数字 card ([utils/destinyCompatibility.ts](utils/destinyCompatibility.ts):
  same/sequential/mirror/absoluteOpposite) is kept unchanged, so mirror/absolute-opposite appear in both places
  by design. Explanations are shown once per relation type at the bottom, reusing
  [utils/kinRelations.ts](utils/kinRelations.ts) and the 運命数字 texts.
  `npm run verify:compatibility` ([scripts/verifyCompatibility.ts](scripts/verifyCompatibility.ts)) checks the rules
  against result text captured from mayadan.jp — run it after touching `utils/compatibility.ts`.
- **`/kin/[sealIndex]`** — the "詳しく見る" target from result.vue's KINの関係性 cards. A relation is a
  *seal*, not a KIN number, so this reads the same `character-{sealIndex}` document as 太陽の紋章 does
  and reuses the same free/paid layout. `?label=` is only honoured when it matches a known relation name.
- **`/result?kin=N&gender=`** (2026-11-19) — the 運命数字 target now: `/result` without `birth` but with a valid `kin` diagnoses
  a date that yields that KIN (`birthdateForKin()` in [utils/mayaCalc.ts](utils/mayaCalc.ts)) and shows the birthdate as 「—」;
  that fake date is never passed on (the kin pages' 戻る use `kin=from` instead). The hero characters/names link to `/kin/[sealIndex]`.
- **`/kin/[kin]/detail`** — formerly the 運命数字 target (no longer linked from `/result`). An arbitrary KIN 1–260, reading `kin-{n}` with the same
  125-character split as result.vue's own KIN letter.
Both carry `name`/`birth`/`gender` through in the query so 診断結果へ戻る lands on the same reading.

Both also receive **`?from=<the result page's KIN>`**. It is adopted (`sourceKin`) only if the page really is
one of that KIN's 4 relation seals (`relationSealIndices`) / 5 destiny KINs (`destinyKins`, which includes the
KIN itself) — both in [utils/mayaCalc.ts](utils/mayaCalc.ts). The check matters because a single-article purchase
of KIN N is meant to unlock these pages *when reached from KIN N* (Phase 2); without it, editing the URL would
turn one purchase into every seal and KIN. Today `sourceKin` only decides which KIN `/plans` offers as the
single article: the relation page offers `sourceKin` or nothing (a seal is not a purchasable unit), the detail
page offers `sourceKin ?? its own KIN`.

### Diagnosis content (Firestore)
Body text lives in **two** collections. `diagnosisContent` is world-readable; `diagnosisContentPremium`
is readable only by an entitled member or an admin. Both use the same deterministic doc IDs:

| ID | Source master | Free side (`diagnosisContent`) | Paid side (`diagnosisContentPremium`) |
|---|---|---|---|
| `character-{0..19}` | docs/診断結果マスタ.xlsx | archetype, catchphrase, traits, careerPath, likes, dislikes, communicationStrengths/Challenges, strengthsSummary/Detail, cautionSummary/Detail | cautionDetailPremium, practicalTips, bestEnvironment, bestRole, loveAndPartnership, careerSuccess, luckUpActions, luckDownHabits |
| `tone-{0..12}` | docs/銀河の音診断結果マスタ.xlsx | all fields (title, basicSpecs, strengths, cautions, celebrities) | — none, all free |
| `kin-{1..260}` | docs/KIN番号診断結果マスタ.xlsx + 芸能人マスタ.xlsx | freeText (first 125 chars), hasMore, premiumCharCount, kinCelebrities | restText (char 126 onward) |

Common fields on the free side: `type`, `index`, `name`, `freeText`, `status` (`'公開' | '下書き'`),
`updatedAt`. `premiumText` is a leftover from the original schema and is unused.

**Why two collections.** Firestore rules cannot filter fields — a rule either exposes a document or
it doesn't. While the paid fields sat in the same document as the free ones under `allow read: if true`,
**anyone could read the entire paid reading straight out of the SDK without logging in**, which is
what shipped until 2026-09-07. [components/LockedVeil.vue](components/LockedVeil.vue) never renders the real text into
the DOM, but that alone was only cosmetic. Splitting the collections is what actually protects it.
See [utils/premiumContent.ts](utils/premiumContent.ts) for the field list and the 125-character boundary — that file is
the single source of truth, shared by the pages, the admin form and the migration script, and it
deliberately has no `~/` imports so `scripts/` can import it under tsx.

- `kin-*` is one flowing paragraph rather than discrete fields, so it is split **physically** at 125
  characters ([utils/premiumContent.ts](utils/premiumContent.ts) `splitKinText`). The free side keeps `hasMore` and
  `premiumCharCount` because a visitor without access cannot see the paid document at all and so
  cannot work out whether there is more to read or how much (LockedVeil's 「残り○○文字」).
  `character-*` keeps `premiumCharCount` for the same reason.
- [composables/useDiagnosisContent.ts](composables/useDiagnosisContent.ts) fetches the free docs always and the premium ones
  **only when `useEntitlement().entitled` is true** — fetching them unconditionally would just
  produce guaranteed `permission-denied` failures. `fetchPremiumDoc()` still swallows that error
  defensively, since entitlement can change between the check and the read. A missing or
  `status !== '公開'` free doc resolves to `null` and callers fall back to `useDiagnosis`'s hardcoded
  `.text` so the page is never blank.
- Admin editing is [pages/admin/content/index.vue](pages/admin/content/index.vue) (list) and [pages/admin/content/[id].vue](pages/admin/content/%5Bid%5D.vue)
  (per-doc form). The form still shows free and paid fields together; on save it splits them and
  writes **both documents in one `writeBatch`**. For `kin-*` it recombines free+rest into one
  textarea on load and re-splits on save, so the split is invisible to the editor. There is no
  "create new content" concept — slots are fixed and enumerated from `SEALS`/`TONES`.
  [utils/diagnosisContentAdmin.ts](utils/diagnosisContentAdmin.ts) carries a dev-only check that its `tier` metadata agrees with
  `PREMIUM_CHARACTER_FIELDS`; if the two drift, a paid field silently gets saved into the public
  collection.
- Seeding: `seed:characters` / `seed:tones` / `seed:kins` / `seed:celebrities` write to the right
  collection already. `scripts/splitPremiumContent.ts` (`npm run migrate:premium`) is for data that
  predates the split; it is idempotent (skips IDs that already have a premium doc) and supports
  `--dry-run`.

### Member status and the paid-area gate
The paid sections of [pages/result.vue](pages/result.vue), [pages/kin/[sealIndex].vue](pages/kin/%5BsealIndex%5D.vue) and
[pages/kin/[kin]/detail.vue](pages/kin/%5Bkin%5D/detail.vue) are unlocked **per premium document**: `canRead(docId)` in
[composables/useEntitlement.ts](composables/useEntitlement.ts) mirrors `isEntitledFor(docId)` in the rules — not suspended
and (plan == 'paid' or teamId != null or `users/{uid}/unlocks/{docId}` exists). result.vue checks its two `character-*`
docs separately (`sunUnlocked` / `wavespellUnlocked`) and the KIN letter by whether `restText` arrived; the kin pages check
their one doc. `?from=` on the kin pages is no longer part of the gate (the unlock docs already encode which relation
seals / destiny KINs a purchase covers); it only picks which KIN `/plans` offers.

**Single-article purchases** write one `unlocks/{contentDocId}` document per unlocked doc (`unlockDocIdsForKin` in
[utils/checkout.ts](utils/checkout.ts): `kin-N`, the sun/wavespell `character-*`, the 4 relation `character-*`, the 5
destiny `kin-*`) plus a `purchases/kin-N` record for `/account`. Rules can't iterate a purchase list but can `exists()`
a path, which is why the unlock set is materialised per doc rather than stored as an array (this replaced the Phase 2
idea of "a purchase record carries its doc IDs"). Because `character-*` docs are shared by several KINs, a buyer of KIN N
also sees the 太陽の紋章 section of any other KIN with the same seal — accepted.

**【決済モック期間限定】** Until Stripe lands, `/checkout/pay`'s 支払う calls `applyMockPurchase` (plan → 'paid', or the
purchases/unlocks batch) and `/account`'s 解約する（仮） calls `cancelMockSubscription` (plan → 'free'), both **as the
member**. The rules allow this through the users `update` 4th branch (`plan` ∈ {paid, free} + `paidAt` + `paidSource`
only, not while suspended) and owner `create` on `purchases/*` / `unlocks/*` (never update/delete). **Everything a member
writes this way must carry the marker** `paidSource: 'mock'` / `source: 'mock'` — the rules refuse it otherwise — so that
[scripts/resetMockPurchases.ts](scripts/resetMockPurchases.ts) can later undo exactly these and nothing the webhook wrote.
`npm run verify:rules:emulator` covers all of it (49 of the 80 checks; the other 31 cover `achievementTests` / `achievementFeedback` / `achievementTestSettings` / `testResults`, see "Achievement test"). Data written before the marker existed (between #139
and #140, plus anything an admin set to 有料会員) was stamped once with
[scripts/backfillMockMarker.ts](scripts/backfillMockMarker.ts) on 2026-09-23; `setUserStatus` in
[utils/userAdmin.ts](utils/userAdmin.ts) stamps admin-granted 有料会員 too, since nobody pays before Stripe.

**Status is derived, not stored** ([utils/userAdmin.ts](utils/userAdmin.ts)):

| Shown as | Condition | Paid area |
|---|---|---|
Checked in this order:

| Shown as | Condition | Paid area |
|---|---|---|
| 利用停止 | `suspended === true` | locked (free diagnosis still works) |
| 有料会員 | `plan === 'paid'` | unlocked (set by the mock checkout today, by Stripe's webhook later) |
| チーム会員 | `teamId != null` | unlocked |
| 無料会員 | anything else | locked, except docs in their own `unlocks` |

`/admin/users/[uid]` offers 無料会員 / 有料会員 / 利用停止 (`SELECTABLE_USER_STATUSES`); for a member in a team the page shows
チーム会員 in place of 無料会員, because choosing 無料会員 would change nothing while the team is set. After a
change the row's status is re-derived with `userStatus()`, not copied from the radio. `suspended` is admin-only in
[firestore.rules](firestore.rules); `plan` is admin-only **except** for the mock-checkout branch described above.

**Team membership is managed only in `/admin/teams`**, status (suspension) only in `/admin/users`.
Removing a member from their team is how an admin turns チーム会員 back into 無料会員; there is no
status button for it. Keeping one operation in one place is deliberate — putting both in both screens is
what makes it ambiguous which one is authoritative.

**Data model.** One team, one code.

```
referralTeams/{teamId}          admin only. { name, code, note, createdAt, updatedAt }
referralCodes/{code}            get: anyone, list: admin. { teamId, teamName, status }
publicTeams/{teamId}            read: anyone, write: admin. { name, active }   ← 登録ページのチーム選択用
users/{uid}                     plan, suspended        ← 現在の閲覧可否はこの2つで決まる
                                teamId, teamName, entitlementSource,
                                referralCodeId, referralRedeemedAt   ← 紹介経路。teamId があればチーム会員
```

**The code string is the document ID of `referralCodes`.** This is the whole design. Firestore rules
control `get` (fetch by ID) and `list` (query) separately, so opening `get` alone means someone who
already knows a code can validate it, while nobody can enumerate the collection. Storing the code as
a *field* and querying `where('code','==',x)` would require `list`, which would expose every code at
once. It also lets the rules re-check the code server-side via `get()` when a user writes their own
`users` document — the client-side check in [composables/useReferralCodeInput.ts](composables/useReferralCodeInput.ts) is only for the
error message.

Format is `{teamId 3 chars}{random 6}`, no hyphen, e.g. `K7M3QP9XR`, generated in
[utils/referralCode.ts](utils/referralCode.ts) from a 31-character alphabet with `O 0 I 1 L` removed. There is no server, so
**there is no rate limit on code guessing** — the random part is the only defence. Don't shorten it
and don't replace it with something memorable.

**What the rules enforce** (all covered by `npm run verify:rules:emulator`):
- `teamId` *and* `teamName` must match the code document, so a member holding one valid code can't
  claim membership of a different team.
- A member already in a team cannot redeem another code (no switching teams).
- A member **not** currently in a team can redeem — including one an admin removed. Removal is
  un-enrolment, not a ban: someone who knows the code can rejoin. (This was originally "once only,
  ever"; relaxed 2026-09-07 on request.) Rejoining makes them チーム会員 again.
- A **suspended** member cannot redeem at all. Without that, someone an admin suspended could enter
  a code and undo it themselves; only an admin can lift a suspension.
- A **有料会員** (`plan == 'paid'`) cannot redeem either (2026-09-30): subscribers have no referral-code concept, so
  `/account` hides the 紹介コード section for them and the rule refuses the write. 到達度診断テスト is open to them (see
  "Achievement test"); its マイページ entry lives in its own section shown to anyone `entitled`.
- `plan` and `suspended` are admin-only.
- Conditions read `resource.data.get('teamId', null)`, not `resource.data.teamId`. Members created
  before this feature have **no** permission fields at all, and a direct reference to a missing field
  is an evaluation error that fails the whole clause — which is exactly how every pre-existing
  production member was locked out on 2026-09-07. Keep using `get(key, default)` here.

**`publicTeams`** is the world-readable copy of each team's name and whether its code is active, for the
team dropdown on `/signup/referral` and `/account` (team names being public was explicitly accepted). It
never holds the code. [utils/referralTeamAdmin.ts](utils/referralTeamAdmin.ts) writes it in the same batch as
`createTeam`, `renameTeam` and `setCodeStatus` (the latter two use `set` with `merge`, so teams that predate the
collection get created on first edit); `scripts/backfillPublicTeams.ts` creates it for existing teams. The
dropdown's "selected team must match the code" check is client-side only — the rules already require
`teamId`/`teamName` to equal the code document's, so a mismatched team cannot be written anyway. Keep
`redemptionFields()` taking `teamName` from the code document, not from `publicTeams`.

**Who can see a code.** Only admins. `referralTeams` (which holds the admin note) is admin-only, and
`referralCodes` carries only what `/signup` needs to show. The one exception is
`users/{uid}.referralCodeId`, which the owner can read — but that is a code they typed themselves.
A member an admin added to a team never learns the code (`referralCodeId` stays `null`,
`entitlementSource` is `'admin'`).

**The gate itself** is [composables/useEntitlement.ts](composables/useEntitlement.ts). Pages don't compute it. It exposes
`entitled`, `settled` and `suspended`; `settled` covers the auth restore *and* the `users` document
fetch, and pages must wait for it before rendering **either** the unlocked content or LockedVeil, or
an entitled member sees the upsell flash by. Note the opposite rule for truncating body text: that
must default to "truncate" while undecided, otherwise the full text flashes.

**Introducing payment**: see "Payment roadmap (Phase 2)" at the end.

**Where members enter a code** (team + code, both required): [pages/signup/referral.vue](pages/signup/referral.vue)
(registration with a code) and [pages/account.vue](pages/account.vue) (afterwards, for an existing member not in a
team). [pages/signup/index.vue](pages/signup/index.vue) has **no** code field. The inputs are
[components/ReferralCodeFields.vue](components/ReferralCodeFields.vue) over
[composables/useReferralCodeInput.ts](composables/useReferralCodeInput.ts). Non-existent, disabled and
wrong-team codes all show the same message, so the check can't be used to probe which codes exist.
The blur/team-change check deliberately does **not** use `withLoading`: the overlay takes pointer events, so a
blur triggered by pressing the submit button would swallow that very click. Submits still wrap in `withLoading`.
After a successful redemption `/account` always navigates somewhere: the `redirect` it was given, or a
`/result` URL rebuilt from the member's own birthdate.

### Purchase plans and the paywall CTA
Every LockedVeil's 「続きを購入する」 goes to [pages/plans.vue](pages/plans.vue) regardless of sign-in state, via
[composables/usePlansLink.ts](composables/usePlansLink.ts): `/plans?kin=N&redirect=<current page>&name&birth&gender`.
`/plans` shows 有料会員 ￥5,500/月(税込), highlighted as おすすめ, and この記事のみ ￥550(税込) for `kin` (hidden
when there is no `kin`), plus a login link for signed-out visitors (no link to `/signup/referral` here or on `/signup` — that page is reached only by its URL, which is shared with referred members directly). **Until payment ships both buttons do the
same thing**: signed out → `/signup` (with `redirect` and the prefill query), signed in → `redirect`.
**The checkout screens exist but no money moves** (2026-09-23): signed in → `/checkout` (order summary,
[pages/checkout/index.vue](pages/checkout/index.vue)) → `/checkout/pay` (a stand-in for Stripe's hosted page,
[pages/checkout/pay.vue](pages/checkout/pay.vue) — delete it when Stripe lands) → `/checkout/success`
([pages/checkout/success.vue](pages/checkout/success.vue), the future `success_url`); cancel goes back to
`/plans?canceled=1`. Signed out → `/signup` with `redirect=/checkout?…` so registration lands on the order. Plan
names/prices and the query plumbing live in [utils/checkout.ts](utils/checkout.ts); every screen shows
[components/CheckoutMockNotice.vue](components/CheckoutMockNotice.vue). Nothing is written anywhere — `plan` is
server-only in the rules, and the deleted localStorage flag was deliberately not revived. `/checkout` refuses
suspended members, tells team members they need not pay, and tells paid members they already have it, per the Phase 2
rules. `/account` (now titled マイページ) shows the derived plan and a disabled お支払いの管理 button (Customer Portal
later). [pages/legal/tokushoho.vue](pages/legal/tokushoho.vue) is the 特定商取引法 page linked from `/checkout`.

**Legal pages** (2026-11-11): `/legal/terms` (利用規約), `/legal/privacy` (プライバシーポリシー) and `/legal/tokushoho`,
linked from [components/SiteFooter.vue](components/SiteFooter.vue) and from each other ([components/LegalLinks.vue](components/LegalLinks.vue)).
The item layout follows mayadan.jp's privacy policy and /law; mayadan.jp has no 利用規約, so that one was written from the
usual structure of membership/fortune sites, fitted to this app (tiers, referral codes, single-article purchases, the
achievement test). Operator name/contacts and the enactment dates live only in [utils/legalInfo.ts](utils/legalInfo.ts)
(`（準備中）` until decided); prices come from `PLANS`. The privacy policy lists exactly what the app stores (signup fields,
diagnosis inputs incl. non-members' `diagnosisHistory`, test results, purchases) and says no analytics tool is used —
**update it and add `revised` to `PRIVACY_DATES` when that changes** (analytics, Stripe go-live, new collected fields).
[components/LegalConsent.vue](components/LegalConsent.vue) puts the 「〜することで…に同意したものとみなします」 line under the
submit buttons of `/signup`, `/signup/referral` and `/checkout`; its links open in a new tab so the form isn't lost.
In Phase 2, `/checkout`'s お支払いへ進む calls the Cloud Function and `/checkout/success` polls
`useEntitlement().refresh()` until the webhook has written `plan` / `purchases`.

LockedVeil's 「有料エリア 合計○○文字」 is the **sum over every veil currently shown on the page**, and every
veil shows the same number. On `/result` that is `lockedTotalChars` (sun + wavespell when not unlocked — both
count even when they are the same seal — plus the KIN letter when locked), computed with the same conditions as
the veils' own `v-if`s. The kin pages have a single veil, so it is just that veil's count.

### Achievement test (ピッタリ到達度テスト — open to everyone since 2026-11-19)
**2026-11-19 change (supersedes the access rules below where they conflict):** anyone can take it, signed in or not.
[composables/useTestAccess.ts](composables/useTestAccess.ts) now yields `guest` (signed out — takes the sun seal of `?kin=`
passed from `/result`, nothing saved; without `?kin` it points to the free diagnosis) / `free` (無料会員 — own seal, saved) /
`ok` (team/paid) / `suspended`. Everyone but `ok` gets a **blurred** result: `TestResultSheet`'s `locked` renders dummy numbers
(never the real ones) and does not fetch `achievementFeedback`, with a 「結果を見る」 → `/plans` veil; a free member who later pays
sees their saved results. Rules: `achievementTests` and `achievementTestSettings` are world-readable (agreed — the purchase cards
and band names show on the blurred screen); `achievementFeedback` stays team/paid; `testResults` create needs only owner + not
suspended. `/test` no longer has `member-auth` (only `/test/result/[id]` does). Entry points: the header link (always shown)
and [components/TestFloatingCta.vue](components/TestFloatingCta.vue), a fixed bottom bar
[layouts/default.vue](layouts/default.vue) shows once `useLastDiagnosis()` is set (by `/result`) on public non-form pages (`/result` itself had a
second CTA section under 相性診断; removed 2026-11-19 as redundant with the fixed bar). On `/result` the bar stays hidden until the page is scrolled, like the header's `hideUntilScrolled` (2026-11-20); its 「25問・無料」 note was removed. The
seal name and its CMS `archetype` (「赤い月 修道士タイプ」, [composables/useSealArchetype.ts](composables/useSealArchetype.ts)) are
shown large. Purchase cards have a `nonMemberPrice` shown next to the member price.


Added 2026-09-28 as a generated knowledge quiz, **replaced on 2026-09-29** by the instructor's real material: a
per-seal self-assessment questionnaire (docs/到達度診断テスト/{赤系,白系,青系,黄系}.xlsx, one `★紋章名` sheet per seal,
20 seals). A チーム会員 or 有料会員 (i.e. `useEntitlement().entitled`; paid members added 2026-09-30) answers the 25
statements for **their own 太陽の紋章** (sun seal only, agreed 2026-09-29; other seals are not offered) and gets a total out of 100 plus a per-category ratio. No pass mark, no attempt limit, no reward.
Entry points: the site header's 到達度診断テスト link and マイページ (`/account`), both shown only while `entitled` →
[pages/test/index.vue](pages/test/index.vue)
(sun seal + latest result with bars + history) → [pages/test/take.vue](pages/test/take.vue) (all 25 statements on one
page; unanswered ones are highlighted on submit; result screen). Since 2026-10-07 (on request) the statements are shown
**without category headings, in a random order reshuffled on every attempt** (`shuffleOrder()`); only the display is
shuffled — `answers` stays keyed by the `flattenQuestions()` index, so scoring, the stored `answers[25]` order and the
admin answer sheet are unchanged, and the result screen still shows the per-category bars.

- **Format** (mirrors the workbook exactly): 5 categories 思考/行動/人間関係/信念/スキル × 5 statements; three answers
  そう思う/どちらでもない/思わない; each statement has `scores: [4,2,0]` or `[0,2,4]` (the seal-typical answer scores 4).
  Category max 20, total max 100. **「どちらでもない」 costs −1 each, but only once there are 5 or more of them**
  (4 → 0, 5 → −5, 7 → −7; `NEUTRAL_PENALTY_THRESHOLD`). This is the workbook's 「どちらでもない減点」 column and was
  confirmed by the instructor on 2026-09-30 — the first cut wrongly deducted from the first neutral answer; both
  production results at the time had ≥5 neutrals, so no stored total needed correcting. `total = rawTotal + penalty`,
  floored at 0. `npm run verify:scoring` ([scripts/verifyAchievementScoring.ts](scripts/verifyAchievementScoring.ts))
  pins the rule down — run it after touching `scoreTest()`. Scoring is [utils/achievementTest.ts](utils/achievementTest.ts)
  `scoreTest()`; verified against the instructor's hand-scored 赤系の結果.xlsx (that workbook is Google-Form responses
  with real names/birthdates — don't commit derived data from it, and don't seed it).
- **Questions live in Firestore**, `achievementTests/{sealIndex}` (`{ sealIndex, sealName, categories[] }`), readable
  only by team/paid members and admins ([firestore.rules](firestore.rules)) because they are the instructor's material —
  that is why they are not in the bundle. [scripts/extractAchievementTests.py](scripts/extractAchievementTests.py) turns
  the xlsx into [scripts/achievementTests.data.ts](scripts/achievementTests.data.ts) (generated, don't hand-edit);
  `npm run seed:tests[:emulator]` ([scripts/seedAchievementTests.ts](scripts/seedAchievementTests.ts)) writes them,
  idempotent like the other seeds, `--force` to overwrite after fixing the master. `npm run dev` seeds it too.
  Data fixes applied during extraction (all "take the plausible reading"): 白い犬's 「（確認します）」/「（角印します）」
  notes and its trailing 「PDFがおかしい」 memo row dropped; 黄色い星 信念5 takes the post-arrow wording
  「プライドが高い方だと思う。」; 黄色い太陽 人間関係5's 「（赤い竜と違うところです。）」 note dropped; every statement
  ends with 「。」; スキル had no category description in the source, so one was written in the same style. Non-★ sheets
  (赤系 Sheet1 / 「赤い竜 (2)」, 黄系 Sheet9) are work notes and ignored; the A1 titles are copy-paste leftovers, sheet
  names are authoritative. **Admin editing**: [pages/admin/tests/index.vue](pages/admin/tests/index.vue) (20 seals, question
  count, updated date) → [components/AdminTestQuestionsEditor.vue](components/AdminTestQuestionsEditor.vue) edits the category
  descriptions, the 25 statement texts and each statement's scoring direction (「そう思う」が4点 / 「思わない」が4点 — the
  only two shapes the data has), then `setDoc`s the whole document. The 5×5×3 structure is fixed in the UI on purpose:
  `scoreTest()` and the rules' `answers.size() == 25` assume it. Because `seed:tests` skips existing docs, admin edits
  survive re-seeding unless `--force` is passed.
- **Who may take it** is decided in [composables/useTestAccess.ts](composables/useTestAccess.ts) (`signedOut` /
  `suspended` / `notTeam` / `ok`, rendered by [components/TestAccessNotice.vue](components/TestAccessNotice.vue)) and
  mirrored in the rules: `users/{uid}/testResults/{autoId}` `create` requires owner + (`teamId != null` or `plan == 'paid'`) + not suspended +
  `takenAt == request.time` + `sealIndex` 0–19 + `answers.size() == 25` + `total` 0–100; `read` is owner or admin;
  **no update or delete for anyone**. 無料会員 (neither team nor paid) are refused; `achievementTests` reads use the same condition.
- **Results** ([utils/achievementTestResults.ts](utils/achievementTestResults.ts)) store `answers[25]`
  (`'agree'|'neutral'|'disagree'` in `flattenQuestions()` order), `categoryScores`, `neutralCount`, `penalty`, `total`,
  `sealIndex`/`sealName`, one document per attempt. Statement texts are **not** stored; the admin answer sheet re-joins
  them from `achievementTests/{sealIndex}`, so a later fix to a statement shows the new text against the old answer.
  A member who leaves the team keeps their history.
- **Admin**: [pages/admin/users/[uid].vue](pages/admin/users/%5Buid%5D.vue) lists every attempt (total, neutral
  penalty, five category scores) with an expandable answer sheet (statement, answer, points, colour-coded 4/2/0);
  [pages/admin/teams/[teamId].vue](pages/admin/teams/%5BteamId%5D.vue) shows 「紋章 N点（回数・最新日）」 per member,
  filled in after the member list renders (one `testResults` query per member — fine at current team sizes);
  [pages/admin/test-history.vue](pages/admin/test-history.vue) lists **every member's attempts** newest-first via
  `collectionGroup('testResults')` (same cursor pagination as `/admin/history`; name/email/team are joined from `users`
  per page). That query needs two things that ordinary reads don't: the rules' `/{path=**}/testResults` admin-only
  match, and a COLLECTION_GROUP index on `takenAt` — declared as a `fieldOverrides` entry in
  [firestore.indexes.json](firestore.indexes.json) (wired into `firebase.json`), deployed with
  `npx firebase deploy --only firestore:indexes`. Until the index is built the page shows a `failed-precondition` hint
  instead of rows. The override lists the default COLLECTION indexes too, because an override *replaces* the field's
  default single-field indexes rather than adding to them.
- **Result screen** (2026-10-27, from the client's hand-drawn layout): [components/TestResultSheet.vue](components/TestResultSheet.vue),
  shared by `/test/take` right after submitting and [pages/test/result/[id].vue](pages/test/result/%5Bid%5D.vue) (a past attempt,
  linked from `/test`'s latest result and every history row). PC: sun-seal full-body cutout (member's gender, spanning two rows) | TOTAL ％ + the
  five category bars, then the 4 bands with the member's highlighted; below them the per-category feedback full width, then 3
  purchase cards (bands moved to the right column 2026-10-28). Phone: the top row stays two columns (cutout | TOTAL + bars,
  compacted), everything else full width. **Bands** are fixed at 71％以上 / 51〜70％ / 31〜50％ / 30％以下 (`bandIndexFor()` in
  [utils/achievementTestFeedback.ts](utils/achievementTestFeedback.ts)) and apply to the total *and* each category; category ％ is
  score ÷ 20 so it moves in 10％ steps (16pt+ / 12–14 / 8–10 / ≤6). **Feedback text** is per seal × category × band (400 texts) in
  `achievementFeedback/{sealIndex}` (`{ feedback: { thinking: [4 texts in band order], … } }`), edited on
  `/admin/tests?tab=result&sub=seal&seal=N` (see "Admin layout" below); empty texts are just not shown. The first
  drafts were written by Claude from each seal's statements (`scripts/achievementFeedback.data.ts`, `npm run seed:feedback[:emulator]`,
  skips docs that already have text, `--force` overwrites admin edits). **Band names/messages and the purchase cards** (ベーシック /
  オラクル / 攻略ガイド: name, tax-included price as a number, external URL opened in a new tab — only http(s) accepted, Coming soon flag)
  live in one doc `achievementTestSettings/display`, edited in [components/AdminTestDisplaySettings.vue](components/AdminTestDisplaySettings.vue);
  missing fields fall back to `DEFAULT_TEST_DISPLAY_SETTINGS`. The copy above the cards is fixed in the component (on request). Both
  collections use the same read rule as `achievementTests` (`canTakeTest()` in the rules: team/paid, not suspended) — they are the
  instructor's material too.
- **Scroll (巻物)** (2026-11-02, on request): the whole result sheet sits on a parchment scroll. The art is one AI-generated
  image (`assets/images/test-scroll.png`, raw/gitignored like the other originals) that
  [scripts/makeTestScroll.py](scripts/makeTestScroll.py) turns into `assets/images/optimized/test-scroll.webp`: white background
  cut out, rebuilt as top rod 176px / a 400px paper band made vertically seamless / bottom rod 166px, sliced 190px inside the
  gold caps. `.testscroll__paper` draws it with a 9-slice `border-image` (`stretch round`), so the paper grows with the content;
  `--k` scales the rods (.26 phone — the scroll also bleeds 16px into the sheet gutter so the text column stays ~280px — .6
  tablet, .9 desktop). Panels on it are translucent with no shadow. Unroll animation: until `is-open` (feedback/settings
  loaded) the paper is clipped to "two rods touching"; then the clip opens downward while `.testscroll__roller` (the bottom row of
  the same 9-slice) slides down with the edge, and the content fades in at the end. `prefers-reduced-motion` shows it open.
  The clip-path insets are negative on the sides/bottom so the drop-shadow isn't cut into a hard line.
- **Admin layout** (2026-10-28, on request): everything about the test lives on one page, `/admin/tests`, under
  [components/AdminTabs.vue](components/AdminTabs.vue) tabs 出題文 / 結果表示 (`?tab=result`). 結果表示 has a second switch
  共通設定 / 紋章ごと (`?sub=seal`). 出題文 and 結果表示›紋章ごと show the **same seal table** (問題数 or feedback ○/20 + 更新日);
  clicking a seal swaps the table for that seal's editor **in place** (`?seal=N`, no route change) —
  [components/AdminTestQuestionsEditor.vue](components/AdminTestQuestionsEditor.vue) (saves `achievementTests/{N}`) or
  [components/AdminFeedbackEditor.vue](components/AdminFeedbackEditor.vue) (saves `achievementFeedback/{N}`, fields in
  [components/AdminFeedbackFields.vue](components/AdminFeedbackFields.vue)) — with ‹ 紋章一覧 / 前 / 次 in the sticky header and a
  sticky [components/AdminSaveBar.vue](components/AdminSaveBar.vue). Each editor registers
  [composables/useUnsavedGuard.ts](composables/useUnsavedGuard.ts): leaving with unsaved edits (query change, route change,
  unload) asks `confirm()` first. 共通設定 is [components/AdminTestDisplaySettings.vue](components/AdminTestDisplaySettings.vue).
  The title + tabs bar is `position: sticky` (same recipe as `AdminSearchBar`). `/admin/tests/[sealIndex]` and
  `/admin/test-settings` only redirect (`?seal=N`, `?tab=result&sub=seal&seal=N`, `?tab=result`) — the layout went
  separate page → two-pane → inline detail within one day.
- `/test` and `/test/*` are footerless `.paper-page--focus` pages like `/plans`; [layouts/default.vue](layouts/default.vue)
  matches `/test/` by prefix. Styles are the `.testscore*` / `.testbars` / `.testhistory` / `.survey*` blocks at the end
  of [assets/css/paper-theme.css](assets/css/paper-theme.css).

### Admin: teams
**2026-11-19:** the signup team dropdown shows only teams flagged `listed` (team detail → 「登録画面のチーム選択に出す」) plus
「その他」. Choosing a listed team auto-fills its code — so for `listed` teams only, `publicTeams` carries the `code` (anyone can join
those; agreed). 「その他」 accepts any active code and the code decides the team (`OTHER_TEAM_ID`). `publicTeamData()` in
[utils/referralTeamAdmin.ts](utils/referralTeamAdmin.ts) builds the publicTeams doc everywhere. 「コードを再発行する」 (`reissueCode`)
creates a new random code, disables the old one (kept for `referralCodeId` history) and keeps members. `/admin/users/[uid]` can
now pick チーム会員 + a team (same as adding from the team page); applying 無料会員 to a team member removes them from the team.

[pages/admin/teams/index.vue](pages/admin/teams/index.vue) creates teams (name only — `teamId` and code are generated) and
lists them with member counts; [pages/admin/teams/[teamId].vue](pages/admin/teams/%5BteamId%5D.vue) handles the code's
active/disabled state, the team name and note, and adding/removing members by email. Writes live in
[utils/referralTeamAdmin.ts](utils/referralTeamAdmin.ts).

- Creating a team writes `referralTeams` + `referralCodes` in one batch; half-created state would
  mean either an unusable code or a team nobody can join.
- Renaming updates the name in **three** places — the team, the code document and every member's
  `users.teamName`. `teamName` is denormalised onto members because `referralTeams` is admin-only and
  an admin-added member doesn't know the code either, so there is otherwise no path for them to see
  their own team's name on `/account`.
- Member queries are `where('teamId','==',x)` with **no `orderBy`**, sorted client-side, capped at
  `MEMBER_LIST_LIMIT` (500). Adding `orderBy` would require creating a composite index by hand
  before the feature works at all.
- Disabling a code stops new registrations only (and hides the team from the signup dropdown); existing members stay in the team.

### General-user authentication (signup/login)
General visitors can self-register via [pages/signup/index.vue](pages/signup/index.vue) (→ 無料会員) or [pages/signup/referral.vue](pages/signup/referral.vue) (same fields + team + referral code → チーム会員); both use [composables/useSignupForm.ts](composables/useSignupForm.ts) and [components/SignupProfileFields.vue](components/SignupProfileFields.vue) (name/phone/email/password/birthdate/gender → `createUserWithEmailAndPassword` + `updateProfile` for the display name + a `users/{uid}` Firestore doc). The page lives at `pages/signup/index.vue` rather than `pages/signup.vue` because the latter would become the parent route of `/signup/referral` and render instead of it. Members sign in via [pages/login.vue](pages/login.vue) (`signInWithEmailAndPassword`) — both client-side only, on the same shared `$auth` instance as admin login ([plugins/firebase.client.ts](plugins/firebase.client.ts)), and both self-service with **no custom claims involved**, so this can never grant `/admin/**` access. Birthdate/gender reuse the diagnosis form's own inputs (`components/BirthdateSelect.vue` `theme="paper"` / `components/GenderRadio.vue`) and, when arriving via `/plans`, pre-fill from the `name`/`birth`/`gender` query params ([utils/signupLink.ts](utils/signupLink.ts)) — otherwise they start blank/default.

- **State**: [composables/useAuth.ts](composables/useAuth.ts) is a module-level singleton `onAuthStateChanged` subscription (same pattern as [composables/useAdminAuth.ts](composables/useAdminAuth.ts)), exposing `user` and a `ready` flag that flips true once Firebase's initial async session restore has fired — [composables/useEntitlement.ts](composables/useEntitlement.ts) builds on it (its `settled` also waits for the `users` document) so pages never have to `await` [utils/authReady.ts](utils/authReady.ts) themselves.
- **Redirect-back**: the signup pages, `/login`, `/account` and `/plans` read/validate `route.query.redirect` the same way [pages/admin/login.vue](pages/admin/login.vue) does (must start with `/`, must not start with `//`; `safeRedirect()` in [utils/signupLink.ts](utils/signupLink.ts)), default to `/` if absent, and each links to the other while forwarding that same `redirect` query — this is how a visitor who came through `/plans` from `/result` or `/kin/{n}` gets returned to that exact page after signing up or logging in. **They open normally for a signed-in visitor too** (2026-11-12, on request) — they used to auto-`navigateTo(redirectTarget())` when `useAuth()` already reported a user, which bounced a member who opened a shared `/signup/referral` URL to `/` with no explanation, and trapped the browser's back button (back → `/login` → pushed forward again). Signing in or registering there simply switches the session. The post-submit `navigateTo(redirectTarget(), { replace: true })` (also on `/admin/login`) replaces the history entry so back returns to the page before the form, not the form.
- **Firestore**: a `users/{uid}` doc is created at signup with `name`, `phone`, `email`, `birthdate`,
  `gender`, `plan: 'free'`, `suspended: false`, `createdAt` plus the five referral fields (`teamId`,
  `teamName`, `entitlementSource`, `referralCodeId`, `referralRedeemedAt`). **Write the referral
  fields explicitly as `null` when unset** — see [composables/useReferralCodeInput.ts](composables/useReferralCodeInput.ts)'s
  `unaffiliatedFields()`. A missing field is an evaluation error in the rules, not a falsy value, so
  omitting them locks the member out of ever redeeming a code. `plan` is always `'free'` at signup —
  チーム会員 comes from `teamId`, not from `plan`. The owner can read and edit their own
  doc, `isAdmin()` can read any; the owner's `update` rule excludes `plan`/`suspended` and the
  referral fields except via the code-redemption branch.
  There is also a vestigial `entitlement` field on documents created before 2026-09-09. Nothing reads
  or writes it any more — status is derived from `plan`/`suspended`. Don't revive it.
- **What's still missing for real payment**: an automated way to set `plan: 'paid'`. Stripe Checkout
  needs somewhere to receive the webhook, and this app is a serverless SPA on the free Spark plan
  with no Cloud Functions (see "Deployment"), so that flow still needs designing. Everything on the
  reading side is ready — see "Introducing payment" above.
- **Display/logout**: [components/SiteHeader.vue](components/SiteHeader.vue) (rendered on `/`, `/result` and the 到達度診断テスト pages `/test`, `/test/take` — the latter two add `.paper-page--header` to reserve the fixed header's height; see "Two visual worlds" below) shows the signed-in visitor's name (`user.displayName`, set at signup, falling back to `user.email`) + a `#i-user` icon once `useAuth()` reports `ready && user` — both in the desktop `.siteheader__nav` and the mobile `.sitemenu` drawer, since `.siteheader__nav` is CSS-hidden below 900px. The name is a link to `/account` (マイページ); **the header has no logout button** since 2026-09-29 — logging out lives on `/account` (`signOut()` then `navigateTo('/login')`, on request). `useAuth()`'s reactive `user` feeds `useEntitlement()`, which re-locks `/result`/`/kin/{n}` on its own.

### Two visual worlds
The app deliberately uses two unrelated design systems, matching the mockup:
- **Public/user pages** (`/`, `/result`, `/plans`, `/account`, `/signup`, `/signup/referral`, `/login`, `/compatibility`, `/kin/[sealIndex]`, `/kin/[kin]/detail`, `/legal/*`; `layouts/default.vue`) share the "paper" (羊皮紙) theme — `paper-page`/`sheet`/`masthead`/`panel`/`formlabel`/`formfield`/`btn-gold`/`plancard` etc. in [assets/css/paper-theme.css](assets/css/paper-theme.css), serif `font-display`/`font-body` (Cormorant Garamond / Shippori Mincho B1). `/account` was migrated onto this shared theme from an earlier one-off slate/brass style (see the `2026-08-17` comment there); the raw `bg-ink-950`/`gold-*` Tailwind utilities in [tailwind.config.ts](tailwind.config.ts) predate that unification and aren't the current styling mechanism for these pages — check the mockup before assuming either naming scheme is still authoritative.
- **Admin pages** (`/admin/**`, `layouts/admin.vue`) use a neutral, theme-aware (light/dark via `media`) console style with `brass-700` accents, sans-serif body text, and a fixed sidebar. Admin pages set `definePageMeta({ layout: 'admin' })` individually.

Tailwind `darkMode` is `'media'` (follows OS preference), not a manual toggle.

**Admin on phones** (2026-09-23). [layouts/admin.vue](layouts/admin.vue) turns the sidebar into a left drawer below `md`
(768px) with a hamburger top bar, mirroring `SiteHeader.vue`'s drawer (scrim, html+body scroll lock, Esc/route-change
close). The same `<aside>` is the permanent sidebar from `md` up (`md:sticky md:top-0 md:h-screen` since 2026-10-28 — it used to be
`static`, so on long pages it scrolled away together with the content and ログアウト sat at the very bottom of the page), so `inert` is applied only when "below md **and** closed"
(via `matchMedia`) — copying SiteHeader's unconditional `!open` would freeze the desktop sidebar. Every admin list table
is `hidden lg:block` with a `lg:hidden` card list beside it built from
[components/AdminRecordCard.vue](components/AdminRecordCard.vue) (horizontal-scrolling tables were rejected as unreadable
on phones); tablets 768–1023px get cards too because the sidebar leaves no room for 7 columns. Modals get
`max-h-[calc(100vh-2rem)] overflow-y-auto` so their footer buttons stay reachable. Card lists load incrementally
through [composables/useInfiniteScroll.ts](composables/useInfiniteScroll.ts) (`ADMIN_MOBILE_PAGE_SIZE` = 20 per step; a
sentinel `<li>` at the end of the `lg:hidden` list, so it is inert on desktop): `/admin/history` fetches 20-row Firestore
pages on phones and shows all loaded pages stacked, while desktop keeps its 100-row 前へ/次へ pagination — the page size
is fixed at mount from `matchMedia` because cursor pages can't change size mid-way. `/admin/users` and `/admin/content`
have everything in memory and just reveal 20 more cards at a time. The mobile top bar and the
search bars on `/admin/users` and `/admin/content` ([components/AdminSearchBar.vue](components/AdminSearchBar.vue):
one keyword input plus a 詳細検索 icon that opens a modal holding the other conditions as
[components/AdminFilterChips.vue](components/AdminFilterChips.vue) — a row of several controls was too tall to pin on a
phone) are `position: sticky`; that only works because the layout
adds `html.admin-shell` via `useHead` and [assets/css/main.css](assets/css/main.css) switches `paper-theme.css`'s
`html, body { overflow-x: hidden }` (the public pages' iPhone bounce guard, which turns `body` into a scroll container
and silently disables sticky) to `overflow-x: clip` for admin only.
**Do not put Tailwind's `block` class on admin elements**: [assets/css/paper-theme.css](assets/css/paper-theme.css)
defines a public-page `.block { margin-top: 26px; max-width: 720px; margin: auto }` that wins over it (it's loaded after
Tailwind), which is how the hamburger bars first rendered at 0px tall. Existing `mb-1.5 block` labels in admin carry
that stray margin today; use `flex`/`w-full` instead of `block` for anything new.

`/plans`, `/signup`, `/signup/referral`, `/login` and `/account` render **no footer** (`FOOTERLESS_PATHS` in [layouts/default.vue](layouts/default.vue))
and use `.paper-page--focus`, which fills the viewport and centres the content vertically so they fit on one screen
without scrolling. The signup forms go two-column from 768px (`.signupform .formgrid`) for the same reason. On phones
the forms and the stacked plan cards are taller than the screen and still scroll; `justify-content: safe center`
keeps the top from being cut off in that case.

[components/LoadingOverlay.vue](components/LoadingOverlay.vue) spans both worlds and is mounted in all three layouts. It is
driven by [composables/useGlobalLoading.ts](composables/useGlobalLoading.ts), whose `withLoading()` wraps any Firebase call the
visitor is actively waiting on — signup, login, logout, code lookup and redemption, and every admin
write. **Page-load reads are covered too** (since 2026-09-29, on request — the inline 読み込み中… texts were removed so
there is a single loading presentation): reactive waits such as the auth restore, `useEntitlement().settled` and
`useAsyncData` pending, and the admin pages' `loading` refs, go through `useLoadingWhile(key, () => boolean)` (same
file), which begins/ends a keyed wait and clears it on unmount. The one deliberate exception is the free diagnosis
content on `/result` and the kin pages, which renders progressively and is not covered. In-memory "reveal 20 more"
steps of the admin card lists show nothing (there is no wait).

Two things about that component are load-bearing:
- It is **always rendered** and toggled with a class, not `v-if` + `<Transition>`. With a transition,
  a fast round-trip made enter and leave race, leaving the element stuck at `leave-active` — invisible
  at `opacity: 0` but still `position: fixed; inset: 0`, swallowing every click on the page. When
  inactive it sets both `pointer-events: none` and `visibility: hidden` so a stuck state can't block
  input again.
- `withLoading` counts rather than toggling a boolean (so concurrent calls don't uncover each other)
  and force-clears after 20s. Firestore retries writes indefinitely while offline, so an `await` can
  simply never return; an uncoverable screen is worse than a lost spinner.

### Admin pages: only the dashboard is still a mockup
Real and Firestore-backed: [pages/admin/content/**](pages/admin/content) (see above),
[pages/admin/history/index.vue](pages/admin/history/index.vue) (`diagnosisHistory` — every diagnosis/compatibility submission,
logged fire-and-forget from the public site; cursor-paginated),
[pages/admin/teams/**](pages/admin/teams) (see "Admin: teams") and [pages/admin/users/index.vue](pages/admin/users/index.vue).

`/admin/users` lists real members with their status, team and how they joined; `/admin/users/[uid]`
([pages/admin/users/[uid].vue](pages/admin/users/%5Buid%5D.vue)) is where a member is suspended or reinstated (see
"Member status" above). Likewise `/admin/history/[id]` shows one diagnosis record. Both were modals until 2026-09-23;
every admin detail is now a page. The list lives in `users/index.vue`, not `users.vue`, for the same parent-route reason
as `pages/signup/index.vue`. Row building shared by list and detail is in [utils/userAdmin.ts](utils/userAdmin.ts)
(`buildUserRow`, `fetchUserRow`, `userStatusChipClass`). It deliberately **dropped** two
columns the mockup had: 最終ログイン (Firebase Auth's `lastSignInTime` for another user is
Admin-SDK-only, unreachable from a serverless client) and 支払い方法 (no payment yet).

[pages/admin/index.vue](pages/admin/index.vue) (dashboard stats) is still hardcoded `ref()` arrays; edits are lost on
reload. All of `/admin/**` requires a real admin login — see "Admin authentication" below.

### Admin authentication
`/admin/**` requires a Firebase Auth session carrying the `admin: true` custom claim. There is no server anywhere in this app — everything happens client-side, following Firebase's own recommended pattern for custom-claims-based RBAC (Security Rules as the actual enforcement layer, not a hidden/CSS-only check):

- **Route protection**: [middleware/admin-auth.global.ts](middleware/admin-auth.global.ts), a global Nuxt route middleware. It early-returns for any non-`/admin/**` path and for `/admin/login` itself (checked via `to.path === '/admin' || to.path.startsWith('/admin/')`, deliberately not a bare `startsWith('/admin')`, which would also match an unrelated future route like `/admin-something`). For everything else it awaits [utils/authReady.ts](utils/authReady.ts)'s `authReady()` (Firebase Auth's one-time async initial-session restore — `auth.currentUser` is unreliably `null` until this resolves, even for an already-signed-in user), then reads `auth.currentUser` **live** (not a cached value) and checks the `admin` claim via `getIdTokenResult()`, redirecting to `/admin/login?redirect=<path>` if either check fails.
- **Login**: [pages/admin/login.vue](pages/admin/login.vue) (layout: `admin-plain`, no sidebar) calls `signInWithEmailAndPassword` directly against the client Firebase Auth SDK, then immediately checks the `admin` claim on the freshly-signed-in user and shows a specific "not an admin" message (rather than deferring that check to the middleware's next run, which could race a just-completed sign-in) before `navigateTo()`-ing to the original destination.
- **Display/logout**: [composables/useAdminAuth.ts](composables/useAdminAuth.ts) is a module-level singleton reactive `onAuthStateChanged` subscription, used only by [layouts/admin.vue](layouts/admin.vue) to show the signed-in email and drive the ログアウト button (`signOut()` + redirect to `/admin/login`) — **not** used by the route guard itself, to avoid the two listeners racing each other.
- **Authorization is enforced twice, independently**: the middleware above gates page rendering, but the real security boundary is [firestore.rules](firestore.rules)'s `isAdmin()` helper (`request.auth != null && request.auth.token.admin == true`), used on `diagnosisContent` writes and on `diagnosisHistory` reads (`diagnosisHistory` holds real visitor PII — name/birthdate/gender — so unlike `diagnosisContent`, which stays publicly readable since it's shown to anonymous site visitors, it's admin-only in both directions) — a client-side guard alone would just be UI polish, easily bypassed by calling the Firestore SDK directly from devtools; the rule is what actually rejects an unauthorized read/write. `diagnosisHistory` **creates** stay open to anyone, unauthenticated — those are submitted by ordinary site visitors via the diagnosis form, not admins.
- **Bootstrapping an admin account**: there's no signup UI (`/admin/**` is invite-only by design) — use `npm run admin:create[:emulator] -- --email=... --password=...` ([scripts/createAdminUser.ts](scripts/createAdminUser.ts), mirrors the seed scripts' emulator-vs-real-project branching). Idempotent: re-running just re-asserts the `admin:true` claim without touching the password unless `--reset-password` is also passed. Custom claims only take effect on the user's *next* ID-token refresh — sign out/in again after granting.
- **General end-user auth is a separate, independent system** from all of the above — see "General-user authentication" above. It shares the same Firebase `$auth` instance and the same [utils/authReady.ts](utils/authReady.ts)/singleton-subscription pattern, but has no custom claims and no admin middleware involvement (`middleware/admin-auth.global.ts` only ever looks at `/admin/**` paths). Because the app has a single shared Auth instance, a browser tab can only be signed in as one Firebase user at a time — general and admin sessions don't coexist, same as before this was added.

### Firebase config
Firebase web config is read from `NUXT_PUBLIC_FIREBASE_*` env vars in [nuxt.config.ts](nuxt.config.ts) `runtimeConfig.public.firebase`, with the actual project's values hardcoded as fallback defaults (not secret — this is the public web SDK config, safe to expose client-side, and since there's no server, it's baked into the client bundle at `npm run generate` time rather than read at request time). The Firebase project is `mayachannel-34fd5` (see [.firebaserc](.firebaserc)). `FIREBASE_SERVICE_ACCOUNT_KEY` (in the gitignored `.env`, generated manually from Firebase Console → Project Settings → Service Accounts) holds the Admin SDK credential used **only** by local, never-deployed scripts — the seed scripts and [scripts/createAdminUser.ts](scripts/createAdminUser.ts) — read directly via `tsx --env-file=.env`, not through Nuxt's `runtimeConfig`.

### Deployment
**2026-12-29: Hosting は GitHub Actions で自動公開になった** — [.github/workflows/deploy-hosting.yml](.github/workflows/deploy-hosting.yml) が main への push ごとに `npm ci` → `npm run generate` → Firebase Hosting(live)へ出す(鍵は Secrets の `FIREBASE_SERVICE_ACCOUNT_MAYACHANNEL_34FD5`)。出すのは Hosting だけなので、`firestore.rules` を変える変更は **main に入れる前に** 手で `npx firebase deploy --only firestore:rules` を出すこと(下の「Order matters」の順番を守るため)。

[nuxt.config.ts](nuxt.config.ts) sets `ssr: false` — a fully static SPA, no server, no Cloud Functions. `npm run generate` (which sets `NITRO_PRESET=static` — deliberately not baked into `nuxt.config.ts` itself, since that specific preset breaks `nuxt dev` with a `No entry found in rollupOptions.input` crash; see the comment in `nuxt.config.ts`) produces `.output/public` only (every route is the same empty shell; vue-router resolves paths entirely client-side after hydration) and makes the build fail loudly if a `server/api/**` route is ever reintroduced, rather than silently building something `nuxt dev` runs but the static output can't serve. [firebase.json](firebase.json)'s `hosting.rewrites` sends every path (`**`) to `/index.html` (a standard SPA catch-all, not a function target) and declares the `firestore` block; deploying needs `firebase deploy` (include `--only firestore:rules` after any `firestore.rules` change — it's not redeployed automatically just because the app is). This exists specifically to stay on Firebase Hosting's free "Spark" plan — Cloud Functions (the previous deployment target, via `nitro.preset: 'firebase'`) require the paid "Blaze" plan even to enable the necessary APIs, confirmed by an actual failed `firebase deploy` (`Error: ...must be on the Blaze (pay-as-you-go) plan`).

**Order matters when rules and data change together.** Deploy the rules *first*, then migrate, then
the app. (The 2026-09-23 gate change was rules-first too: deploying the app first would have shown free members
unlocked content the rules still allowed; rules-first briefly showed LockedVeil to everyone, which is the safe side.)

```bash
npx firebase deploy --only firestore:rules
npx firebase deploy --only firestore:indexes   # firestore.indexes.json を触ったときだけ(初回は 2026-09-29)
npm run migrate:premium            # 移行が必要なときだけ。--dry-run で件数を先に確認できる
npm run backfill:public-teams      # publicTeams 導入時に一度だけ。--dry-run 可
npm run generate && npx firebase deploy --only hosting
```

Migrating first would move documents into a collection that has no rule yet, and the catch-all
`match /{document=**} { allow read, write: if false }` would make them unreadable to everyone —
admins included — until the rules land. Between the migration and the app deploy the live site
degrades gracefully (paid sections just don't render); it never leaks.

## Payment roadmap (Phase 2)
Agreed on 2026-09-17; Phase 1 (tiers, `/plans`, referral signup, `from`, page-wide char count) is implemented.
Prices are tax-included.

- **有料会員** ￥5,500/月: reads everything.
- **記事の単体購入** ￥550 (one-off), unit = one KIN. Buying KIN N unlocks: `/result` for KIN N in full
  (太陽の紋章 and ウェイブスペル premium items + the KIN letter), `/kin/N/detail`, and — only when opened with a
  valid `from=N` — the 4 relation pages and the 5 destiny-number pages linked from KIN N's result. Purchases
  require being signed in. Suspension overrides purchases.
- **チーム会員** stays as today: in a team ⇒ reads everything.
- **Infrastructure**: Stripe Checkout needs a webhook, which needs a server — the plan is Firebase Blaze +
  Cloud Functions (Checkout session creation, webhook, Customer Portal). Only the server writes
  `users/{uid}.plan = 'paid'` and purchase records `users/{uid}/purchases/kin-{N}`.
- **Rules / client gate: done** (2026-09-23) — `isEntitledFor(docId)` + `users/{uid}/unlocks/{docId}` + `canRead(docId)`,
  see "Member status and the paid-area gate". What remains is moving the *writes* server-side: the webhook writes
  `plan`/`paidAt` and the `purchases`/`unlocks` batch exactly as `applyMockPurchase` does today (without the `mock`
  markers), and the 【決済モック期間限定】 rules branch goes away.
- **Go-live order** (agreed 2026-09-23 — nobody paid for what the mock granted, so it must all be revoked):
  1. `npx firebase deploy --only firestore:rules` with the 【決済モック期間限定】 branch and the owner `create`s on
     `purchases`/`unlocks` removed (members can no longer grant themselves anything).
  2. `npm run reset:mock-purchases -- --dry-run`, then `npm run reset:mock-purchases`: every `paidSource == 'mock'` member
     goes back to 無料会員 and every `source == 'mock'` purchase/unlock is deleted. Team members are untouched
     (`teamId`), and so is anything without the marker.
  3. `npm run generate && npx firebase deploy --only hosting` with the webhook-backed checkout.
- **Also done**: `'paid'` is selectable in admin, `/plans` routes into `/checkout`.
- **Screens already built** (2026-09-23): `/checkout`, `/checkout/pay` (mock, to be deleted), `/checkout/success`,
  `/legal/tokushoho` (skeleton), plan display on `/account` — see "Purchase plans and the paywall CTA".
- **Still undecided**: behaviour after cancelling (e.g. readable until period end), the contents of
  特定商取引法に基づく表記 (the page exists with placeholders), refund policy.
