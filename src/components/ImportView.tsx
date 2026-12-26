import { useState, ChangeEvent } from 'react';
import { Upload, FileText, Sparkles, AlertCircle, CheckCircle2, Send } from 'lucide-react';
import {
  buildCsvString,
  downloadCsvFile,
  GR_REQUIRED_HEADERS,
  HISTORY_REQUIRED_HEADERS,
  INVOICE_REQUIRED_HEADERS,
  parseGrCsv,
  parseHistoryCsv,
  parseInvoiceCsv,
  parsePoCsv,
  PO_REQUIRED_HEADERS,
  SAMPLE_CSV_TEMPLATES,
} from '../data/csvUtils';
import { SAMPLE_SIMULATED_INVOICE_TEXT } from '../data/mockData';
import { extractInvoiceWithGemini } from '../services/geminiApi';
import {
  CsvValidationIssue,
  ExtractedInvoiceDraft,
  GoodsReceiptLine,
  HistoryLine,
  InvoiceLine,
  PurchaseOrderLine,
} from '../types/invoice';

type DatasetType = 'invoice' | 'po' | 'gr' | 'history';

interface ImportViewProps {
  invoices: InvoiceLine[];
  pos: PurchaseOrderLine[];
  grs: GoodsReceiptLine[];
  history: HistoryLine[];
  onAppendInvoices: (rows: InvoiceLine[], sourceNote: string) => void;
  onAppendPos: (rows: PurchaseOrderLine[]) => void;
  onAppendGrs: (rows: GoodsReceiptLine[]) => void;
  onAppendHistory: (rows: HistoryLine[]) => void;
  onGeminiExtracted: (invoiceNo: string, modelUsed: string, unclearCount: number) => void;
}

export function ImportView({
  invoices,
  pos,
  grs,
  history,
  onAppendInvoices,
  onAppendPos,
  onAppendGrs,
  onAppendHistory,
  onGeminiExtracted,
}: ImportViewProps) {
  const [activeTab, setActiveTab] = useState<'csv' | 'gemini'>('csv');

  // CSV state
  const [datasetType, setDatasetType] = useState<DatasetType>('invoice');
  const [csvText, setCsvText] = useState(SAMPLE_CSV_TEMPLATES.invoice);
  const [issues, setIssues] = useState<CsvValidationIssue[]>([]);
  const [summary, setSummary] = useState<{ total: number; valid: number } | null>(null);
  const [parsedBuffer, setParsedBuffer] = useState<{
    type: DatasetType;
    rows: unknown[];
  } | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);

  // Gemini state
  const [docText, setDocText] = useState(SAMPLE_SIMULATED_INVOICE_TEXT);
  const [selectedFile, setSelectedFile] = useState<{ name: string; mimeType: string; base64: string } | null>(null);
  const [extractLoading, setExtractLoading] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExtractedInvoiceDraft | null>(null);
  const [draftCommitted, setDraftCommitted] = useState<string | null>(null);

  const switchDataset = (next: DatasetType) => {
    setDatasetType(next);
    setCsvText(SAMPLE_CSV_TEMPLATES[next]);
    setIssues([]);
    setSummary(null);
    setParsedBuffer(null);
    setImportNotice(null);
  };

  const handleCsvFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result ?? ''));
      setIssues([]);
      setSummary(null);
      setParsedBuffer(null);
      setImportNotice(null);
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleValidateCsv = () => {
    setImportNotice(null);
    if (datasetType === 'invoice') {
      const res = parseInvoiceCsv(csvText);
      setIssues(res.issues);
      setSummary({ total: res.totalRows, valid: res.validRows });
      setParsedBuffer({ type: 'invoice', rows: res.rows });
    } else if (datasetType === 'po') {
      const res = parsePoCsv(csvText);
      setIssues(res.issues);
      setSummary({ total: res.totalRows, valid: res.validRows });
      setParsedBuffer({ type: 'po', rows: res.rows });
    } else if (datasetType === 'gr') {
      const res = parseGrCsv(csvText);
      setIssues(res.issues);
      setSummary({ total: res.totalRows, valid: res.validRows });
      setParsedBuffer({ type: 'gr', rows: res.rows });
    } else {
      const res = parseHistoryCsv(csvText);
      setIssues(res.issues);
      setSummary({ total: res.totalRows, valid: res.validRows });
      setParsedBuffer({ type: 'history', rows: res.rows });
    }
  };

  const handleCommitValidRows = () => {
    if (!parsedBuffer || parsedBuffer.rows.length === 0) return;
    if (parsedBuffer.type === 'invoice') {
      onAppendInvoices(parsedBuffer.rows as InvoiceLine[], `นำเข้าจาก CSV (${parsedBuffer.rows.length} แถวที่ผ่านการตรวจ)`);
    } else if (parsedBuffer.type === 'po') {
      onAppendPos(parsedBuffer.rows as PurchaseOrderLine[]);
    } else if (parsedBuffer.type === 'gr') {
      onAppendGrs(parsedBuffer.rows as GoodsReceiptLine[]);
    } else {
      onAppendHistory(parsedBuffer.rows as HistoryLine[]);
    }
    setImportNotice(`นำเข้าเฉพาะแถวที่ผ่านการตรวจสอบจำนวน ${parsedBuffer.rows.length} แถวเรียบร้อยแล้ว และระบบได้สั่งตรวจใหม่โดยอัตโนมัติ`);
    setParsedBuffer(null);
  };

  const handleDownloadSample = () => {
    downloadCsvFile(`sample_${datasetType}.csv`, `\uFEFF${SAMPLE_CSV_TEMPLATES[datasetType]}`);
  };

  const handleDownloadCurrentDataset = () => {
    if (datasetType === 'invoice') {
      const csv = buildCsvString(
        [...INVOICE_REQUIRED_HEADERS],
        invoices.map((i) => [
          i.vendor_id,
          i.invoice_no,
          i.po_no,
          i.po_line_no,
          i.item_code,
          i.unit,
          i.qty,
          i.unit_price,
          i.discount,
          i.tax,
          i.total,
        ])
      );
      downloadCsvFile('current_invoices.csv', csv);
    } else if (datasetType === 'po') {
      const csv = buildCsvString(
        [...PO_REQUIRED_HEADERS, 'status'],
        pos.map((p) => [p.po_no, p.revision, p.vendor_id, p.po_line_no, p.item_code, p.unit, p.ordered_qty, p.unit_price, p.status ?? 'ACTIVE'])
      );
      downloadCsvFile('current_pos.csv', csv);
    } else if (datasetType === 'gr') {
      const csv = buildCsvString(
        [...GR_REQUIRED_HEADERS],
        grs.map((g) => [g.gr_no, g.gr_line_no, g.po_no, g.po_line_no, g.received_qty])
      );
      downloadCsvFile('current_grs.csv', csv);
    } else {
      const csv = buildCsvString(
        [...HISTORY_REQUIRED_HEADERS],
        history.map((h) => [h.vendor_id, h.invoice_no, h.gr_no, h.gr_line_no, h.billed_qty, h.status])
      );
      downloadCsvFile('current_history.csv', csv);
    }
  };

  // Gemini file handler
  const handleGeminiFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setSelectedFile({
        name: file.name,
        mimeType: file.type,
        base64: String(reader.result ?? ''),
      });
      setExtractError(null);
      setDraft(null);
      setDraftCommitted(null);
    };
    reader.readAsDataURL(file);
  };

  const handleRunGeminiExtract = async () => {
    setExtractLoading(true);
    setExtractError(null);
    setDraft(null);
    setDraftCommitted(null);
    try {
      const result = await extractInvoiceWithGemini({
        fileBase64: selectedFile?.base64,
        mimeType: selectedFile?.mimeType,
        documentText: selectedFile ? undefined : docText,
      });
      setDraft(result);
      onGeminiExtracted(
        result.invoice_no || '(ยังไม่ระบุเลขที่)',
        result.model_used || 'gemini-3.5-flash-lite',
        result.unclear_fields?.length ?? 0
      );
    } catch (err) {
      setExtractError(err instanceof Error ? err.message : 'สกัดข้อมูลไม่สำเร็จ');
    } finally {
      setExtractLoading(false);
    }
  };

  const updateDraftField = (key: 'vendor_id' | 'invoice_no' | 'invoice_date', value: string) => {
    if (!draft) return;
    setDraft({ ...draft, [key]: value.trim() === '' ? null : value });
  };

  const updateDraftLine = (index: number, field: string, value: string) => {
    if (!draft) return;
    const nextLines = draft.lines.map((line, i) => {
      if (i !== index) return line;
      if (field === 'po_line_no') {
        const parsed = /^\d+$/.test(value.trim()) ? Number(value.trim()) : null;
        return { ...line, po_line_no: parsed };
      }
      return { ...line, [field]: value.trim() === '' ? null : value };
    });
    setDraft({ ...draft, lines: nextLines });
  };

  const handleSendDraftToEngine = () => {
    if (!draft) return;
    if (!draft.vendor_id || !draft.invoice_no) {
      setExtractError('กรุณาตรวจสอบและระบุ vendor_id กับ invoice_no ให้ครบก่อนส่งเข้า Rule Engine');
      return;
    }
    const newRows: InvoiceLine[] = draft.lines.map((line, idx) => ({
      id: `GEM-${Date.now()}-${idx + 1}`,
      vendor_id: draft.vendor_id!,
      invoice_no: draft.invoice_no!,
      po_no: line.po_no ?? '',
      po_line_no: line.po_line_no ?? '',
      item_code: line.item_code ?? '',
      unit: line.unit ?? '',
      qty: line.qty ?? '',
      unit_price: line.unit_price ?? '',
      discount: line.discount ?? '',
      tax: line.tax ?? '',
      total: line.total ?? '',
      invoice_date: draft.invoice_date ?? undefined,
      notes: 'สกัดด้วย Gemini และตรวจทานโดยคนก่อนเข้า Rule Engine',
    }));
    onAppendInvoices(newRows, `นำเข้าจาก Gemini Draft หลังคนตรวจแก้ (${draft.invoice_no})`);
    setDraftCommitted(`ส่ง ${newRows.length} รายการของใบแจ้งหนี้ ${draft.invoice_no} เข้า Rule Engine เดิมเรียบร้อยแล้ว`);
    setExtractError(null);
  };

  const requiredColsMap: Record<DatasetType, readonly string[]> = {
    invoice: INVOICE_REQUIRED_HEADERS,
    po: PO_REQUIRED_HEADERS,
    gr: GR_REQUIRED_HEADERS,
    history: HISTORY_REQUIRED_HEADERS,
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">ข้อมูลนำเข้าและอ่านเอกสาร</h1>
          <p className="text-xs text-slate-600 mt-1">
            ตรวจสอบฟิลด์บังคับแบบเข้มงวด แสดงแถวที่ผิดโดยไม่เดาค่าที่ขาด และแยกขั้นตอน OCR ออกจาก Rule Engine
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          <button
            onClick={() => setActiveTab('csv')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'csv' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            นำเข้า CSV
          </button>
          <button
            onClick={() => setActiveTab('gemini')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'gemini' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            อ่าน PDF/ภาพด้วย Gemini
          </button>
        </div>
      </div>

      {/* Live Master Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex items-baseline justify-between">
          <span className="text-slate-600">Invoice (บรรทัด)</span>
          <span className="text-lg font-mono font-semibold tabular-nums text-slate-900">{invoices.length}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex items-baseline justify-between">
          <span className="text-slate-600">PO (บรรทัด/Rev)</span>
          <span className="text-lg font-mono font-semibold tabular-nums text-slate-900">{pos.length}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex items-baseline justify-between">
          <span className="text-slate-600">GR (ใบรับสินค้า)</span>
          <span className="text-lg font-mono font-semibold tabular-nums text-slate-900">{grs.length}</span>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5 flex items-baseline justify-between">
          <span className="text-slate-600">History (ประวัติ)</span>
          <span className="text-lg font-mono font-semibold tabular-nums text-slate-900">{history.length}</span>
        </div>
      </div>

      {activeTab === 'csv' ? (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          {/* Dataset selector */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'invoice', label: 'Invoice' },
                  { id: 'po', label: 'PO' },
                  { id: 'gr', label: 'GR' },
                  { id: 'history', label: 'History' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  onClick={() => switchDataset(t.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
                    datasetType === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={handleDownloadSample}
                className="px-3 py-1.5 text-xs text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                ดาวน์โหลดตัวอย่าง CSV
              </button>
              <button
                onClick={handleDownloadCurrentDataset}
                className="px-3 py-1.5 text-xs text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap"
              >
                ส่งออกข้อมูลปัจจุบัน
              </button>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2342] border border-[#0F2342] rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                เลือกไฟล์ .csv
                <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="sr-only" />
              </label>
            </div>
          </div>

          <div className="text-xs text-slate-600">
            ฟิลด์จำเป็นสำหรับ <span className="font-semibold text-slate-900">{datasetType.toUpperCase()}</span>:{' '}
            <span className="font-mono text-[11px] text-slate-800">{requiredColsMap[datasetType].join(', ')}</span>
          </div>

          <textarea
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            rows={7}
            className="w-full p-3 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0F2342]"
            placeholder="วางข้อมูล CSV ที่นี่..."
          />

          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={handleValidateCsv}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2342] hover:bg-[#16325c] rounded-md transition-colors whitespace-nowrap"
            >
              ตรวจสอบรูปแบบและฟิลด์จำเป็น
            </button>
            {parsedBuffer && parsedBuffer.rows.length > 0 && (
              <button
                onClick={handleCommitValidRows}
                className="px-4 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 rounded-md transition-colors whitespace-nowrap"
              >
                นำเข้าเฉพาะแถวที่ถูกต้อง ({parsedBuffer.rows.length} แถว)
              </button>
            )}
          </div>

          {importNotice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {importNotice}
            </div>
          )}

          {summary && (
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <div className="text-xs text-slate-700 tabular-nums">
                ผลตรวจไฟล์ CSV: ทั้งหมด <span className="font-mono font-semibold">{summary.total}</span> แถว · ผ่าน{' '}
                <span className="font-mono font-semibold text-emerald-700">{summary.valid}</span> แถว · พบข้อผิดพลาด{' '}
                <span className="font-mono font-semibold text-red-700">{issues.length}</span> รายการ
              </div>

              {issues.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-red-50 border-b border-red-200 text-red-900">
                        <th className="py-2 px-3 whitespace-nowrap">แถวที่</th>
                        <th className="py-2 px-3 whitespace-nowrap">ฟิลด์</th>
                        <th className="py-2 px-3 whitespace-nowrap">ค่าที่พบ</th>
                        <th className="py-2 px-3">รายละเอียดข้อผิดพลาด</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {issues.map((iss, idx) => (
                        <tr key={`${iss.row}-${iss.field}-${idx}`}>
                          <td className="py-2 px-3 font-mono tabular-nums text-slate-900">{iss.row}</td>
                          <td className="py-2 px-3 font-mono text-red-700">{iss.field}</td>
                          <td className="py-2 px-3 font-mono text-slate-600">{iss.value || '(ว่าง)'}</td>
                          <td className="py-2 px-3 text-slate-800">{iss.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
          <div className="text-xs text-slate-600 pb-4 border-b border-slate-100">
            ขั้นตอนการอ่านเอกสารแยกจากการตรวจสอบยอด: Gemini จะสกัดเป็น JSON พร้อมอ้างอิงหน้าเอกสาร ฟิลด์ที่ไม่ชัดจะเป็น{' '}
            <span className="font-mono font-semibold text-slate-900">null</span> เพื่อให้เจ้าหน้าที่ตรวจแก้ก่อนส่งเข้า Rule Engine เดิม
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-900">
                  แหล่งเอกสารจำลอง (อัปโหลดไฟล์ หรือแก้ไขข้อความ)
                </label>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#0F2342] border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap">
                  <FileText className="w-3.5 h-3.5" />
                  แนบ PDF / ภาพ
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={handleGeminiFileChange}
                    className="sr-only"
                  />
                </label>
              </div>

              {selectedFile ? (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex items-center justify-between text-xs">
                  <span className="text-slate-800 truncate">ไฟล์ที่เลือก: {selectedFile.name} ({selectedFile.mimeType})</span>
                  <button
                    onClick={() => setSelectedFile(null)}
                    className="text-red-700 hover:underline ml-2 whitespace-nowrap"
                  >
                    เอาออก
                  </button>
                </div>
              ) : (
                <textarea
                  value={docText}
                  onChange={(e) => setDocText(e.target.value)}
                  rows={10}
                  className="w-full p-3 text-xs font-mono border border-slate-300 rounded-md focus:outline-none focus:border-[#0F2342]"
                />
              )}

              <button
                onClick={handleRunGeminiExtract}
                disabled={extractLoading}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F2342] hover:bg-[#16325c] rounded-md disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {extractLoading ? 'กำลังอ่านเอกสารผ่านเซิร์ฟเวอร์...' : 'สกัดข้อมูลเป็น JSON ด้วย Gemini'}
              </button>

              {extractError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{extractError}</span>
                </div>
              )}

              {draftCommitted && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-md text-xs text-emerald-800 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  {draftCommitted}
                </div>
              )}
            </div>

            <div className="space-y-4">
              <h3 className="text-xs font-semibold text-slate-900">
                แบบฟอร์มตรวจทานข้อมูลก่อนส่งเข้า Rule Engine
              </h3>

              {!draft ? (
                <div className="p-8 bg-slate-50 border border-dashed border-slate-300 rounded-md text-center text-xs text-slate-500">
                  กด “สกัดข้อมูลเป็น JSON ด้วย Gemini” เพื่อดูผลสกัด หลักฐานหน้าเอกสาร และฟิลด์ null ที่ต้องให้คนตรวจแก้
                </div>
              ) : (
                <div className="space-y-4 text-xs">
                  {draft.unclear_fields.length > 0 && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-amber-900">
                      พบฟิลด์ไม่ชัดเจน ({draft.unclear_fields.length}):{' '}
                      <span className="font-mono">{draft.unclear_fields.join(', ')}</span> — ระบบตั้งเป็น null เพื่อไม่ให้เดาค่า
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-2">
                    <label>
                      <span className="text-[11px] text-slate-600">vendor_id</span>
                      <input
                        value={draft.vendor_id ?? ''}
                        onChange={(e) => updateDraftField('vendor_id', e.target.value)}
                        placeholder="null"
                        className={`mt-0.5 w-full px-2 py-1.5 font-mono text-xs border rounded ${
                          draft.vendor_id ? 'border-slate-300' : 'border-amber-400 bg-amber-50'
                        }`}
                      />
                    </label>
                    <label>
                      <span className="text-[11px] text-slate-600">invoice_no</span>
                      <input
                        value={draft.invoice_no ?? ''}
                        onChange={(e) => updateDraftField('invoice_no', e.target.value)}
                        placeholder="null"
                        className={`mt-0.5 w-full px-2 py-1.5 font-mono text-xs border rounded ${
                          draft.invoice_no ? 'border-slate-300' : 'border-amber-400 bg-amber-50'
                        }`}
                      />
                    </label>
                    <label>
                      <span className="text-[11px] text-slate-600">invoice_date</span>
                      <input
                        value={draft.invoice_date ?? ''}
                        onChange={(e) => updateDraftField('invoice_date', e.target.value)}
                        placeholder="null"
                        className={`mt-0.5 w-full px-2 py-1.5 font-mono text-xs border rounded ${
                          draft.invoice_date ? 'border-slate-300' : 'border-amber-400 bg-amber-50'
                        }`}
                      />
                    </label>
                  </div>

                  <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                    {draft.lines.map((line, i) => (
                      <div key={i} className="p-3 space-y-2">
                        <div className="text-[11px] text-slate-500 font-medium">
                          รายการที่ {i + 1} · หน้าที่ {line.page ?? 'ไม่ระบุ'}
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            ['po_no', 'po_line_no', 'item_code', 'unit', 'qty', 'unit_price', 'discount', 'tax', 'total'] as const
                          ).map((field) => {
                            const val = line[field];
                            const isNull = val === null || val === undefined || val === '';
                            return (
                              <label key={field}>
                                <span className="text-[10px] text-slate-500 font-mono">{field}</span>
                                <input
                                  value={val ?? ''}
                                  onChange={(e) => updateDraftLine(i, field, e.target.value)}
                                  placeholder="null"
                                  className={`mt-0.5 w-full px-2 py-1 text-[11px] font-mono border rounded ${
                                    isNull ? 'border-amber-400 bg-amber-50' : 'border-slate-300'
                                  }`}
                                />
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  {draft.evidence.length > 0 && (
                    <div>
                      <div className="text-[11px] font-semibold text-slate-700 mb-1.5">หลักฐานอ้างอิงหน้าเอกสาร</div>
                      <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-md divide-y divide-slate-100 text-[11px]">
                        {draft.evidence.map((ev, idx) => (
                          <div key={idx} className="px-3 py-1.5 flex items-baseline justify-between gap-3">
                            <span className="font-mono text-slate-800 shrink-0">
                              {ev.field} (หน้า {ev.page ?? '-'})
                            </span>
                            <span className="text-slate-600 truncate">{ev.snippet ?? 'null'}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    onClick={handleSendDraftToEngine}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap"
                  >
                    <Send className="w-3.5 h-3.5" />
                    ยืนยันผลการตรวจแก้และส่งเข้า Rule Engine
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
