# Job Auto Applier

Privacy-first Chrome extension (Manifest V3, TypeScript) that fills job-application forms on **any** career site from a profile you keep once, highlights anything it is unsure about, and **never submits for you**.

## Install & run
```bash
npm install
npm run build          # → dist/
npm test               # 150 tests (field mapping, detection, filling, parsing)
npm run mock           # optional: serves tests/mocks at http://localhost:5173
```
Chrome: open `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `dist/` folder.

### Try it on a mock application
1. Click the toolbar icon → **Create profile**, fill in a few fields (name, email, phone, current CTC, notice period, Yes/No answers) and save.
2. `npm run mock`, open `http://localhost:5173/shot2-buttons.html` (or any other mock page).
3. Click the extension → **Analyze Form** (overlay shows `field → profile.path · confidence`) → **Autofill Application** → review the summary → **Fill**. Amber badges need a glance; click them for *Use value / Enter manually / Ignore*.
4. `icims-ajax.html` demonstrates multi-step: click *Next*, then *Continue Autofill* appears.

## How it works
```
popup ──inject/commands──▶ content script (per frame)
                              detector → mapper → values → filler → overlay
                              │ asks (messages only)
                              ▼
                        service worker ── chrome.storage.local (profile, resume, API keys)
                              └── AI providers (optional; blocked in Local-only mode)
```
| Module | Role |
|---|---|
| `shared/taxonomy.ts` | Normalised field taxonomy + synonym dictionary. Add a field type = add one entry. |
| `content/detector.ts` | Finds inputs, selects, textareas, radio/checkbox groups, **Yes/No button groups**, ARIA comboboxes, open shadow roots. Collects name, id, type, placeholder, aria, autocomplete, `<label>`, preceding text (table/grid/flex layouts), fieldset/legend, headings, select options, data-* attributes. |
| `content/mapper.ts` | Hybrid mapping engine (below). Pure, offline. |
| `content/values.ts` | Profile → concrete value for that field (phone national vs international, weeks vs days, date formats, skill-years lookup). Never guesses: missing data stays empty. |
| `content/options.ts` | Picks the right option: `India` ↔ `IN`/`IND`/`India (Republic of)`, `6 yrs` ↔ `5-7 years`, `30 days` ↔ `15 days or less/30 days/60 days`, Yes/No ↔ "I am authorized…". |
| `content/filler.ts` | Framework-safe filling: prototype value setter (defeats React's value tracker) + `focus/input/change/blur`; radios, checkboxes, button groups, async custom dropdowns, tag inputs. |
| `content/overlay.ts` | Closed Shadow-DOM badges/popovers/toasts built with `createElement` (no `innerHTML`). |
| `content/content.ts` | Orchestration, debounced MutationObserver for dynamic/multi-step forms, reports to popup. |
| `content/job.ts` | JSON-LD/heading job extraction, skill detection, optional profile match score. |
| `background/service-worker.ts` | Only component that sees API keys; serves context to content scripts; AI calls. |
| `ai/providers.ts` | `AIProvider` interface + OpenAI / Anthropic / Gemini / Ollama. |
| `shared/resume.ts`, `options/extract.ts` | Local resume text extraction (PDF via bundled pdf.js, DOCX via fflate, TXT) + heuristic parser; user reviews before anything is saved. |

### Field-mapping strategy
1. **L1 rules** – `autocomplete` tokens, `type=email/tel`, option-set shape (genders, countries), skill-question regex (“years of experience with *Java*”).
2. **L2 synonyms** – each signal (label, aria, name, id, placeholder, attrs, nearby text, section) contributes a probability (exact ≈0.7–0.92, whole-word contains ≈0.5–0.85, scaled by specificity); signals are combined noisy-OR → 0–99. Negative words (`referral`, `preferred`…) suppress look-alikes (referral email ≠ email).
3. **L3 semantic** – concept-normalised token overlap (`remuneration`, `compensation`, `CTC`, `pay` → salary; `expectation(s)`/`desired` → expect).
4. **L4 optional LLM** – only for fields still <70%, only sends label/placeholder/options (never profile values), result capped at 79% so it is always reviewed.

Bands: **90–100** fill · **70–89** fill + highlight · **<70** not filled, offered *Enter manually / Ignore*. Salary, work-authorization, sponsorship, consent and demographic answers are capped at 89 so you always see them.

### Security & privacy model
- Permissions: `activeTab`, `scripting`, `storage`. No static host access: the page is touched only when you click the icon. Optional (user-granted) origins: all sites for *Always-on*, and the one AI provider you choose.
- Profile, resume and keys live in `chrome.storage.local`, set to `TRUSTED_CONTEXTS`: **content scripts and web pages cannot read it**; they get only what the service worker hands them for the current tab.
- Local-only mode (default) disables all network use. Delete-all wipes everything.
- No `eval`/`Function`/remote code; CSP `script-src 'self'`; DOM built via `createElement/textContent`; messages are origin/sender-checked.
- Never touches password, card, CVV, SSN, Aadhaar, PAN, passport, bank, OTP fields. No personal data is logged.
- Legal/consent checkboxes are **never ticked** unless their text matches a phrase you explicitly whitelisted. Demographic questions are never answered.
- Never clicks Submit/Next, never solves CAPTCHAs, never invents experience (skill years come only from what you entered).

## Known limits (browser-imposed, stated honestly)
- **File inputs**: browsers don’t let extensions silently upload. JobFill shows *Use my default resume* on the field; the attach happens on your click.
- **Cross-origin iframes** can’t be read without host permission. Without *Always-on*, only frames Chrome lets the injection reach are filled; the popup tells you how many were skipped.
- Closed shadow roots and canvas-rendered forms are invisible to any extension.
- Highly customised widgets (e.g. multi-chip “How did you hear” pickers) may need *Enter manually*; they’re reported as “could not fill automatically”, never crash.
- PDF parsing quality depends on the PDF; scanned images (no text layer) can’t be parsed (paste text instead). pdf.js worker loading was not exercised in a real browser in my test run — if it fails you still get the file saved and the paste-text fallback.
- Heuristic resume parsing is best-effort by design: it is always a review step.
- Tests run in jsdom (React’s value tracker is emulated); verify on real sites before shipping to the Web Store.

## Phases map
1 generic engine · 2 profile (options page) · 3 detection/scoring · 4 site-specific hints via `data-automation-id`/`data-*`/`formcontrolname` signals (no per-site code needed; add adapters only for true outliers) · 5 resume · 6 AI layer · 7 job analysis · 8 tests + hardening.

## Data persistence (v1.1)
- Profile, settings and documents (resume, cover letter, up to 5 additional files) live in `chrome.storage.local` with `unlimitedStorage`. They survive page refreshes, browser restarts and updates, and are removed only when you press Remove / Delete all.
- The manifest contains a fixed public `key`, so the extension ID is always `beecjfnmffljilcogmgnijjodmpdhmll` — loading the extension from a different folder (e.g. after unzipping a new version) no longer creates a "new" extension with empty storage. (Chrome derives the ID from the folder path when there is no key; that is the most likely reason data seemed to vanish.) The first time you load this version the ID changes once, so enter data again or restore a backup.
- **Settings → Your data → Export / Import backup** saves everything (never API keys) to a JSON file.
- Removing the extension in `chrome://extensions` always deletes its data — export a backup first.
- A file chosen on the job site itself cannot survive a page refresh (browser rule); click **Attach file** again — your saved documents remain available.

## Highlighting
Fields are no longer highlighted when filling. You only see (1) a red marker on a field that could not be filled and (2) an **Attach file** button on upload fields. Everything else is summarised in the popup. **Analyze Form** is an explicit debug overlay with a Clear button.
