import {
  CsvParseResult,
  CsvValidationIssue,
  GoodsReceiptLine,
  HistoryLine,
  HistoryStatus,
  InvoiceLine,
  PurchaseOrderLine,
} from '../types/invoice';
import { isValidDecimalString, parseDecimal, ZERO_DEC } from '../validation/decimal';

export const INVOICE_REQUIRED_HEADERS = [
  'vendor_id',
  'invoice_no',
  'po_no',
  'po_line_no',
  'item_code',
  'unit',
  'qty',
  'unit_price',
  'discount',
  'tax',
  'total',
] as const;

export const PO_REQUIRED_HEADERS = [
  'po_no',
  'revision',
  'vendor_id',
  'po_line_no',
  'item_code',
  'unit',
  'ordered_qty',
  'unit_price',
] as const;

export const GR_REQUIRED_HEADERS = [
  'gr_no',
  'gr_line_no',
  'po_no',
  'po_line_no',
  'received_qty',
] as const;

export const HISTORY_REQUIRED_HEADERS = [
  'vendor_id',
  'invoice_no',
  'gr_no',
  'gr_line_no',
  'billed_qty',
  'status',
] as const;

const VALID_HISTORY_STATUSES: HistoryStatus[] = [
  'DRAFT',
  'PENDING',
  'POSTED',
  'APPROVED',
  'PAID',
  'REJECTED',
  'CANCELLED',
];

/**
 * Simple RFC-4180 compliant CSV tokenizer supporting quoted fields.
 */
function parseCsvMatrix(csvText: string): string[][] {
  const normalized = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  return rows;
}

function checkMissingHeaders(headers: string[], required: readonly string[], issues: CsvValidationIssue[]): void {
  for (const req of required) {
    if (!headers.includes(req)) {
      issues.push({
        row: 1,
        field: req,
        value: '',
        message: `ไม่พบคอลัมน์จำเป็น "${req}" ในแถวหัวตาราง`,
      });
    }
  }
}

function getCell(headers: string[], cols: string[], name: string): string {
  const idx = headers.indexOf(name);
  if (idx === -1) return '';
  return (cols[idx] ?? '').trim();
}

export function parseInvoiceCsv(csvText: string): CsvParseResult<InvoiceLine> {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length === 0) {
    return { rows: [], issues: [{ row: 1, field: 'file', value: '', message: 'ไฟล์ CSV ว่างเปล่า' }], headers: [], totalRows: 0, validRows: 0 };
  }
  const headers = matrix[0].map((h) => h.trim());
  const issues: CsvValidationIssue[] = [];
  checkMissingHeaders(headers, INVOICE_REQUIRED_HEADERS, issues);

  const rows: InvoiceLine[] = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const rowNum = r + 1;
    const cols = matrix[r];
    let rowOk = true;

    const requireText = (field: string): string => {
      const val = getCell(headers, cols, field);
      if (!val) {
        issues.push({ row: rowNum, field, value: '', message: `ข้อมูลจำเป็น "${field}" ว่างเปล่า (ระบบไม่เดาค่าที่ขาด)` });
        rowOk = false;
      }
      return val;
    };

    const requireDec = (field: string, allowZero: boolean): string => {
      const val = getCell(headers, cols, field);
      if (!val || !isValidDecimalString(val)) {
        issues.push({ row: rowNum, field, value: val, message: `ฟิลด์ตัวเลข "${field}" ไม่ถูกต้องหรือว่างเปล่า` });
        rowOk = false;
        return val;
      }
      const d = parseDecimal(val);
      if (allowZero ? d < ZERO_DEC : d <= ZERO_DEC) {
        issues.push({ row: rowNum, field, value: val, message: `ฟิลด์ "${field}" ต้อง${allowZero ? 'ไม่ติดลบ' : 'มากกว่า 0'}` });
        rowOk = false;
      }
      return val;
    };

    const vendor_id = requireText('vendor_id');
    const invoice_no = requireText('invoice_no');
    const po_no = requireText('po_no');
    const po_line_no_raw = requireText('po_line_no');
    if (po_line_no_raw && !/^\d+$/.test(po_line_no_raw)) {
      issues.push({ row: rowNum, field: 'po_line_no', value: po_line_no_raw, message: 'po_line_no ต้องเป็นจำนวนเต็มบวก' });
      rowOk = false;
    }
    const item_code = requireText('item_code');
    const unit = requireText('unit');
    const qty = requireDec('qty', false);
    const unit_price = requireDec('unit_price', false);
    const discount = requireDec('discount', true);
    const tax = requireDec('tax', true);
    const total = requireDec('total', true);

    if (rowOk) {
      rows.push({
        id: `CSV-INV-${rowNum}-${Date.now()}`,
        vendor_id,
        invoice_no,
        po_no,
        po_line_no: Number(po_line_no_raw),
        item_code,
        unit,
        qty,
        unit_price,
        discount,
        tax,
        total,
        invoice_date: getCell(headers, cols, 'invoice_date') || undefined,
        due_date: getCell(headers, cols, 'due_date') || undefined,
        notes: 'นำเข้าจาก CSV',
      });
    }
  }

  return { rows, issues, headers, totalRows: matrix.length - 1, validRows: rows.length };
}

export function parsePoCsv(csvText: string): CsvParseResult<PurchaseOrderLine> {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length === 0) {
    return { rows: [], issues: [{ row: 1, field: 'file', value: '', message: 'ไฟล์ CSV ว่างเปล่า' }], headers: [], totalRows: 0, validRows: 0 };
  }
  const headers = matrix[0].map((h) => h.trim());
  const issues: CsvValidationIssue[] = [];
  checkMissingHeaders(headers, PO_REQUIRED_HEADERS, issues);

  const rows: PurchaseOrderLine[] = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const rowNum = r + 1;
    const cols = matrix[r];
    let rowOk = true;
    const requireText = (field: string): string => {
      const val = getCell(headers, cols, field);
      if (!val) {
        issues.push({ row: rowNum, field, value: '', message: `ข้อมูลจำเป็น "${field}" ว่างเปล่า` });
        rowOk = false;
      }
      return val;
    };
    const po_no = requireText('po_no');
    const revRaw = requireText('revision');
    const vendor_id = requireText('vendor_id');
    const lineRaw = requireText('po_line_no');
    const item_code = requireText('item_code');
    const unit = requireText('unit');
    const ordered_qty = requireText('ordered_qty');
    const unit_price = requireText('unit_price');

    if (revRaw && !/^\d+$/.test(revRaw)) {
      issues.push({ row: rowNum, field: 'revision', value: revRaw, message: 'revision ต้องเป็นจำนวนเต็ม' });
      rowOk = false;
    }
    if (lineRaw && !/^\d+$/.test(lineRaw)) {
      issues.push({ row: rowNum, field: 'po_line_no', value: lineRaw, message: 'po_line_no ต้องเป็นจำนวนเต็ม' });
      rowOk = false;
    }
    if (ordered_qty && (!isValidDecimalString(ordered_qty) || parseDecimal(ordered_qty) <= ZERO_DEC)) {
      issues.push({ row: rowNum, field: 'ordered_qty', value: ordered_qty, message: 'ordered_qty ต้องเป็นตัวเลขมากกว่า 0' });
      rowOk = false;
    }
    if (unit_price && (!isValidDecimalString(unit_price) || parseDecimal(unit_price) <= ZERO_DEC)) {
      issues.push({ row: rowNum, field: 'unit_price', value: unit_price, message: 'unit_price ต้องเป็นตัวเลขมากกว่า 0' });
      rowOk = false;
    }
    const statusRaw = getCell(headers, cols, 'status');
    const status = statusRaw === 'SUPERSEDED' ? 'SUPERSEDED' : 'ACTIVE';

    if (rowOk) {
      rows.push({
        po_no,
        revision: Number(revRaw),
        status,
        vendor_id,
        po_line_no: Number(lineRaw),
        item_code,
        unit,
        ordered_qty,
        unit_price,
      });
    }
  }
  return { rows, issues, headers, totalRows: matrix.length - 1, validRows: rows.length };
}

export function parseGrCsv(csvText: string): CsvParseResult<GoodsReceiptLine> {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length === 0) {
    return { rows: [], issues: [{ row: 1, field: 'file', value: '', message: 'ไฟล์ CSV ว่างเปล่า' }], headers: [], totalRows: 0, validRows: 0 };
  }
  const headers = matrix[0].map((h) => h.trim());
  const issues: CsvValidationIssue[] = [];
  checkMissingHeaders(headers, GR_REQUIRED_HEADERS, issues);

  const rows: GoodsReceiptLine[] = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const rowNum = r + 1;
    const cols = matrix[r];
    let rowOk = true;
    const requireText = (field: string): string => {
      const val = getCell(headers, cols, field);
      if (!val) {
        issues.push({ row: rowNum, field, value: '', message: `ข้อมูลจำเป็น "${field}" ว่างเปล่า` });
        rowOk = false;
      }
      return val;
    };
    const gr_no = requireText('gr_no');
    const grLineRaw = requireText('gr_line_no');
    const po_no = requireText('po_no');
    const poLineRaw = requireText('po_line_no');
    const received_qty = requireText('received_qty');

    if (grLineRaw && !/^\d+$/.test(grLineRaw)) {
      issues.push({ row: rowNum, field: 'gr_line_no', value: grLineRaw, message: 'gr_line_no ต้องเป็นจำนวนเต็ม' });
      rowOk = false;
    }
    if (poLineRaw && !/^\d+$/.test(poLineRaw)) {
      issues.push({ row: rowNum, field: 'po_line_no', value: poLineRaw, message: 'po_line_no ต้องเป็นจำนวนเต็ม' });
      rowOk = false;
    }
    if (received_qty && (!isValidDecimalString(received_qty) || parseDecimal(received_qty) <= ZERO_DEC)) {
      issues.push({ row: rowNum, field: 'received_qty', value: received_qty, message: 'received_qty ต้องมากกว่า 0' });
      rowOk = false;
    }

    if (rowOk) {
      rows.push({
        gr_no,
        gr_line_no: Number(grLineRaw),
        po_no,
        po_line_no: Number(poLineRaw),
        received_qty,
        received_date: getCell(headers, cols, 'received_date') || undefined,
      });
    }
  }
  return { rows, issues, headers, totalRows: matrix.length - 1, validRows: rows.length };
}

export function parseHistoryCsv(csvText: string): CsvParseResult<HistoryLine> {
  const matrix = parseCsvMatrix(csvText);
  if (matrix.length === 0) {
    return { rows: [], issues: [{ row: 1, field: 'file', value: '', message: 'ไฟล์ CSV ว่างเปล่า' }], headers: [], totalRows: 0, validRows: 0 };
  }
  const headers = matrix[0].map((h) => h.trim());
  const issues: CsvValidationIssue[] = [];
  checkMissingHeaders(headers, HISTORY_REQUIRED_HEADERS, issues);

  const rows: HistoryLine[] = [];
  for (let r = 1; r < matrix.length; r += 1) {
    const rowNum = r + 1;
    const cols = matrix[r];
    let rowOk = true;
    const requireText = (field: string): string => {
      const val = getCell(headers, cols, field);
      if (!val) {
        issues.push({ row: rowNum, field, value: '', message: `ข้อมูลจำเป็น "${field}" ว่างเปล่า` });
        rowOk = false;
      }
      return val;
    };
    const vendor_id = requireText('vendor_id');
    const invoice_no = requireText('invoice_no');
    const gr_no = requireText('gr_no');
    const grLineRaw = requireText('gr_line_no');
    const billed_qty = requireText('billed_qty');
    const statusRaw = requireText('status').toUpperCase() as HistoryStatus;

    if (grLineRaw && !/^\d+$/.test(grLineRaw)) {
      issues.push({ row: rowNum, field: 'gr_line_no', value: grLineRaw, message: 'gr_line_no ต้องเป็นจำนวนเต็ม' });
      rowOk = false;
    }
    if (billed_qty && (!isValidDecimalString(billed_qty) || parseDecimal(billed_qty) <= ZERO_DEC)) {
      issues.push({ row: rowNum, field: 'billed_qty', value: billed_qty, message: 'billed_qty ต้องมากกว่า 0' });
      rowOk = false;
    }
    if (statusRaw && !VALID_HISTORY_STATUSES.includes(statusRaw)) {
      issues.push({ row: rowNum, field: 'status', value: statusRaw, message: `status ไม่ถูกต้อง (รองรับ: ${VALID_HISTORY_STATUSES.join(', ')})` });
      rowOk = false;
    }

    if (rowOk) {
      rows.push({
        vendor_id,
        invoice_no,
        gr_no,
        gr_line_no: Number(grLineRaw),
        billed_qty,
        status: statusRaw,
        posted_date: getCell(headers, cols, 'posted_date') || undefined,
      });
    }
  }
  return { rows, issues, headers, totalRows: matrix.length - 1, validRows: rows.length };
}

/**
 * Neutralize spreadsheet formula injection when exporting CSV cells.
 */
function sanitizeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  const trimmed = str.trimStart();
  const safe = /^[=+\-@\t\r]/.test(trimmed) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvString(headers: string[], rows: Array<Array<unknown>>): string {
  const lines = [headers.map(sanitizeCsvCell).join(',')];
  for (const r of rows) {
    lines.push(r.map(sanitizeCsvCell).join(','));
  }
  // Add UTF-8 BOM so Thai text renders properly in Excel
  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsvFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export const SAMPLE_CSV_TEMPLATES = {
  invoice: [
    INVOICE_REQUIRED_HEADERS.join(','),
    'V001,INV-2026-0101,PO-2026-101,1,ITEM-A4,กล่อง,2,550.00,0.00,77.00,1177.00',
    'V002,INV-2026-0102,PO-2026-102,1,,เครื่อง,1,4200.00,0.00,294.00,4494.00',
    'V001,INV-2026-0103,PO-2026-101,1,ITEM-A4,กล่อง,abc,550.00,0.00,0.00,0.00',
  ].join('\n'),
  po: [
    PO_REQUIRED_HEADERS.join(','),
    'PO-2026-201,1,V001,1,ITEM-A4,กล่อง,20,550.00',
  ].join('\n'),
  gr: [
    GR_REQUIRED_HEADERS.join(','),
    'GR-2026-201,1,PO-2026-201,1,15',
  ].join('\n'),
  history: [
    HISTORY_REQUIRED_HEADERS.join(','),
    'V001,INV-2026-0099,GR-2026-201,1,5,POSTED',
  ].join('\n'),
};
