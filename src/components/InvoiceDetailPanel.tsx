import { useState, useEffect } from 'react';
import { Pencil, RefreshCw, Sparkles, X, Check, AlertTriangle } from 'lucide-react';
import {
  GeminiExplainResponse,
  InvoiceApprovalRecord,
  InvoiceLine,
  InvoiceVerificationResult,
} from '../types/invoice';
import { formatMoneyTHB } from '../validation/decimal';
import { explainVerificationWithGemini } from '../services/geminiApi';
import { ApprovalStatusText, VerificationStatusText } from './StatusText';

interface InvoiceDetailPanelProps {
  verification: InvoiceVerificationResult | null;
  rawLines: InvoiceLine[];
  approval?: InvoiceApprovalRecord;
  currentDataVersion: number;
  isStale: boolean;
  onUpdateLine: (lineId: string, updates: Partial<InvoiceLine>, reason: string) => void;
  onReverify: () => void;
  onNavigateToApproval: () => void;
  onGeminiExplained: (invoiceKey: string, invoiceNo: string, modelUsed: string) => void;
  onClose?: () => void;
}

export function InvoiceDetailPanel({
  verification,
  rawLines,
  approval,
  currentDataVersion,
  isStale,
  onUpdateLine,
  onReverify,
  onNavigateToApproval,
  onGeminiExplained,
  onClose,
}: InvoiceDetailPanelProps) {
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState('');
  const [editQty, setEditQty] = useState('');
  const [editTax, setEditTax] = useState('');
  const [editTotal, setEditTotal] = useState('');
  const [editReason, setEditReason] = useState('');

  const [explainLoading, setExplainLoading] = useState(false);
  const [explainError, setExplainError] = useState<string | null>(null);
  const [explainData, setExplainData] = useState<GeminiExplainResponse | null>(null);

  useEffect(() => {
    setEditingLineId(null);
    setExplainData(null);
    setExplainError(null);
  }, [verification?.invoice_key]);

  if (!verification) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-8 text-center">
        <p className="text-sm text-slate-500">เลือกใบแจ้งหนี้จากตารางด้านซ้ายเพื่อดูรายละเอียดการตรวจสอบ</p>
      </div>
    );
  }

  const effectiveStatus = isStale ? 'STALE' : verification.status;

  const startEdit = (line: InvoiceLine) => {
    setEditingLineId(line.id);
    setEditPrice(line.unit_price);
    setEditQty(line.qty);
    setEditTax(line.tax);
    setEditTotal(line.total);
    setEditReason('ปรับปรุงข้อมูลเพื่อทดสอบการตรวจซ้ำ');
  };

  const saveEdit = (lineId: string) => {
    onUpdateLine(
      lineId,
      {
        qty: editQty.trim(),
        unit_price: editPrice.trim(),
        tax: editTax.trim(),
        total: editTotal.trim(),
      },
      editReason.trim() || 'แก้ไขข้อมูลเอกสาร'
    );
    setEditingLineId(null);
    setExplainData(null);
  };

  const handleAskGemini = async () => {
    setExplainLoading(true);
    setExplainError(null);
    try {
      const res = await explainVerificationWithGemini(verification);
      setExplainData(res);
      onGeminiExplained(verification.invoice_key, verification.invoice_no, res.model_used || 'gemini-3.5-flash-lite');
    } catch (err) {
      setExplainError(err instanceof Error ? err.message : 'ไม่สามารถเรียกผู้ช่วยอธิบายผลได้');
    } finally {
      setExplainLoading(false);
    }
  };

  return (
    <aside className="bg-white border border-slate-200 rounded-lg flex flex-col max-h-[calc(100vh-140px)] overflow-y-auto">
      {/* Header */}
      <div className="p-5 border-b border-slate-200">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 font-mono truncate">
              {verification.invoice_no}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              {verification.vendor_id} · {verification.vendor_name}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              PO: {verification.po_nos.join(', ') || '-'} · {verification.line_count} รายการ · รุ่นข้อมูล v{currentDataVersion}
            </p>
          </div>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md hover:bg-slate-100 shrink-0"
              aria-label="ปิดแผงรายละเอียด"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Status separation */}
        <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-slate-100">
          <div>
            <div className="text-[11px] text-slate-500 mb-1">สถานะผลตรวจ (Rule Engine)</div>
            <VerificationStatusText status={effectiveStatus} />
          </div>
          <div>
            <div className="text-[11px] text-slate-500 mb-1">สถานะการอนุมัติ (โดยคน)</div>
            <ApprovalStatusText status={approval?.approval_status ?? 'PENDING'} />
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
          <div>
            <span className="text-[11px] text-slate-500 block">ยอดรวมตามเอกสาร</span>
            <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
              {formatMoneyTHB(verification.total_amount)} บาท
            </span>
          </div>
          <div className="flex items-center gap-2">
            {isStale ? (
              <button
                onClick={onReverify}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0F2342] hover:bg-[#16325c] rounded-md transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                ตรวจซ้ำรุ่นล่าสุด
              </button>
            ) : (
              <button
                onClick={onNavigateToApproval}
                className="px-3 py-2 text-xs font-medium text-white bg-[#0F2342] hover:bg-[#16325c] rounded-md transition-colors whitespace-nowrap"
              >
                ไปหน้าตรวจสอบโดยคน
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Stale warning */}
      {isStale && (
        <div className="px-5 py-3 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <div>
            ข้อมูลเอกสารถูกแก้ไขเป็นรุ่น v{currentDataVersion} หลังการตรวจครั้งล่าสุด (v{verification.data_version}) กรุณากด “ตรวจซ้ำรุ่นล่าสุด” ก่อนพิจารณาอนุมัติ
          </div>
        </div>
      )}

      {/* Findings */}
      <div className="p-5 border-b border-slate-200">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-semibold text-slate-900">
            ผลการตรวจกฎ ({verification.findings.length === 0 ? 'ผ่านครบ R01–R08' : `ไม่ผ่าน ${verification.failed_rules.join(', ')}`})
          </h3>
          <span className="text-[11px] text-slate-500 font-mono">
            v{verification.data_version}
          </span>
        </div>

        {verification.findings.length === 0 ? (
          <p className="text-xs text-emerald-700">
            ข้อมูลเอกสารตรงตาม PO, GR, ประวัติการเรียกเก็บ และสูตรคำนวณทศนิยมทุกข้อ พร้อมให้ผู้มีอำนาจตรวจสอบและยืนยันอนุมัติ
          </p>
        ) : (
          <div className="divide-y divide-slate-100">
            {verification.findings.map((f, idx) => (
              <div key={`${f.rule_code}-${idx}`} className="py-3 first:pt-0 last:pb-0 text-xs">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold text-red-700">
                    {f.rule_code} · {f.rule_name}
                  </span>
                  <span className="text-[11px] text-slate-500 shrink-0">{f.line_ref}</span>
                </div>
                <div className="mt-1.5 grid grid-cols-1 gap-0.5 text-[11px] tabular-nums">
                  <div>
                    <span className="text-slate-500">คาดหวัง: </span>
                    <span className="text-slate-800 font-mono">{f.expected}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">พบจริง: </span>
                    <span className="text-red-700 font-mono">{f.actual}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">ส่วนต่าง: </span>
                    <span className="text-slate-900 font-medium font-mono">{f.difference}</span>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-slate-600">{f.evidence}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Line-level Comparison + Edit */}
      <div className="p-5 border-b border-slate-200">
        <h3 className="text-xs font-semibold text-slate-900 mb-3">
          เปรียบเทียบระดับบรรทัด (Invoice · PO · GR)
        </h3>
        <div className="divide-y divide-slate-100">
          {verification.line_comparisons.map((lc) => {
            const rawLine = rawLines.find((r) => r.id === lc.invoice_line_id);
            const isEditing = editingLineId === lc.invoice_line_id;

            return (
              <div key={lc.invoice_line_id} className="py-3 first:pt-0 last:pb-0 text-xs">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="font-medium text-slate-900">
                    บรรทัด {lc.po_line_no} · {lc.item_code} ({lc.unit})
                  </span>
                  {rawLine && !isEditing && (
                    <button
                      onClick={() => startEdit(rawLine)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#0F2342] hover:underline whitespace-nowrap"
                    >
                      <Pencil className="w-3 h-3" />
                      แก้ไขทดสอบ
                    </button>
                  )}
                </div>

                {isEditing ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2 mt-2">
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-slate-600">จำนวน (qty)</span>
                        <input
                          value={editQty}
                          onChange={(e) => setEditQty(e.target.value)}
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-600">ราคา/หน่วย</span>
                        <input
                          value={editPrice}
                          onChange={(e) => setEditPrice(e.target.value)}
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-600">ภาษี (tax)</span>
                        <input
                          value={editTax}
                          onChange={(e) => setEditTax(e.target.value)}
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-slate-600">ยอดรวม (total)</span>
                        <input
                          value={editTotal}
                          onChange={(e) => setEditTotal(e.target.value)}
                          className="mt-0.5 w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                        />
                      </label>
                    </div>
                    <label className="block">
                      <span className="text-[11px] text-slate-600">เหตุผลการแก้ไข (บันทึก Audit Log)</span>
                      <input
                        value={editReason}
                        onChange={(e) => setEditReason(e.target.value)}
                        className="mt-0.5 w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      />
                    </label>
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        onClick={() => setEditingLineId(null)}
                        className="px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-200 rounded"
                      >
                        ยกเลิก
                      </button>
                      <button
                        onClick={() => saveEdit(lc.invoice_line_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-[#0F2342] hover:bg-[#16325c] rounded"
                      >
                        <Check className="w-3 h-3" />
                        บันทึกการแก้ไข
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] tabular-nums">
                    <div>
                      <span className="text-slate-500">จำนวน Invoice / PO สั่ง: </span>
                      <span className="font-mono text-slate-900">
                        {lc.inv_qty} / {lc.po_ordered_qty ?? '-'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">GR คงเหลือใช้ได้: </span>
                      <span className="font-mono text-slate-900">
                        {lc.gr_available_qty ?? 'ไม่มี GR'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">ราคา Inv / PO{lc.po_revision_used ? ` (Rev ${lc.po_revision_used})` : ''}: </span>
                      <span className="font-mono text-slate-900">
                        {formatMoneyTHB(lc.inv_unit_price)} / {formatMoneyTHB(lc.po_unit_price)}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">VAT Inv / คำนวณ: </span>
                      <span className="font-mono text-slate-900">
                        {formatMoneyTHB(lc.inv_tax)} / {formatMoneyTHB(lc.calc_tax)}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Gemini Explain Strictly From Rule Results */}
      <div className="p-5">
        <div className="flex items-center justify-between gap-2 mb-2">
          <h3 className="text-xs font-semibold text-slate-900">คำอธิบายจากผู้ช่วย AI (อ้างผลกฎเท่านั้น)</h3>
          <button
            onClick={handleAskGemini}
            disabled={explainLoading}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-[#0F2342] border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {explainLoading ? 'กำลังอธิบาย...' : 'อธิบายผลตรวจ'}
          </button>
        </div>
        <p className="text-[11px] text-slate-500">
          AI ไม่คำนวณยอดเงินใหม่และไม่มีสิทธิ์อนุมัติหรือสั่งจ่ายเงิน
        </p>

        {explainError && (
          <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
            {explainError}
          </div>
        )}

        {explainData && (
          <div className="mt-3 bg-slate-50 border border-slate-200 rounded-md p-3 space-y-2.5 text-xs">
            <p className="text-slate-800 leading-relaxed">{explainData.summary_th}</p>
            {explainData.rule_explanations.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-200">
                {explainData.rule_explanations.map((re, i) => (
                  <div key={`${re.rule_code}-${i}`} className="text-[11px]">
                    <div className="font-semibold text-slate-900">{re.rule_code}</div>
                    <p className="text-slate-700">{re.explanation_th}</p>
                    <p className="text-slate-600 mt-0.5">แนวทางตรวจสอบ: {re.recommended_human_action_th}</p>
                  </div>
                ))}
              </div>
            )}
            <p className="text-[11px] text-slate-500 pt-2 border-t border-slate-200">
              {explainData.disclaimer_th}
            </p>
          </div>
        )}
      </div>
    </aside>
  );
}
