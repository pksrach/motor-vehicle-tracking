import type { Locale } from '@/lib/i18n'

export type ReportPdfInput = {
  locale: Locale
  title: string
  subtitle: string
  metadata: Array<{ label: string; value: string }>
  headers: [string, string, string, string, string]
  groups: Array<{
    date: string
    entries: Array<{
      number: string
      remark: string
      priceUsd: string
      priceKhr: string
    }>
    totals: { usd: string; khr: string }
  }>
  grandTotal: { usd: string; khr: string }
  subtotalLabel: string
  totalLabel: string
  emptyLabel: string
  footer: string
  vehicleName: string
}

type ReportPdfCell = {
  text: string
  padding?: number
  font?: { src: string; size: number }
  type?: 'TH' | 'TD'
  backgroundColor?: string
  textColor?: string
  borderColor?: string
  align?: 'center' | { x?: 'left' | 'right' | 'center'; y?: 'top' | 'center' }
  rowSpan?: number
  colSpan?: number
}

function reportFilename(vehicleName: string) {
  const safeName = vehicleName
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return `maintenance-report-${safeName || 'vehicle'}.pdf`
}

export async function createReportPdf(input: ReportPdfInput) {
  const [{ default: PDFDocument }, regularResponse, boldResponse] = await Promise.all([
    import('pdfkit'),
    fetch('/fonts/KantumruyPro-Regular.ttf'),
    fetch('/fonts/KantumruyPro-Bold.ttf'),
  ])
  if (!regularResponse.ok) {
    throw new Error(`Unable to load regular font: ${regularResponse.status}`)
  }
  if (!boldResponse.ok) {
    throw new Error(`Unable to load bold font: ${boldResponse.status}`)
  }
  const [regularFont, boldFont] = await Promise.all([
    regularResponse.arrayBuffer(),
    boldResponse.arrayBuffer(),
  ])

  const pdf = new PDFDocument({
    size: 'A4',
    margin: 34,
    compress: true,
    lang: input.locale === 'km' ? 'km-KH' : 'en-US',
    info: { Title: input.title },
    // @ts-expect-error PDFKit allows null to defer standard-font selection.
    font: null,
  })
  pdf.registerFont('KantumruyPro', new Uint8Array(regularFont))
  pdf.registerFont('KantumruyPro-Bold', new Uint8Array(boldFont))

  const result = new Promise<Blob>((resolve, reject) => {
    const chunks: ArrayBuffer[] = []
    pdf.on('data', (chunk: Uint8Array) => {
      chunks.push(Uint8Array.from(chunk).buffer)
    })
    pdf.on('end', () => resolve(new Blob(chunks, { type: 'application/pdf' })))
    pdf.on('error', reject)
  })

  pdf.font('KantumruyPro-Bold').fontSize(18).fillColor('#202631').text(input.title)
  pdf.font('KantumruyPro').fontSize(9).fillColor('#727981').text(input.subtitle).moveDown(1)

  for (const item of input.metadata) {
    pdf.font('KantumruyPro-Bold').fontSize(8).fillColor('#444').text(`${item.label}: `, {
      continued: true,
    })
    pdf.font('KantumruyPro').fontSize(8).fillColor('#24272b').text(item.value)
  }

  pdf.moveDown(1)

  const cell = (
    text: string,
    options: Partial<Omit<ReportPdfCell, 'text' | 'padding' | 'font'>> = {},
    bold = false,
  ): ReportPdfCell => ({
    text,
    padding: 6,
    font: {
      src: bold ? 'KantumruyPro-Bold' : 'KantumruyPro',
      size: 8,
    },
    ...options,
  })

  const tableData: Array<Array<string | ReportPdfCell>> = [
    input.headers.map((header) =>
      cell(
        header,
        {
          type: 'TH',
          backgroundColor: '#202631',
          textColor: '#f2f1ed',
          borderColor: '#202631',
        },
        true,
      ),
    ),
  ]

  for (const group of input.groups) {
    group.entries.forEach((entry, index) => {
      const numberCell = cell(entry.number)
      const remarkCell = cell(entry.remark)
      const usdCell = cell(entry.priceUsd, { align: { x: 'right' } })
      const khrCell = cell(entry.priceKhr, { align: { x: 'right' } })
      tableData.push(
        index === 0
          ? [
              numberCell,
              cell(group.date, {
                rowSpan: group.entries.length,
                align: { x: 'left', y: 'top' },
              }),
              remarkCell,
              usdCell,
              khrCell,
            ]
          : [numberCell, remarkCell, usdCell, khrCell],
      )
    })
    tableData.push([
      cell(
        input.subtotalLabel,
        { colSpan: 3, align: { x: 'right' }, backgroundColor: '#eaf1f8' },
        true,
      ),
      cell(group.totals.usd, { align: { x: 'right' }, backgroundColor: '#eaf1f8' }, true),
      cell(group.totals.khr, { align: { x: 'right' }, backgroundColor: '#eaf1f8' }, true),
    ])
  }

  if (!input.groups.length) {
    tableData.push([cell(input.emptyLabel, { colSpan: 5, align: 'center' })])
  }

  tableData.push([
    cell(input.totalLabel, { colSpan: 3, align: { x: 'right' }, backgroundColor: '#f3f3f0' }, true),
    cell(input.grandTotal.usd, { align: { x: 'right' }, backgroundColor: '#f3f3f0' }, true),
    cell(input.grandTotal.khr, { align: { x: 'right' }, backgroundColor: '#f3f3f0' }, true),
  ])

  pdf.table({
    columnStyles: [30, 72, 235, 88, 88],
    defaultStyle: { padding: 6, borderColor: '#dedfe0' },
    data: tableData,
  })
  pdf.moveDown(2).font('KantumruyPro').fontSize(8).fillColor('#888').text(input.footer)

  pdf.end()
  return { blob: await result, filename: reportFilename(input.vehicleName) }
}
