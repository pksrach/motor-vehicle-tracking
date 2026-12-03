# Report PDF Export and Khmer Font Support

This guide describes the maintenance report export in this repository:

- The report route is `app/vehicles/export/[vehicleId]/print/page.tsx`.
- The report view and export preparation live in `components/print-report.tsx`.
- `components/print-button.tsx` invokes browser printing or shares/downloads a
  prepared PDF.
- `lib/report-pdf.ts` builds the standalone PDF with PDFKit.

## Export behavior

| App mode                 | Export behavior                                                      |
| ------------------------ | -------------------------------------------------------------------- |
| Regular browser          | Opens the native print dialog. Choose **Save as PDF**.               |
| Home Screen / standalone | Prepares a text-based PDF, then shares the PDF file or downloads it. |

Standalone mode is detected with the `display-mode: standalone` media query
and, on iOS, the `navigator.standalone` property. The PDF path is used for both
locales so it also works when standalone mode cannot rely on browser printing.
Regular browsers continue to use their native print flow.

## Standalone PDF generation

`createReportPdf` dynamically imports PDFKit and loads the regular and bold
Kantumruy Pro fonts from `public/fonts/`. It writes the report title, metadata,
grouped maintenance rows, visit subtotals, and grand total as PDF text. PDFKit
uses fontkit to shape Khmer text, and the fonts are embedded in the PDF, keeping
the report selectable and searchable rather than rendering a screenshot.

The PDF is prepared before the export button is enabled. On tap, the Web Share
API receives only the PDF file. If file sharing is not available or fails, the
PDF is downloaded instead. Cancelling the share sheet is treated as
cancellation, not as an export error.

The report title is stored in the PDF metadata. The downloaded filename is
based on the vehicle name and sanitized for use as a filename.

## Fonts and dependencies

- `public/fonts/KantumruyPro-Regular.ttf`
- `public/fonts/KantumruyPro-Bold.ttf`

The printable HTML report uses the font faces declared in `app/globals.css`;
keep those declarations synchronized with the font files. PDFKit is imported
only in the client-side standalone export helper. Its constructor uses
`font: null` to defer standard-font selection until the custom font is
registered; the local TypeScript suppression documents this browser API.

## Safe changes

When changing report columns or content, update both the HTML view in
`components/print-report.tsx` and the data passed to `createReportPdf` in that
file. Keep the table headers, date grouping, row numbering, currency formatting,
visit subtotals, empty state, and grand total aligned between the HTML and PDF
reports.

Avoid converting Khmer text to canvas images. Keep share payloads file-only:

```ts
navigator.share({ files: [pdfFile] })
```

## Verification

Run the focused checks after changing the export implementation:

```powershell
pnpm exec eslint components/print-report.tsx components/print-button.tsx lib/report-pdf.ts
pnpm exec prettier --check components/print-report.tsx components/print-button.tsx lib/report-pdf.ts
pnpm exec tsc --noEmit --pretty false
pnpm run build
```

Also manually verify on an installed iOS Home Screen app:

1. Select English and Khmer, then open a vehicle report.
2. Wait for **Print / Save PDF** to become available and share the PDF.
3. Open the received PDF and check its title, metadata, table, subtotals,
   grand total, and Khmer shaping.
4. Select or search for Khmer text to confirm the PDF contains text, not images.
   Confirm the share sheet receives the PDF without an extra title or text.
5. In Safari, verify that the report opens the native print dialog and that
   **Save as PDF** renders Kantumruy Pro.
