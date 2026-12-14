# Document Engine — source-derived visual system (v1)

Reference repository: private teaching repository, main at ada7d8e33dd71da21b5b1884037f9471cab50b83. Recursive Git tree contains 1,015 entries and 91 PDF files (including non-design administrative files). This is an inventory, NOT a claim that all PDFs were visually reviewed. No private student content, names, payment records, source documents or screenshots are copied into this project.

## Inspected design sources

- Teaching summary HTML, blue family: A4, 18/16/16/16 mm margins, Segoe UI 10.4 pt body, 25 pt heading, #2F5D8A accent, #16202C ink, numbered sections, blue concepts, amber warnings, green recommendations, striped tables, monospace examples, checklist and footer.
- Technical summary HTML, warm family: A4, 16/15/18/15 mm margins, 10.2 pt body, 21 pt heading, #B4552D accent, #1D1A17 ink, subtle warm tables, callouts, labeled diagrams, code and checklist.
- Executive presentation HTML: #0F172A navy, #38BDF8 sky, metrics, risk cards, multiple columns. The PDF executive profile adapts this palette for light, printable A4; it is not a pixel-exact copy of the slide design.

The first two are verified source CSS, not a visual proof of their corresponding PDFs. ReportLab uses Helvetica/Courier instead of Segoe UI/Cascadia; this is an explicit portability compromise. There are no gradients, imported images or screenshots, rich inline markup or automated factual review yet.

## Implemented composition

A4 typography, numbered headings, title rules, semantic callout cards, safe code blocks, row-splitting tables with repeated headers, process flow, lists/checklist, page-number footer, Spanish accents and bounded input. Fixed styles only. No rendering of untrusted HTML, remote resources, file links or JS. Optional ReportLab dependency; one inference, then CPU rendering. Same exclusive creation and confirmation controls. PDF files are generated locally and ignored by Git.

## Full corpus follow-up

Use the private repository locally. Inventory all PDFs by hash, count pages, inspect actual rendered pages (contact sheets for every page + zoom representative pages), measure font sizes, geometry, palettes, images, tables, repeated components, and record failures. Exclude payment records, CVs, third-party material and private correspondence from the reusable design corpus; do not copy their contents. Cluster by observed design, not by filename. Refine templates only after comparing sample outputs side by side. Keep all corpus copies and visual QA screenshots private. Use invented content for regression fixtures and only aggregate anonymized design tokens in this repo.

Acceptance: confirm generated PDFs, run existing unit tests, inspect every page of sample outputs at readable scale, test long tables/page breaks/code/accents, and measure actual tool call correctness and GPU token rate separately from CPU PDF generation.
