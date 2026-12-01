# Resume Builder – Frontend

Web app for the Resume Builder: landing pages, resume and cover-letter editor, job tracker, user area (`/user`) and admin console (`/admin`).

## Stack

| Item | Version (from `package.json`) |
| --- | --- |
| Next.js (App Router) | 16.3.0 |
| React / React DOM | 19.2.8 |
| TypeScript | ^5 |
| Tailwind CSS | ^4 (`@tailwindcss/postcss`) |
| State | zustand ^5.0.3 |
| Drag and drop | @dnd-kit/core ^6.3.1, @dnd-kit/sortable ^10.0.0 |
| Animation / 3D | gsap ^3.15.1, lenis ^1.3.27, three ^0.187.0 |
| DOCX export | docx ^9.16.0 |
| Icons | lucide-react ^0.484.0 |
| Lint | eslint ^9, eslint-config-next 16.3.0 |

## Port and health check

- **Port:** `3000` (set in the `dev` and `start` scripts; production binds to `0.0.0.0`).
- **Health check:** the frontend has no dedicated health route. Check it through the proxy, which returns the backend health:

```bash
curl http://localhost:3000/rb-api/health
# {"ok":true}
```

  A `200` on `http://localhost:3000/` also confirms the Next server is up.

## Prerequisites

- Node.js 20 or newer (the Dockerfile uses `node:20-bookworm-slim`).
- npm.
- The backend running on port 4000 (see `resume-builder-backend`). The backend needs PostgreSQL and Redis, which the project's `docker-compose.yml` provides as Docker containers.

## Environment setup

Copy the example file and fill in the values:

```bash
cp .env.example .env.local
```

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | API base URL used by the browser code (`src/lib/api.ts`; falls back to `http://127.0.0.1:4000`). |
| `API_INTERNAL_URL` | URL the Next server uses to reach the API for `/rb-api/*` (falls back to `http://127.0.0.1:4000`). |

Never commit `.env` or `.env.local`.

## Install, run and build

```bash
npm install          # install dependencies
npm run dev          # development server on :3000
npm run build        # production build
npm run start        # production server: next start --port 3000 --hostname 0.0.0.0
npm run lint         # eslint
```

Production start used on the Windows host (after `npm run build`):

```bat
node node_modules\next\dist\bin\next start --port 3000 --hostname 0.0.0.0
```

## How the frontend talks to the backend

The browser calls `/rb-api/*` on the same origin. The route handler `src/app/rb-api/[...path]/route.ts` forwards each request to the backend at `API_INTERNAL_URL` (default `http://127.0.0.1:4000`). This keeps one public origin, so a single tunnel or domain on port 3000 is enough.

```
Browser -> :3000 /rb-api/*  ->  Next route handler  ->  backend :4000
```

Other behaviour:

- `src/proxy.ts` sets a per-request nonce Content-Security-Policy and redirects `/admin` pages without the admin session cookie to the admin sign-in.
- `next.config.ts` adds security headers (nosniff, frame deny, referrer policy, HSTS) and redirects old paths (for example `/dashboard`) to `/user/...`.

## Folder structure

```
frontend/
├── public/            static assets
├── scripts/           helper scripts
├── src/
│   ├── app/           routes: admin, user, login, register, print, r, rb-api, ...
│   ├── components/    admin, auth, editor, landing, resume
│   ├── hooks/
│   ├── lib/           API clients and utilities
│   ├── shared/
│   ├── store/         zustand stores
│   └── proxy.ts       CSP nonce and admin guard
├── next.config.ts
├── Dockerfile
└── package.json
```
## Landing templates: adding or changing one

The landing gallery and the editor's template picker show a thumbnail per template. Each
thumbnail is a screenshot of the **real** `ResumeCanvas` render of that template's starter resume,
so what a user picks is exactly what they get in the editor, preview, PDF and share link.

Where things live:

- `src/lib/landingTemplates.ts`: the card (`id`, name, `image: /templates/<id>.webp`, `layoutKey`,
  `templateId: tmpl-landing-<id>`).
- `src/shared/templateStarter.ts` ? `LANDING_PRESETS[<id>]`: the design. Use the reusable options
  rather than one-off CSS: `sectionHeadingStyle` (`underline`, `icon-line`, `numbered`, `banner`,
  `centered-rule`, `ruled-center`), `entryLayout` (`side-meta`, `stacked`, `date-left`),
  `listColumns` (1–4 column bullet grid for skills/languages/certificates/interests),
  `contactLayout` (`row`, `grid`), `titlePlacement`, `photoPosition`, `headerSettings`,
  `skillsLayout`, `hideSkillGroups`, `hideLanguageBars`, `hideLanguageLevel`,
  `hideCertificationDetails`, `hideLogos`, `hideExperienceDescription`, `sectionTitles`.
  The columns (`leftColumnIds` / `rightColumnIds`) are also the starter's section list: sections
  not in a column are left out of a new resume.
- `src/shared/templateContent.ts` ? `TEMPLATE_SAMPLES[<id>]`: the starter text. Keep it to the
  page count in `EXPECTED_PAGES` (`src/lib/templateFingerprint.ts`, default 1 page).
- Mirror both shared files into `resume-builder-backend/src/shared/`.

Steps:

1. Add the card, the preset and the sample (same `id` everywhere).
2. Start the frontend (`npm run build && npm run start`, or `npm run dev`).
3. `npm run templates:thumbs` (or `npm run templates:thumbs -- <id>`). It opens
   `/template-preview/<id>`, writes `public/templates/<id>.webp|png` and updates
   `public/templates/manifest.json` (fingerprint + printed page count). It also writes the small
   carousel copies `public/templates/thumbs/<id>-560.webp` and `<id>-280.webp`.
4. Rebuild / redeploy the frontend (Next serves `public/` from the build).
5. `npm test` in the backend runs `src/lib/templateThumbs.test.ts`. It fails when a landing
   template has no real-render thumbnail, when its preset or starter text changed after the
   thumbnail was made, or when the starter prints on more pages than expected.

If you change how the canvas draws templates (CSS or markup), bump `RENDER_VERSION` in
`src/lib/templateFingerprint.ts` and rerun step 3.


## Tools: Audio Noise Remover

| Route | What |
|---|---|
| `/tools/audio-noise-remover` | Tool page, "Remove noise" mode |
| `/tools/ai-voice-cleaner` | **Retired.** Permanent redirect (308) to `/tools/audio-noise-remover` (`next.config.ts`) |

- **Header menu:** `src/components/nav/ToolsMenu.tsx`. Add new tools to `src/components/nav/tools.ts`; the landing nav, the tool pages and the mobile menus all read from it. The app sidebar has a **Tools** link too.
- **Page:** `src/components/tools/audio/` (`AudioToolPage`, `AudioCleaner`, `Waveform`, one CSS module). API client: `src/lib/audioApi.ts`.
- **Modes:** a 2-way selector — **Remove noise** and **All voices** (`conversation`: meetings and rooms with several or far-away talkers; gentle 8–12 dB, nothing gated). Under the strength slider a hint shows the cap, e.g. "noise down up to 15 dB" (`maxReductionDb()` in `src/lib/audioLimits.ts`, same table as the backend README).
- **One file at a time:** if an upload gets **409** (the user's earlier file is still processing, e.g. started in another tab), the panel says "Your earlier file is still processing", follows that job's progress, and offers **Cancel it & upload new file** (DELETE, then the picked file uploads) or **Cancel earlier file**. On page load the tool also asks `GET /audio/jobs/active`, so a job started elsewhere is shown and can be canceled.
- **Flow:** upload with progress → queued → steps → Before/After players with an A/B toggle → download. Logged-out users are sent to `/login?next=/tools/...`.
- **Drop zone:** a click anywhere in the upload box (icon, text, empty space) opens the file picker; "browse files" is plain text inside it, so there is one handler and no double open. The inner part is a `role="button"` with a tab stop: **Enter/Space** opens the picker and the whole zone gets a focus ring (`.drop:has(.pick:focus-visible)`). Drag and drop still works. Elements marked `data-no-pick` (the remove ✕ button, the login links, the hidden input) never open it (`shouldOpenPicker()` in `src/lib/playbackSpeed.ts`).
- **Playback speed:** the result player and the Example card have a compact **Speed** pill: 0.75×, 1×, 1.25×, 1.5×, 2× (default 1×). One speed covers Before and After, so it carries over A/B switches and changes live while playing. `applySpeed()` sets `playbackRate`, `defaultPlaybackRate` (kept after a new `src`) and `preservesPitch` with the `webkitPreservesPitch` / `mozPreservesPitch` fallbacks, so voices keep their pitch. Keyboard: Tab to the current speed, ←/→ (↑/↓, Home/End) to change. Component: `SpeedControl.tsx`, CSS module only (no inline styles). Tests: `src/lib/playbackSpeed.test.ts`.
- **Example (Before/After):** the empty result panel plays a 10 s demo (`public/tools/demo/before|after.webm`, MP3 fallback, ~60–75 KB each, `preload="none"`). One clip plays at a time and switching keeps the position. It hides once a job starts. Peaks: `demoPeaks.ts`.
- **Hero:** centered 1180 px container aligned with the header (two columns, 20 px gap). The badges sit beside the character on wide screens and in a row under him below 1100 px, so they never cover him.
- **Limits:** up to 100 MB · 20 min (`src/lib/audioLimits.ts`; the page reads the real values from `/audio/capabilities`). Long files show chunk progress from `chunks.done/total`: the step text reads "Denoising · Part 3 of 19" and the hint "Part 3 of 19 · ~40s left" (`progressHint()`).
- **Hourly limit:** 10 finished files per hour per user (admin / owner accounts are not limited; canceled or failed files don't count). When it's reached, the panel shows the API's wait time, e.g. "Try again in ~12 min".
- **Layout:** the two tool columns never overlap. Long file names end with "…", mode buttons wrap to two lines, and the sticky header turns solid when you scroll. Checked at 100% and 110% zoom from 375 to 1920 px.
- **Performance:** the waveform is drawn on a canvas from server-computed peaks (no audio decoding in the browser). The strength slider is sent as a whole number 0-100 (the API rejects anything else with 400). Previews stream straight from short-lived **signed links** (`previews` in the job, 5 min) with `preload="metadata"`: no blob download, nothing re-fetched on each play (the browser uses Range requests and the private cache). Pause and Cancel stay clickable while a track loads. When a link is about to expire or fails, the player gets a fresh one and resumes at the same position. Previews are mono MP3, 48 kbps, never bigger than the source. The character art is one 65 KB WebP.
- **CSP:** `media-src 'self' blob:` added for the players. The page uses no inline styles.
- **Uploads:** `next.config.ts` sets `experimental.proxyClientMaxBodySize = "110mb"`. The `/rb-api` proxy allows **60 minutes** for `POST /audio/*` (env `AUDIO_UPLOAD_TIMEOUT_MS`, minimum 60 s). Node's own 5-minute `requestTimeout` would cut a slow 100 MB upload, so production starts with `node --require ./server-timeouts.cjs node_modules/next/dist/bin/next start ...`; the preload sets `requestTimeout` to the upload timeout + 60 s (tested in `src/lib/serverTimeouts.test.ts`).
- **Note:** Cloudflare quick tunnels cap request bodies at about 100 MB, so a file right at 100 MB may be refused at the edge (413) before it reaches the app.

Backend details (engine, endpoints, limits, setup): `resume-builder-backend/README.md` → *Audio tool*.

> The **AI Voice Cleaner** is fully retired: its page, menu and sitemap entries, and the **Voice clean** mode button (voice EQ + −16 LUFS loudness) inside Remove Background Noise. The API treats an old `mode=voice` upload as plain noise removal.

## Tools hub & PDF tools

24 PDF tools in 6 groups (iLovePDF-style), **all live**. 19 run fully **in the browser** (files never leave the device; the server only counts tasks for the plan limits). 5 upload the file to our API, which processes it and deletes it right away: **Repair, Protect, Unlock** (qpdf) and **Word to PDF, Excel to PDF** (LibreOffice).

| Route | What |
|---|---|
| `/tools/audio-noise-remover` | Tool page, "Remove noise" mode |
| `/tools/ai-voice-cleaner` | **Retired.** Permanent redirect (308) to `/tools/audio-noise-remover` (`next.config.ts`) |

- **Header menu:** `src/components/nav/ToolsMenu.tsx`. Add new tools to `src/components/nav/tools.ts`; the landing nav, the tool pages and the mobile menus all read from it. The app sidebar has a **Tools** link too.
- **Page:** `src/components/tools/audio/` (`AudioToolPage`, `AudioCleaner`, `Waveform`, one CSS module). API client: `src/lib/audioApi.ts`.
- **Modes:** a 2-way selector — **Remove noise** and **All voices** (`conversation`: meetings and rooms with several or far-away talkers; gentle 8–12 dB, nothing gated). Under the strength slider a hint shows the cap, e.g. "noise down up to 15 dB" (`maxReductionDb()` in `src/lib/audioLimits.ts`, same table as the backend README).
- **One file at a time:** if an upload gets **409** (the user's earlier file is still processing, e.g. started in another tab), the panel says "Your earlier file is still processing", follows that job's progress, and offers **Cancel it & upload new file** (DELETE, then the picked file uploads) or **Cancel earlier file**. On page load the tool also asks `GET /audio/jobs/active`, so a job started elsewhere is shown and can be canceled.
- **Flow:** upload with progress → queued → steps → Before/After players with an A/B toggle → download. Logged-out users are sent to `/login?next=/tools/...`.
- **Drop zone:** a click anywhere in the upload box (icon, text, empty space) opens the file picker; "browse files" is plain text inside it, so there is one handler and no double open. The inner part is a `role="button"` with a tab stop: **Enter/Space** opens the picker and the whole zone gets a focus ring (`.drop:has(.pick:focus-visible)`). Drag and drop still works. Elements marked `data-no-pick` (the remove ✕ button, the login links, the hidden input) never open it (`shouldOpenPicker()` in `src/lib/playbackSpeed.ts`).
- **Playback speed:** the result player and the Example card have a compact **Speed** pill: 0.75×, 1×, 1.25×, 1.5×, 2× (default 1×). One speed covers Before and After, so it carries over A/B switches and changes live while playing. `applySpeed()` sets `playbackRate`, `defaultPlaybackRate` (kept after a new `src`) and `preservesPitch` with the `webkitPreservesPitch` / `mozPreservesPitch` fallbacks, so voices keep their pitch. Keyboard: Tab to the current speed, ←/→ (↑/↓, Home/End) to change. Component: `SpeedControl.tsx`, CSS module only (no inline styles). Tests: `src/lib/playbackSpeed.test.ts`.
- **Example (Before/After):** the empty result panel plays a 10 s demo (`public/tools/demo/before|after.webm`, MP3 fallback, ~60–75 KB each, `preload="none"`). One clip plays at a time and switching keeps the position. It hides once a job starts. Peaks: `demoPeaks.ts`.
- **Hero:** centered 1180 px container aligned with the header (two columns, 20 px gap). The badges sit beside the character on wide screens and in a row under him below 1100 px, so they never cover him.
- **Limits:** up to 100 MB · 20 min (`src/lib/audioLimits.ts`; the page reads the real values from `/audio/capabilities`). Long files show chunk progress from `chunks.done/total`: the step text reads "Denoising · Part 3 of 19" and the hint "Part 3 of 19 · ~40s left" (`progressHint()`).
- **Hourly limit:** 10 finished files per hour per user (admin / owner accounts are not limited; canceled or failed files don't count). When it's reached, the panel shows the API's wait time, e.g. "Try again in ~12 min".
- **Layout:** the two tool columns never overlap. Long file names end with "…", mode buttons wrap to two lines, and the sticky header turns solid when you scroll. Checked at 100% and 110% zoom from 375 to 1920 px.
- **Performance:** the waveform is drawn on a canvas from server-computed peaks (no audio decoding in the browser). The strength slider is sent as a whole number 0-100 (the API rejects anything else with 400). Previews stream straight from short-lived **signed links** (`previews` in the job, 5 min) with `preload="metadata"`: no blob download, nothing re-fetched on each play (the browser uses Range requests and the private cache). Pause and Cancel stay clickable while a track loads. When a link is about to expire or fails, the player gets a fresh one and resumes at the same position. Previews are mono MP3, 48 kbps, never bigger than the source. The character art is one 65 KB WebP.
- **CSP:** `media-src 'self' blob:` added for the players. The page uses no inline styles.
- **Uploads:** `next.config.ts` sets `experimental.proxyClientMaxBodySize = "110mb"`. The `/rb-api` proxy allows **60 minutes** for `POST /audio/*` (env `AUDIO_UPLOAD_TIMEOUT_MS`, minimum 60 s). Node's own 5-minute `requestTimeout` would cut a slow 100 MB upload, so production starts with `node --require ./server-timeouts.cjs node_modules/next/dist/bin/next start ...`; the preload sets `requestTimeout` to the upload timeout + 60 s (tested in `src/lib/serverTimeouts.test.ts`).
- **Note:** Cloudflare quick tunnels cap request bodies at about 100 MB, so a file right at 100 MB may be refused at the edge (413) before it reaches the app.

Backend details (engine, endpoints, limits, setup): `resume-builder-backend/README.md` → *Audio tool*.

> The **AI Voice Cleaner** is fully retired: its page, menu and sitemap entries, and the **Voice clean** mode button (voice EQ + −16 LUFS loudness) inside Remove Background Noise. The API treats an old `mode=voice` upload as plain noise removal.

## Tools hub & PDF tools

24 PDF tools in 6 groups (iLovePDF-style). **11 are live (Batch A)** and run fully **in the browser**: files never leave the device, the server only counts tasks for the plan limits.

| Route | What |
|---|---|
| `/tools` | Public showcase: hero, PDF mega-menu bar, grouped grid (6 colored sections), how it works, Free/Pro note, audio tool card |
| `/tools/pdf/<slug>` | Public page per tool: live tools get an **Open tool** button, the rest show **Coming soon** |
| `/user/pdf-tools` | Signed-in grid of all tools (sidebar **PDF Tools · NEW**) |
| `/user/pdf-tools/<slug>` | The tool itself (live tools only; others link back to the grid) |

Logged-out clicks on a live tool go to `/login?next=/user/pdf-tools/<slug>`.

| Group | Tools (B = browser, S = server) |
|---|---|
| Organize PDF | `merge` · `split` · `remove-pages` · `extract-pages` · `organize` · `scan` (camera / photos, auto paper crop, Scan/B&W/Gray/Color filters) — all B |
| Optimize PDF | `repair` (S) |
| Convert to PDF | `jpg-to-pdf` (B, EXIF orientation honoured) · `word-to-pdf` (S: DOC/DOCX/ODT/RTF/TXT) · `excel-to-pdf` (S: XLS/XLSX/ODS/CSV) |
| Convert from PDF | `pdf-to-jpg` (B, ZIP for many pages) · `pdf-to-word` (B, best-effort DOCX: paragraphs, headings, bold, RTL) · `pdf-to-powerpoint` (B, one image slide per page) · `pdf-to-excel` (B, **Beta**: table columns from text positions) |
| Edit PDF | `rotate` · `page-numbers` · `watermark` · `crop` · `pdf-editor` (**Edit Text** of existing text, text, images, shapes, freehand, highlight / underline / strike, comments, whiteout, layer order, undo / redo) · `forms` (fill fields, add text fields / checkboxes) — all B |
| PDF Security | `unlock` (S) · `protect` (S, AES-256) · `sign` (B: draw / type / upload, self-sign only) · `compare` (B: side-by-side text diff + PDF report) |

Removed on purpose (links redirect to `/tools` or `/user/pdf-tools`): AI tools, Redact, Compress, HTML to PDF, PDF/A, OCR, PowerPoint to PDF. `/tools/pdf/edit` and `/tools/pdf/edit-pdf` are **308** redirects to `/tools/pdf/pdf-editor`.

- **Data:** one list in `src/components/nav/tools.ts` (`PDF_TOOL_GROUPS`, `PDF_TOOLS`, `findPdfTool`, `REMOVED_PDF_SLUGS`). The backend copy of the catalog + limits is `resume-builder-backend/src/shared/pdfTools.ts`; keep the slugs in sync. To add a tool: set `live: true` in both, add its runner under `src/components/pdf/runner/tools/` and register it in `PdfToolRunner.tsx` (server tools use `ServerTools.tsx`, which uploads to `POST /pdf-tools/run/:tool`).
- **Header:** the **Tools** dropdown and mobile menus link each PDF group plus **All PDF tools**. On `/tools` and the tool pages, `PdfNavBar` shows **Merge PDF · Split PDF · Convert PDF ▾ · All PDF tools ▾** (hover with a mouse or click, Esc/outside click closes, accordion under 860px).
- **Engine (lazy, only on tool pages):**
  - `src/lib/pdf/ops.ts` → `pdf-lib` operations, run in a **Web Worker** (`pdf.worker.ts`, main-thread fallback). Input bytes are transferred, not copied.
  - `src/lib/pdf/pdfjs.ts` → `pdfjs-dist` thumbnails/previews (queued, small canvases, 14 MP cap). Its worker is copied to `public/pdfjs/pdf.worker.<version>.min.mjs` by `scripts/copy-pdf-worker.mjs` (runs on `predev` / `prebuild`; the folder is git-ignored).
  - `fflate` builds ZIPs (Split, PDF to JPG) and the hand-written Office files (`src/lib/pdf/office.ts`: DOCX / XLSX / PPTX for PDF to Word / Excel / PowerPoint, in `convert.ts`).
  - Editor / Forms / Sign / Compare: `src/components/pdf/editor/*` (lazy) + a second worker `src/lib/pdf/edit/edit.worker.ts` (pdf-lib + `@pdf-lib/fontkit`). Text uses subset Noto Sans (Latin) and Noto Naskh Arabic (Urdu / Arabic, shaped, RTL runs with numbers kept in order) from `public/fonts/pdf/` (OFL, ~120 KB each, fetched only when a text needs them); signature fonts Great Vibes / Sacramento / Caveat (woff). Comments are real PDF `/Text` annotations; fields are real AcroForm fields. Compare uses a Myers diff on words (`src/lib/pdf/diff.ts`).
  - Landing and other pages load none of this (landing JS ~234 KB gz, +1 KB). A tool page loads ~650 KB gz extra the first time a file is opened (pdf.js + its worker + pdf-lib worker), then it is cached.
- **Security (QA run 14):** `next` 16.4.6 (BUG-1501), `pdfjs-dist` 6.5.438 opened with `isEvalSupported: false` and `enableXfa: false` (BUG-1503; documents are freed with `closeDoc()` = `loadingTask.destroy()` in pdf.js 6), `overrides` for `sharp` ≥ 0.35.6 and `source-map-js` ≥ 1.2.2. `npm audit --omit=dev` = 0.
- **Limits (Free vs Pro):** `GET /pdf-tools/limits` gives per-tool limits for the user's plan; before each task the browser checks them and calls `POST /pdf-tools/usage`, which re-checks on the server and records the task (server tools are checked and recorded by `POST /pdf-tools/run/:tool` on the upload itself; failed tasks are not counted). A blocked task opens the **Upgrade your plan** popup (Free vs Pro table). Defaults: browser tools Free 25 MB / 10 tasks per hour, Pro 100 MB / 200 per hour; server tools Free 10 MB / 3 per hour, Pro 50 MB / 30 per hour; files per task (Free/Pro): Merge 10/20, JPG to PDF and Scan 20/20, Rotate / Page numbers / Watermark 1/20, Compare 2 — **Pro is capped at 20 files per task** (BUG-1753, owner). Admins have no limits. Edit them in **Admin → Settings → PDF Tools limits** (0 tasks/hour = unlimited; a tool can be switched off).

### Edit PDF → Edit Text (BUG-1601)

The **Edit Text** toggle in the editor toolbar finds the PDF's existing text and shows it as dashed boxes at the original positions. Click a box to edit it in place (Esc reverts the box; **Undo all text edits** resets every box).

- **Detection** (`src/lib/pdf/edit/textblocks.ts`): pdf.js `getTextContent` (opened with `fontExtraProperties: true` so font names are known). Runs on the same baseline with the same style and a gap ≤ 0.9 em make a line; lines with the same style, same left x and a 1.0–1.75 em step make a block (paragraph). Whitespace-only runs are skipped, so table columns stay separate. Right-aligned numbers and RTL lines get right alignment. Colours are sampled from a page render (background = most common colour on the box border, text = most common strong colour inside).
- **Fonts:** closest match from the PDF font name: sans → Arimo (Arial metrics), serif → Tinos (Times metrics), mono → Courier, Urdu / Arabic → Noto Naskh Arabic, Noto Sans for missing glyphs. Bold is kept; italic is a 12° slant.
- **Save** (`src/lib/pdf/edit/content.ts`, `ops.ts`): the edited text is **removed from the page content stream** (a tokenizer tracks CTM / Tm / Tc / Tw / Tz / TL / Tf / Ts and glyph widths from `/W`, `/Widths` or the standard-14 AFM metrics). Removal is **glyph by glyph**: every glyph whose centre lies in an edited line is replaced by an equal TJ advance, glyphs outside stay, so operators that run past the line and partly covered lines are handled and every other byte of the stream stays the same. Type3 fonts (`/Widths` × `/FontMatrix`), text inside Form XObjects (the page gets a private edited copy of the form under a new name; other pages keep the original), content streams shared by pages (copied first) and the `/ActualText` of removed marked-content spans are covered. Unreferenced objects are garbage-collected before saving, so the removed strings are not left in the file bytes either. Then the new text is drawn with an embedded subset font at the same baseline and alignment. Files grow by a few KB (the subset font).
- **Never hidden old text (BUG-1707):** after saving, `src/lib/pdf/edit/verify.ts` re-reads the result with pdf.js; if an edited box still extracts old words, or the worker could not measure a glyph (fonts with unknown widths), that page is rendered (about 180 dpi, annotations left live) and **flattened to an image** by the worker (`flattenPages`): its old content, fonts and forms are dropped, the new text is put back as invisible text so it stays searchable, and the user sees a note naming the flattened pages.
- **Shaping (Urdu / Arabic, also fixes Add text):** `src/lib/pdf/edit/shape.ts` shapes with **HarfBuzz** (`harfbuzzjs` 1.6.4, wasm) and embeds a Type0 font with one CID per glyph+text so `/ToUnicode` gives the right text when copying or extracting (`ٹیسٹ` stays `ٹیسٹ`). HarfBuzz is copied to `public/hb/1.6.4/` by `scripts/copy-pdf-worker.mjs` (git-ignored) and loaded by the edit worker only when text is saved. If it cannot load, Latin text still uses fontkit, but saving Urdu / Arabic stops with a clear error ("the text shaper did not load… nothing was saved", BUG-1709) and the next save retries the load. nginx caches `/hb/<version>/` for a year (BUG-1710).
- **Text tool, Urdu / Arabic placement (BUG-1640):** the saved text now sits where the editor shows it (within ~2 pt). Both use the same rules: a paragraph's direction comes from its first strong letter (CSS `unicode-bidi: plaintext`), **Auto** alignment (the default, `align: "start"`) means the paragraph's start side (right for Urdu); **Left / Center / Right** are physical in both the editor and the PDF (BUG-1703), wrapped lines keep their paragraph's direction, and runs are ordered with a small UAX #9 implementation (`bidiSegments` in `shape.ts`: digits after Urdu text stay inside the right-to-left run, e.g. "Hello QA سلام 123" shows as "Hello QA 123 سلام"). Characters missing from the Noto Naskh subset (`( ) - ?`) and spaces come from Noto Sans, as with the browser's font fallback, instead of empty boxes.
- **Access:** Free users can use Edit Text within the normal PDF limits (default). **Admin → Settings → PDF Tools limits → "Edit Text is Pro only"** switches it to Pro: Free users then see the Upgrade popup and the API answers `403 PDF_LIMIT reason: pro_feature`. Edit Text runs in the browser, so this is a **soft gate** (BUG-1708): the app and the usage check enforce it, but a modified browser could still edit text locally. A hard gate would need server-side saving.
- **Known limits:** scanned PDFs have no text layer (nothing to detect; OCR is not included). PDFs with a broken `/ToUnicode` (e.g. some Chrome-made Urdu PDFs) show garbled text in the box; retype it. No rewrap: line breaks are the ones you type. Rotated / vertical text is not detected. Fonts are closest matches (e.g. Calibri → Arimo), no real italic face.
- **Tests:** `npm run test:edit-text` (`scripts/test-edit-text.mjs`, fixtures in `tests/fixtures/edit-text/`): removal from the stream, untouched bytes identical, no bloat, Urdu round trip through `pdftotext` when poppler is installed.

### Parity Batch 1 (QA run 15/16)

- **Password-protected PDFs (BUG-1686):** browser tools ask for the password (`UnlockPrompt` in `frame.tsx`; in Merge and other multi-file tools for each locked file, with **Ignore this file**, and the action waits until every locked file is unlocked or ignored); it is checked with pdf.js first, then the file is unlocked once by the server Unlock tool (one Unlock task, upload deleted) and the tool continues with the unlocked copy.
- **Batch (BUG-1685):** Rotate, Add page numbers and Add watermark take several PDFs when the plan allows more than one file per task (default Free 1, Pro 20; Admin → PDF Tools limits). The first file is previewed, the same settings go to every file, the results come back as one ZIP.
- **PDF to JPG → Extract images (BUG-1676):** the pictures inside the chosen pages at their own size (`src/lib/pdf/extractImages.ts`, pdf.js decoded images; the same image object is saved once).
- **PDF to PowerPoint → Editable text (BUG-1679, default):** each slide is the page drawn without text as the background picture plus one real text box per line / column (font family, size, bold and colour sampled from the page). "Pictures only" keeps the old behaviour.
- **PDF to Word layout (BUG-1680):** two-column pages become a Word section with two real columns (header / footer lines stay full width), in reading order. Text laid out in a grid (short lines whose pieces start at 2+ positions at least 3 em apart, e.g. a skills list or table cells) becomes a borderless Word table. Fonts are kept: the most used font is the document font, others are set per run (Carlito → Calibri, Caladea → Cambria, Arimo / Helvetica → Arial, Tinos → Times New Roman, others by family name); italic is kept. Indents are kept, a line with a right-aligned date gets a right tab stop, Urdu / Arabic paragraphs keep their side of the page (Word's bidi left / right are start / end, handled in `office.ts`), body text uses the "Body Text" style. Floating text boxes are still written as normal paragraphs.
- **Sign PDF (BUG-1664):** Initials and Company stamp (round or square, two lines, ink colour) next to Signature, a Name field, and SVG upload. SVGs are cleaned with an allow-list (`src/lib/pdf/svgSafe.ts`: no scripts, event handlers, foreignObject, external links or CSS imports), drawn only through `<img>` and turned into a PNG.
- **PDF Forms (BUG-1683):** Radio (options with the same group), Dropdown (choices), Signature field (`/FT /Sig`) and a Required switch; **Detect fields automatically** on flat PDFs (underscore blanks, `☐` / `[ ]` boxes, "Label:" at the end of a line).
- **Compare → Content overlay (BUG-1682):** both files on top of each other (red only in the original, blue only in the changed file).
- **Watermark in Urdu / any script (BUG-1673):** HarfBuzz-shaped Noto fonts, extractable.
- **Result card:** the label matches the file type (BUG-1689), "Continue with" opens the result in the next tool (BUG-1690), the download starts once by itself and the button says "Download … again" (BUG-1705); a rejected file type is explained (BUG-1645).
- **Edit PDF:** Edit Text is switched off when a new file is loaded (BUG-1706).
- **Tests:** `node scripts/test-edit-text.mjs` (removal, Type3 / Form XObject / shared stream / ActualText / unknown widths, Urdu, alignment, extraction).

### Parity Batch 2 (QA run 15/16)

- **Digital signature (BUG-1665):** Sign PDF → *Also add a digital signature (self-signed certificate)*. The visual signature is made in the browser, then the file is signed on the server (`POST /pdf-tools/sign/digital`, PAdES / `ETSI.CAdES.detached`, optional Reason). The UI says plainly that the certificate is **self-signed**, not issued by a CA, shown as "not trusted" by readers and **not a qualified e-signature**; *Download my certificate* gives the public certificate (PEM + SHA-256 fingerprint).
- **Sign: copy to pages (BUG-1666):** the selected signature / initials / stamp / text can be copied to *All pages*, *All pages but the last*, *Last page* or custom pages (`1-3, 6`). Copies are separate items; one Undo removes them all.
- **Saved signatures (BUG-1692):** kept on this device per account (`localStorage` `rb_sigs:<user id>`, PNG data URLs only, at most 6 / 1.5 MB), with Remove and a *Remember on this device* switch (off = nothing is stored).
- **Failed tasks give their slot back (BUG-1646):** a browser task that throws calls `POST /pdf-tools/usage/:id/failed` (own task, ≤ 10 min old, ≤ 5 per hour).
- **JPG to PDF (BUG-1691):** rotate each image; *Merge all images in one PDF* off = one PDF per image (ZIP). **Merge:** rotate each file.
- **Page numbers (BUG-1669):** font (Arial / Times / Courier), **B / I / U**, custom text (`{n}` = number, `{p}` = page count, e.g. `Page {n} of {p}`), Single / Facing pages (left / right swap on even pages), *Don't number the cover*, margin Small / Recommended / Big (16 / 28 / 48 pt) or a custom value.
- **Watermark (BUG-1672):** font, B / I / U, rotation incl. 180° / 270°, layer *Over* or *Below the content* (below = drawn first, so text on the page stays on top).
- **Protect (BUG-1693 / 1681 / 1627):** password strength meter; *Advanced*: allow comments, form filling, page assembly separately, plus an optional permissions (owner) password; passwords up to 128 characters.
- **Split by size (BUG-1674):** *By size* mode, max MB per file; pages stay in order and each file takes as many pages as fit (a single larger page gets its own file and is reported).
- **Edit PDF (BUG-1660 / 1661 / 1662 / 1644):** Link tool (web / mail address or a page; only `https:`, `http:` and `mailto:` are written), *Bookmarks & attachments* (outline items for any page; up to 5 files / 10 MB embedded); text **italic** and **underline**; rotate text, images, shapes and symbols (slider or ↻ 90°); Ctrl+C / Ctrl+V copy the selected item (pasted on the page in view); Squiggly underline, Highlighter pen (freehand, see-through), Symbols ✓ ✗ ● ○ ★ → (vector paths, `src/lib/pdf/edit/symbols.ts`); Undo is last-in-first-out (a comment's text belongs to its "add comment" step).
- **Organize (BUG-1521):** Home / End move the focused page to the start / end without Alt (Alt + arrows move one step); every move is announced ("Moved from position 3 to position 6 of 6").
- **Remove pages (BUG-1694):** Shift-click selects a range.
- **SEO (BUG-1634 / 1635):** `sitemap.xml` lists every live `/tools/pdf/*` page; `/tools` and every tool page have Open Graph / Twitter tags and a generated 1200 × 630 card (`app/tools/og.tsx`, `opengraph-image.tsx`); `/login` and `/register` have one H1 (only the visible slider panel uses `h1`).
- **Scan to PDF (BUG-1684):** orientation (Auto / Portrait / Landscape), margin (None / Small / Big) and *Merge all scans in one PDF* (off = one PDF per scan, ZIP).
- **Tests:** `e2e/b2.mjs` (Playwright, local stack).

## Fix batch R17 (QA run 17)

- **Edit Text verify (BUG-1721):** the "old text still there?" check compares whole words and takes the new text's words out first, so Khan → Khanzada or "QA test" → "QA-edited" no longer flattens the page.
- **Old values in metadata (BUG-1722):** after an Edit Text save the same replacements are made in the document title / subject / keywords / author, bookmark titles and comment text (`src/lib/pdf/edit/scrub.ts`); old words without a replacement are removed, and XMP metadata that still mentions an old value is dropped. The result note says where ("The old text was also replaced in the document title and 1 bookmark").
- **Letter-spaced text (BUG-1725):** text drawn with character spacing is detected with its real words ("QA-Spaced Name Zubair", not "Q A - S p a c e d"), taken from the page's text operators.
- **Editable PowerPoint, Urdu (BUG-1724):** RTL text boxes are written in logical order as one run (fallback-font pieces such as ہ / ے join the main run), with Times New Roman as the complex-script face, so PowerPoint and LibreOffice show joined words.
- **Forms auto-detect, drawn fields (BUG-1723):** drawn lines after a label become text fields on the line, empty drawn squares become checkboxes and large empty boxes become multi-line text fields (`pageShapes` in `src/lib/pdf/edit/detectFields.ts`).
- **Build version:** `public/version.json` (`{ sha, builtAt }`, `Cache-Control: no-store`) is written by `scripts/write-version.mjs` before every build. In Docker pass `--build-arg GIT_SHA=$(git rev-parse HEAD)` (compose: `FE_GIT_SHA`). `GET /rb-api/version` returns the backend and frontend SHAs together.
- **Edit Text, mixed Urdu line (BUG-1726):** an edited box is shaped with the box's own direction (an Urdu box stays right to left even when the new line starts with "QA-"), like the preview. Right-aligned text keeps the original right edge; a longer line moves right just enough not to start left of the page's text margin (`minX`). Preview, editor box and saved PDF use the same rule (`rightShift` in `edit/types.ts`).
- **Edit Text alignment (BUG-1703):** the box being edited has **Start / Left / Center / Right** buttons above it (Start = right for Urdu, left for English). An alignment-only change is saved too (`editChanged`).
- **Batch on 1-file plans (BUG-1685):** Watermark, Rotate and Page numbers always show "Batch: add more PDFs (same settings, up to N on Pro)" when Pro allows more than one file; adding a file on Free opens the upgrade popup.
- **Password prompt contrast (BUG-1727):** the unlock card is always light, so its text uses fixed dark colours (17.9:1, 10.4:1 and 7.6:1, WCAG AA).

## Fix batch R19 (QA run 20)

- **Tools switched off in Admin (BUG-1517):** `GET /rb-api/pdf-tools/status` (public, no-store) gives each tool's on/off state; `src/components/pdf/toolStatus.ts` keeps it in the browser (refreshed on focus and every 30 s, and from the signed-in limits). A switched-off tool is left out of `/tools`, the PDF menus and the dashboard list; its public page shows "Switched off" and a message instead of the Open / Log in button; `/user/pdf-tools/<tool>` shows the same note instead of the file picker. Browser-only tools also check on Run (client pre-check + `POST /pdf-tools/usage`), and the server refuses them (403 `PDF_TOOL_UNAVAILABLE`), so an open page cannot run a switched-off tool.
- **Admin toggle state (BUG-1754):** the PDF limits card takes the saved state from the save response (both the table save and the Edit Text switch), reads with `cache: "no-store"`, and clears the cached plan limits and tool states in the tab; the admin and user PDF API answers are `Cache-Control: no-store`.
- **Large server uploads (BUG-1752):** server tools upload with XHR (`src/lib/pdf/serverUpload.ts`): "Uploading 12 of 40 MB · about 25 s left", then "Processing on our server…", then the download progress. The slow part was the network path, not qpdf (40 MB: qpdf 1.3 s on EC2; HTTP/1.1 upload 3 MB/s vs HTTP/2 120 KB/s) — see the backend README for the nginx change.
- **Pro files per task (BUG-1753, owner):** Pro takes at most 20 files per task in every multi-file tool; the Admin field stops at 20, the server refuses more, and the pricing cards / tools page say "up to 20 files per task". Free limits are unchanged.

### R19 also: QA run 21 items
- **1761**: letter-spaced headings keep their word gaps in Word / PPTX ("KEY ACHIEVEMENTS", not "KEYACHIEVEMENTS"). Chrome draws each glyph as its own operator and the word gap as a " " operator, so `pageText` also matches against the joined operator stream; 3+ single capitals ("K E Y") count as letter-spaced (`src/lib/pdf/text.ts`).
- **1744**: PDF to Word shows the same "N lines of text could not be read from this PDF" note as PDF to PowerPoint (`pdfToWord` returns `note`).
- **1763**: "Unlock and continue" is AA in both states: #fff on #c0262d (5.9:1); disabled #334155 on #e2e8f0 (8.4:1) with no opacity fade.
- Not in R19: 1760, 1762. Test: `e2e/r19c.mjs`.

## Fix batch R20 (QA run 22)
- **1761** (reopened): pdf.js can give a heading as "K E Y AC H I E V E M E N T S" (kerned pair). `glyphStream` (edit/textblocks.ts) rebuilds the page text from the glyph x positions (moveText / TJ step minus the glyph advance, Type3 fontMatrix aware): a gap much wider than the typical letter gap of that text object, or a real space glyph, is a word break. The glyph's own unicode wins over pdf.js `isSpace` (some Type3 fonts put a letter on code 32).
- **1754** (reopened): the admin PDF limits card keeps the newest save response outside the component; a load whose GET started before the latest save (slow request or re-mount) uses the saved state instead. Switches / inputs are locked while saving.
- **1772**: the admin tool switch has a static accessible name (the tool title) plus `aria-checked`.
- **1771**: the /tools hero counts only tools that are on ("23 of 24 tools are live right now.").
- Backend **1770**: `/pdf-tools/sign/digital` refuses a switched-off Sign for admins too (403 `PDF_TOOL_UNAVAILABLE`, same as `/usage` and `/run/:tool`).
- Test: `e2e/r20.mjs`.

## Fix batch R21 (QA run 23)
- **1780**: capital headings that pdf.js gives with some letters already merged ("AWA R D S", "L A N G UAG E S", "P R OJ E C T S") are rebuilt from the glyph positions too (pieces of 1-3 capitals, at least half single letters) -> AWARDS, LANGUAGES, PROJECTS in Word / PPTX.
- **1781** (1771 follow-up): the server-rendered /tools hero says "24 PDF tools."; the live count ("All 24 tools are live." / "23 of 24 tools are live right now.") appears once the browser has the tool status.

## Fix batch R22 (QA run 24)
- **1760**: the "below the content" watermark warning also catches ReportLab pages: `paintsBackground` stops at the first glyph actually drawn, not at an (empty) `BT`.
- **1762**: editable PPTX paint-out covers only the glyph ink inside each text item's box (+1 px), not the padded line box; lone symbols (★ badges, icon glyphs) stay in the picture, copied from the full render. Type3 text (font names carry no weight) gets bold from ink density (>= 1.3x the page's typical baked text).
- **Edit Text Urdu save refused** (shaper did not load): checked before the task is recorded (`useTask` `before` hook + worker op `shaperReady`), so no hourly task is used.
- Test: `e2e/r22.mjs`, `e2e/b1b.mjs` (1709 + no usage POST).

## Fix batch R23 (QA run 25)
- **1790** (regression from R22): the lone-symbol rule in editable PPTX is limited to pictographs (`\p{Extended_Pictographic}`, ★, ✓ …) and never applies on a line with Arabic-script text, so Urdu punctuation (':' '،' '؛' '۔' '؟') stays in its text box.
- **1762** bold: Type3 weight = mean horizontal stroke width / font size (independent of letter spacing and size), compared with the page's body text (character-weighted median); >= 1.2x is bold. resume-A4 page 1: name, subtitle, 6 headings, job titles and companies bold; body text regular.
- Browser checks are now in `tests/e2e/` (see its README).

## Fix batch R24 (QA run 25b)
- **1791**: no bold estimate on Arabic-script runs (their joined strokes do not compare with Latin text).
- **1792**: one weight decision per style group (font, size, colour): the group's mean stroke width, so e.g. all teal semibold lines (companies, university) get the same weight.
- ™ / © / ½ stay as typed: NFKC is only applied to Arabic presentation forms and Latin ligatures (U+FB00-FB06).

## R24b: QA test hook
- `?qa_noshaper=1` on an Edit PDF page makes the Urdu / Arabic shaper count as "did not load" in that tab (sessionStorage `rb_qa_noshaper`, survives in-app navigation); `?qa_noshaper=0` clears it. Client only (`src/lib/pdf/qaHooks.ts`), never sent to the server, no effect on other tabs / users. Test: `tests/e2e/r24b.mjs`.

## Fix batch R25 (QA run 25c)
- **1793**: editable PPTX weight groups (font, size, colour) are decided once for the whole document (the first page with that style decides), so the same style has the same weight on every slide.
- **1794**: the R24b `?qa_noshaper` hook is removed; Edit PDF clears a leftover `rb_qa_noshaper` sessionStorage key on load. `tests/e2e/r24b.mjs` is skipped (needs `RB_QA_HOOK_BUILD`).

## Fix batch R18 (QA runs 18 and 19)

- **Protect password length (BUG-1733):** at most 127 UTF-8 bytes (AES-256 R6), checked in the UI and on the server; Urdu letters take 2 bytes ("about 60 Urdu letters").
- **Already-signed PDFs (BUG-1734):** Sign PDF warns when the file already has a digital signature (a `/ByteRange`), and the digital-signature option is switched off for it; the API refuses it too (409 `ALREADY_SIGNED`), so an earlier signature is never broken silently.
- **Saved signatures (BUG-1731):** "Remember on this device" is off by default (opt-in, `rb_sigs_on`), and sign-out (`clearToken`) removes every `rb_sigs:*` entry.
- **OG images (BUG-1730):** `force-static` + `dynamicParams = false`: built once for the 24 tools, served with `Cache-Control: public, max-age=86400`; unknown slugs are 404.
- **Page-number tokens (BUG-1737):** `{p}` = total pages of the document (as on iLovePDF), `{r}` = pages numbered, `{rf}` = last number printed; the preview uses the same values as the output.
- **Watermark below the content (BUG-1732):** when the page paints its own background (a full-page fill or image, e.g. browser / Word exports and scans) the tool warns that a watermark below the content will not show (`src/lib/pdf/background.ts`).
- **Remember off keeps saved signatures (BUG-1750):** turning "Remember new signatures on this device" off only stops saving new ones; signatures saved earlier stay (remove one with its ×). The checkbox is shown above the list, also before the first signature.
- **Protect password counter (BUG-1751):** no silent `maxlength` cut; the fields show `used / 127 bytes` and a warning (and block Protect) when the password is too long.
- **Editable PowerPoint of browser-made PDFs (BUG-1744):** Chrome / Skia PDFs (and our own resume exports) use Type3 fonts, which are drawn as paths, so the "no text" background still showed the text. The converter now finds such lines (the background still has ink where the text is) and paints them out with the colour around the line; the text colour is measured against that colour (no more white boxes). Lines whose letters cannot be read back from the PDF (unmapped glyphs, e.g. Urdu in Chrome PDFs) are left in the picture, not turned into garbage text, and the result says how many. Presentation forms are normalised (NFKC).
- **Letter-spaced headings in Word / PowerPoint (BUG-1745):** the converters use the same detection as Edit Text ("S U M M A RY" becomes "SUMMARY").
- **Comments after Edit Text (BUG-1740):** when a comment's text is scrubbed, its saved appearance (`/AP`, e.g. a FreeText box) is removed too, so readers draw the new text.
- **Document properties (BUG-1741):** every text property is scrubbed, custom ones too (only Producer, Creator, the dates and Trapped are left alone).
- **Forms auto-detect (BUG-1742 / 1743):** no fields from icons (small curvy paths, or with paths inside), table borders (lines that meet a perpendicular line), captions above a table, or a pale rule after a heading (pale lines need a "Label:"); the label must be close to the line (≤ 60 pt). Urdu labels are looked for right of the line, and Urdu checkbox labels left of the box; Chrome's one-letter-per-item Urdu is joined first. Labels with unreadable letters get a generic name (`text_3`).
- **Long Urdu replacements (BUG-1746):** a right-aligned edited line stays between the page's text margins; when it does not fit, the text is made smaller (down to 60 %).

## Site pages: Privacy, Terms, Contact

| Route | What |
|---|---|
| `/privacy` | Privacy Policy: data collected, cookies (essential, preferences, analytics, marketing), audio deleted after 1 h, retention, account deletion, contact |
| `/terms` | Terms of Service: accounts, your content, acceptable use, tools/AI, plans, deletion, liability |
| `/contact` | Contact form (name, email, message) → `POST /rb-api/contact` → email to `ADMIN_EMAIL` |

- **Template:** Privacy and Terms carry a visible *"Template — pending owner review"* note. Review the text before launch.
- **Shared frame:** `src/components/site/SiteShell.tsx` (glass header with the Tools menu, centred 1180 px column, legal footer) + `pages.module.css`. Legal layout: `LegalPage.tsx` (sticky table of contents). CSS modules only, no inline styles (CSP).
- **Contact form:** `ContactForm.tsx`. Client checks first (name ≥ 2, valid email, message ≥ 10, max 5000), then shows the API's field errors. A hidden **honeypot** field (`website`) is sent with every request; the API drops bot submissions silently. **429** after 5 messages per hour per IP shows a friendly wait message.
- **Footer:** Privacy · Terms · Contact on the landing page, the audio tool and every page above.

## Cursor and text selection

- The sign-in / create-account slider panel used to set `cursor: pointer` and `user-select: none` on the whole half of the card, so the hand showed everywhere and text could not be selected. Now the panel has a normal cursor and selectable text; only its **Sign in / Sign up** button is a pointer and switches sides (touch swipe still works; a mouse drag selects text).
- The admin sign-in panel's `.ov.ovStatic` override never matched (CSS modules hash `.ov` per file). It is now `.ovStatic.ovStatic`.

## Removed: local editor & demo login

- The sign-in page no longer offers **Continue with demo account** or **Local editor**, and the sidebar's **Editor demo** link is gone. `src/lib/localDemo.ts` and every `local-demo` branch in the editor were deleted.
- Old links `/user/editor/local-demo` and `/editor/local-demo` redirect to `/user/dashboard`. The backend `POST /auth/demo` stays 404 unless explicitly enabled.

## Layout containers

All main pages use one centered content width aligned with the header: landing and tool pages 1180 px, user dashboard `max-w-[1180px] mx-auto`, admin pages `.admin-main > *` capped at 1180 px. Checked at 1920, 1536, 1440, 1280, 1160, 1024 and 375 px (no horizontal overflow, no overlaps). The editor layout is unchanged.

## Login redirects

Template picked before sign-in + free plan already full: `POST /resumes` answers **402**, and the dashboard shows "Free plan limit reached: “<template>” wasn't added to your resumes. Upgrade to Pro, or delete a resume to make room…" instead of opening silently (`continueAfterAuth.ts` → `takeAuthNotice()`). Other failures say the template couldn't open.

## Editor on phones

At ≤ 720 px the editor keeps the real A4 / Letter paper width inside `.editor-canvas-scale` and shrinks it with the zoom (45% at 375 px). A `width: 100%` there used to feed back through the resize observer until the page was a ~59 px sliver (BUG-1328).

`/login?next=...` is parsed by `parseLoginNext()` in `src/lib/loginNext.ts`. `next=template&tpl=<id>` opens the editor with that template; any other `next` must be a safe relative path (starts with one `/`, no `//`, no backslash, no scheme), otherwise the user goes to the dashboard. Every sign-in path uses it.

## Sign-in: Google, Facebook and magic code

`/login` and `/register` show **Continue with Google / Facebook / Email** under the form (`SsoButtons.tsx`; Email opens the magic-code panel). Buttons are only shown for providers that `GET /rb-api/auth/providers` reports as configured, so with no keys in the backend `.env` they stay hidden.

- **Google / Facebook**: the button is a plain link to `/rb-api/auth/oauth/<provider>/start?intent=login|signup`. The backend does the whole OAuth flow (PKCE, state + nonce) and comes back to `/auth/callback#code=<one-time code>`. `AuthCallback.tsx` swaps that code for a session (`POST /auth/oauth/exchange`) and finishes like a password login (`src/lib/finishSignIn.ts`, which also keeps `?next=` / a picked template). Errors land on `/login?oauth_error=<code>` with a friendly message.
- **Magic code** (`MagicCodePanel.tsx`): "We will send you a magic code to sign in ✨". It sends a 6-digit code, valid 10 minutes, then shows one code box that auto-submits at 6 digits, with resend (30 s cooldown) and "Use a different email". On register the same panel creates the account. "Forgot password? Sign in with a magic code" on the login form opens it.

## User menu and logout

Signed in, every site header (landing, tools, dashboard top bar) shows `UserMenu`: avatar/initials, name, email, Dashboard, Settings, Log out. `/login` and `/register` show a "You're signed in as …" card instead of the forms. Log out calls `POST /auth/logout` (revokes the refresh token server-side), clears local tokens and goes to `/login`. User data comes from `useCurrentUser()` (`src/hooks/useCurrentUser.ts`, 30 s cache, refreshes an expired token once).

## Day / Night theme

The sun/moon button (`components/theme/ThemeToggle.tsx`) sits on the right of every header. The choice is saved in `localStorage.rb_theme`; first visits follow `prefers-color-scheme`. `public/theme-init.js` is loaded in `<head>` with the CSP nonce (an external file, no inline script) and sets `<html data-theme>` before first paint, so there is no flash. With no attribute the site is dark, as before.

Light styles are CSS variables plus `:global(html[data-theme="light"]) …` blocks at the end of each module (landing, tools, auth, nav) and `src/app/theme.css` (dashboard shell). The resume editor and the resume templates are not themed. Switching animates colours for 450 ms (`rb-theme-anim`), and is instant with reduced motion.

## Fonts

Raleway and Montserrat are loaded once with `next/font/local` in `src/app/layout.tsx` (CSS variables `--font-raleway` and `--font-montserrat`, files in `public/fonts/`). There are no `@font-face` rules for them in `globals.css`. CSS uses `var(--font-raleway)` / `var(--font-montserrat)`; resume content that stores a family name goes through `fontStack(name)` in `src/lib/fontStack.ts`, which maps those two names to the next/font variable.

## Landing page performance

| What | How |
|---|---|
| Scroll reveal | `[data-reveal]` fades in (opacity only, 0.28 s). Starts 200 px before the viewport, and anything already on screen (load, anchor, jump, scroll end) shows at once. |
| Parallax | `useAuroraMotion.ts` measures shapes once (and on resize), then each frame only writes transforms for visible shapes. |
| One scroll listener | `onScrollFrame()` / `onScrollStart()` in `useAuroraMotion.ts`: one passive `scroll` + `wheel` listener for the page, subscribers run once per animation frame with `scrollY` only (no layout reads). Reveal, parallax and the nav all ride it. |
| Floats pause | Off-screen floats are paused (`data-off`); on-screen floats pause during any scroll, including the mouse wheel (`data-pause` on just those few nodes, not a class on the page root, so a scroll start restyles a handful of elements, not the whole page). |
| Anchor jumps | Clicking an in-page link or a hash change shows the target section and everything in view at once, with no fade (BUG-1318). |
| Hero smear (1024) | The streaky rectangle behind the hero character was inside the baked shadow image: the bake script read a 3-channel buffer as 1-channel, which drew horizontal stripes. `scripts/bake-shadows.cjs` now shifts the mask in JS, blurs a true 1-channel image and feathers the shadow at the image edges. The hero stage is also `transform-style: flat`, so the tilted sheet is never depth-sorted against the character. |
| Layers | No `will-change`, no blur filters, and no `backdrop-filter` except the PREVIEW modal scrim on desktop. |
| Template cards | 280w / 560w WebP via `srcset` (`cardImage()` in `aurora/data.ts`). The PREVIEW modal keeps the full image. |
| Shadows | No `filter: drop-shadow`. Character shadows are baked into `*-shadow.webp` images (`node scripts/bake-shadows.cjs`); boxes use `box-shadow`. |
| Header | Shows **Dashboard** when signed in, **Log in / Get started** otherwise. A same-size placeholder is shown until the session is read, so the wrong state never flashes. |
| Hero badges | Move with the figure (same parallax); below 1240 px they stack in a row under the figure. |

Checked by `src/components/landing/aurora/landingPerf.test.ts` (part of the backend `npm test`).

## Cookie consent and analytics

- `src/components/consent/CookieConsent.tsx` (mounted in `app/layout.tsx`) shows the banner
  (Accept all / Reject non-essential / Customize) and the preferences modal. The landing footer has a
  **Cookie settings** link (`CookieSettingsLink`), and any code can call `openCookieSettings()`.
- Categories: Essential (always on), Preferences, Analytics & performance (GA4), Marketing (placeholder,
  no trackers yet).
- The choice is stored in the first-party cookie `rb_consent` = `<version>.<p><a><m>.<anonId>.<unixSeconds>`
  (6 months, SameSite=Lax). Bump `CONSENT_VERSION` in `src/lib/consent.ts` (and the backend copy) to ask
  everyone again. Each choice is also sent to `POST /rb-api/consent` for the audit log.
- Code that stores a preference (theme, language, editor settings) should check
  `hasConsent("preferences")` from `src/lib/consent.ts` first.
- **GA4:** set `NEXT_PUBLIC_GA_ID=G-XXXXXXX` at build time. Without it nothing is loaded and the CSP has no
  Google hosts. With it, the CSP allows googletagmanager / google-analytics, and `gtag.js` is injected
  only after analytics consent (withdrawing consent disables GA and deletes the `_ga*` cookies).
- The banner never renders on `/print/*` and `/template-preview/*` (PDF and thumbnail renders).

## Admin: Users & Activity, PDF & Templates

- `/admin/activity`: every login with IP, city / region / country, device, browser, OS and time;
  search, date range, country and device filters, CSV export, per-user login history.
- `/admin/pdf`: the 12 built-in templates (enable/disable, reorder, rename, category, description,
  featured, preview, usage counts), users' resumes (view / download PDF, delete), PDF export settings
  and the admin audit log. Landing gallery changes come from `GET /template-settings`
  (`src/lib/templateSettings.ts`).

## Admin Dashboard v2

`components/admin/AdminConsole.tsx` is the shell: grouped sidebar (General, Content, Business, System), icon rail at 900–1279px, top bar + drawer below 900px, Day/Night toggle, and a range switcher (Today / 7D / 30D / 90D). Panels live in `components/admin/v2/`:

- `OverviewPanel` — KPI tiles, line chart (daily sign-ups & traffic), bar chart (peak / quiet hours in PKT + busiest days), donuts (devices, Free vs Pro), geography world map, top pages, system health, latest leads.
- `UsersPanel` (search, plan/status filters, detail drawer, suspend / activate, soft or permanent delete with a confirm dialog — permanent needs typing `DELETE`), `BillingPanel`, `TeamPanel` (invite, roles, permission matrix), `HealthPanel`, `ListPanels` (Leads, Website Pages, Cookie Consents, Audit Log), `UploadsPanel`.
- `AudioPanel` (`/admin/audio`, Content): KPI strip, status + search filters, jobs table (cards on phones), empty state. Uses the range switcher.
- `SettingsPanel` (`/admin/settings`, System): brand, support email, Free limits, sign-ups and maintenance toggles, read-only integration badges, Save / Reset with a toast.
- `Dialog.tsx`: `ConfirmDialog` and `Toast`, shared by the panels. `components/system/SiteBanner.tsx` shows the maintenance banner on the public site.
- Charts are plain React SVG (CSP-safe, no chart library). The world map paths (`v2/worldMap.ts`, Natural Earth 110m, ISO alpha-2 codes) load lazily on the Overview.
- Every tab has its own URL (`/admin`, `/admin/users`, `/admin/leads`, `/admin/billing`, `/admin/team`, `/admin/health`, …). Tabs the signed-in team member has no permission for are hidden.
- Layout uses container queries so it stays balanced from 1920px to 375px at 100% and 110% zoom with no horizontal scroll.
