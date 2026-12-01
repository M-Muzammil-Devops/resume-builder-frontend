# Browser checks for the PDF tool fix batches (Playwright)

Run against a local frontend (`BASE`, default http://127.0.0.1:3311) and backend (`API`, default http://127.0.0.1:4711).
Tokens come from the environment (`TOK`, `ATOK`, `FTOK`); nothing is stored. Fixtures are read from the dev box
folder `/workspace/pdfwork/fx` (copies of `tests/fixtures` + QA files), and Playwright from `/workspace/pw`.

- `r19c.mjs`: 1761 spaced headings (Word / PPTX; `F1761=QA-Full-Resume.pdf` for QA's file), 1744 Word note, 1763 unlock contrast
- `r20.mjs`: 1770 Sign off for admins, 1771 hero count, 1772 switch name, 1754 toggle after save
- `r22.mjs`: 1760 below-watermark warning, 1762 PPTX bold (+ per-run weights), 1790 Urdu punctuation stays in the text box
- `b1b.mjs`: 1709 Urdu save refused when the shaper is blocked, and no hourly task counted
- `r24b.mjs`: SKIPPED (the `?qa_noshaper` hook was removed in R25, BUG-1794); `b1b.mjs` still covers the refused Urdu save with the shaper blocked
- `r25.mjs`: 1794 hook removed (Urdu save works with `?qa_noshaper=1`, leftover key cleared)
