import { useState } from 'react';
import { ShieldCheck, AlertCircle, CheckCircle2 } from 'lucide-react';
import { SIMULATED_ROLES } from '../approval/approvalService';
import {
  InvoiceApprovalRecord,
  InvoiceVerificationResult,
  UserRole,
} from '../types/invoice';
import { formatMoneyTHB } from '../validation/decimal';
import { ApprovalStatusText, VerificationStatusText } from './StatusText';

interface ApprovalViewProps {
  verifications: InvoiceVerificationResult[];
  approvals: Record<string, InvoiceApprovalRecord>;
  dataVersions: Record<string, number>;
  staleKeys: Set<string>;
  currentRole: UserRole;
  actorName: string;
  onChangeRole: (role: UserRole) => void;
  onChangeActorName: (name: string) => void;
  onApprove: (invoiceKey: string, reason: string, humanConfirmed: boolean) => { ok: boolean; error?: string };
  onReject: (invoiceKey: string, reason: string) => { ok: boolean; error?: string };
  onReverifyAll: () => void;
}

export function ApprovalView({
  verifications,
  approvals,
  dataVersions,
  staleKeys,
  currentRole,
  actorName,
  onChangeRole,
  onChangeActorName,
  onApprove,
  onReject,
  onReverifyAll,
}: ApprovalViewProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(
    verifications[0]?.invoice_key ?? null
  );
  const [reason, setReason] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const selected = verifications.find((v) => v.invoice_key === selectedKey) ?? verifications[0] ?? null;
  const roleInfo = SIMULATED_ROLES[currentRole];
  const isStale = selected ? staleKeys.has(selected.invoice_key) : false;
  const currentVersion = selected ? (dataVersions[selected.invoice_key] ?? 1) : 1;
  const selectedApproval = selected ? approvals[selected.invoice_key] : undefined;

  const canApproveSelected = Boolean(
    selected &&
      roleInfo.canApprove &&
      !isStale &&
      selected.status === 'READY_FOR_APPROVAL' &&
      selected.data_version === currentVersion &&
      selected.failed_rules.length === 0
  );

  const handleSelect = (key: string) => {
    setSelectedKey(key);
    setConfirmed(false);
    setReason('');
    setFeedback(null);
  };

  const doApprove = () => {
    if (!selected) return;
    const res = onApprove(selected.invoice_key, reason, confirmed);
    if (res.ok) {
      setFeedback({ type: 'ok', text: `บันทึกการอนุมัติใบแจ้งหนี้ ${selected.invoice_no} (จำลอง) ลง Audit Log เรียบร้อยแล้ว` });
      setConfirmed(false);
      setReason('');
    } else {
      setFeedback({ type: 'err', text: res.error || 'ไม่สามารถอนุมัติได้' });
    }
  };

  const doReject = () => {
    if (!selected) return;
    const res = onReject(selected.invoice_key, reason);
    if (res.ok) {
      setFeedback({ type: 'ok', text: `บันทึกการส่งกลับ/ปฏิเสธใบแจ้งหนี้ ${selected.invoice_no} ลง Audit Log เรียบร้อยแล้ว` });
      setConfirmed(false);
      setReason('');
    } else {
      setFeedback({ type: 'err', text: res.error || 'ไม่สามารถปฏิเสธได้' });
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">ตรวจสอบและอนุมัติโดยคน</h1>
        <p className="text-xs text-slate-600 mt-1">
          แยกสถานะการตรวจออกจากสถานะการอนุมัติอย่างชัดเจน · ต้นแบบใช้บทบาทจำลอง (ไม่ใช่ระบบสิทธิ์ใช้งานจริง) · AI ไม่มีสิทธิ์อนุมัติหรือจ่ายเงิน
        </p>
      </div>

      {/* Simulated Role Bar */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-900">ผู้ดำเนินการปัจจุบัน (บทบาทจำลอง)</div>
          <p className="text-[11px] text-slate-600">{roleInfo.description}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={currentRole}
            onChange={(e) => {
              const next = e.target.value as UserRole;
              onChangeRole(next);
              onChangeActorName(SIMULATED_ROLES[next].defaultActor);
              setFeedback(null);
            }}
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0F2342]"
          >
            {(Object.keys(SIMULATED_ROLES) as UserRole[]).map((r) => (
              <option key={r} value={r}>
                {SIMULATED_ROLES[r].label} {SIMULATED_ROLES[r].canApprove ? '(อนุมัติได้)' : '(อนุมัติไม่ได้)'}
              </option>
            ))}
          </select>

          <input
            value={actorName}
            onChange={(e) => onChangeActorName(e.target.value)}
            placeholder="ชื่อผู้ดำเนินการ"
            className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white w-44 focus:outline-none focus:border-[#0F2342]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Queue Table */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">เลขที่ใบแจ้งหนี้</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">ยอดรวม</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">ผลตรวจ</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">การอนุมัติ</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">รุ่น</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {verifications.map((v) => {
                  const sel = selected?.invoice_key === v.invoice_key;
                  const stale = staleKeys.has(v.invoice_key);
                  const appr = approvals[v.invoice_key]?.approval_status ?? 'PENDING';
                  const dv = dataVersions[v.invoice_key] ?? 1;
                  return (
                    <tr
                      key={v.invoice_key}
                      onClick={() => handleSelect(v.invoice_key)}
                      className={`cursor-pointer transition-colors ${
                        sel ? 'bg-[#0F2342]/[0.06]' : 'hover:bg-slate-50'
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-mono font-medium text-slate-900">{v.invoice_no}</div>
                        <div className="text-[11px] text-slate-500">{v.vendor_id} · {v.vendor_name}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatMoneyTHB(v.total_amount)}
                      </td>
                      <td className="py-3 px-3">
                        <VerificationStatusText status={stale ? 'STALE' : v.status} />
                      </td>
                      <td className="py-3 px-3">
                        <ApprovalStatusText status={appr} />
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">v{dv}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Approval Action Panel */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          {!selected ? (
            <p className="text-xs text-slate-500 text-center py-8">ไม่มีรายการใบแจ้งหนี้</p>
          ) : (
            <>
              <div className="pb-4 border-b border-slate-100">
                <div className="text-base font-mono font-semibold text-slate-900">{selected.invoice_no}</div>
                <div className="text-xs text-slate-600 mt-0.5">
                  {selected.vendor_id} · {selected.vendor_name}
                </div>
                <div className="text-lg font-mono font-semibold tabular-nums text-slate-900 mt-2">
                  {formatMoneyTHB(selected.total_amount)} บาท
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs pb-4 border-b border-slate-100">
                <div>
                  <div className="text-[11px] text-slate-500 mb-1">สถานะตรวจล่าสุด (v{selected.data_version})</div>
                  <VerificationStatusText status={isStale ? 'STALE' : selected.status} />
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 mb-1">สถานะอนุมัติ (ข้อมูล v{currentVersion})</div>
                  <ApprovalStatusText status={selectedApproval?.approval_status ?? 'PENDING'} />
                </div>
              </div>

              {selectedApproval?.approved_by && (
                <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-3">
                  ดำเนินการล่าสุดโดย: <span className="font-medium text-slate-900">{selectedApproval.approved_by}</span>
                  {selectedApproval.reason ? ` · เหตุผล: ${selectedApproval.reason}` : ''}
                </div>
              )}

              {isStale && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex items-start justify-between gap-3">
                  <span>ข้อมูลถูกแก้ไขหลังตรวจล่าสุด จึงไม่อนุญาตให้อนุมัติ</span>
                  <button
                    onClick={onReverifyAll}
                    className="text-xs font-medium underline whitespace-nowrap shrink-0"
                  >
                    ตรวจใหม่
                  </button>
                </div>
              )}

              {!isStale && selected.failed_rules.length > 0 && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800">
                  ไม่ผ่านกฎ: <span className="font-mono font-semibold">{selected.failed_rules.join(', ')}</span> — สามารถบันทึกปฏิเสธ/ส่งกลับได้ แต่ไม่สามารถอนุมัติจ่ายได้
                </div>
              )}

              <label className="block text-xs">
                <span className="text-slate-700 font-medium">เหตุผลในการพิจารณา (จำเป็นต้องระบุ)</span>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  placeholder="ระบุเหตุผลการอนุมัติ หรือเหตุผลที่ส่งกลับแก้ไข..."
                  className="mt-1 w-full p-2.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0F2342]"
                />
              </label>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 accent-[#0F2342]"
                />
                <span>
                  ข้าพเจ้าในฐานะผู้มีอำนาจ ({actorName || roleInfo.label}) ยืนยันว่าได้ตรวจทานเอกสารต้นฉบับและผลตรวจแล้ว (ระบบนี้เป็นต้นแบบจำลอง ไม่โอนเงินจริง)
                </span>
              </label>

              {feedback && (
                <div
                  className={`p-3 rounded-md text-xs flex items-start gap-2 border ${
                    feedback.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-red-50 border-red-200 text-red-800'
                  }`}
                >
                  {feedback.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              <div className="flex items-center gap-3 pt-2">
                <button
                  onClick={doApprove}
                  disabled={!canApproveSelected}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  ยืนยันอนุมัติจ่าย (จำลอง)
                </button>
                <button
                  onClick={doReject}
                  disabled={!roleInfo.canApprove}
                  className="px-4 py-2 text-xs font-medium text-red-700 border border-red-300 hover:bg-red-50 rounded-md disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                >
                  ส่งกลับ/ปฏิเสธ
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
