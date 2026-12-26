import { useMemo, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import {
  InvoiceApprovalRecord,
  InvoiceLine,
  InvoiceVerificationResult,
} from '../types/invoice';
import { formatMoneyTHB } from '../validation/decimal';
import { InvoiceDetailPanel } from './InvoiceDetailPanel';
import { ApprovalStatusText, VerificationStatusText } from './StatusText';

interface DashboardViewProps {
  verifications: InvoiceVerificationResult[];
  invoices: InvoiceLine[];
  approvals: Record<string, InvoiceApprovalRecord>;
  dataVersions: Record<string, number>;
  staleKeys: Set<string>;
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
  onRunAllVerification: () => void;
  onUpdateLine: (lineId: string, updates: Partial<InvoiceLine>, reason: string) => void;
  onNavigateToApproval: () => void;
  onGeminiExplained: (invoiceKey: string, invoiceNo: string, modelUsed: string) => void;
}

type StatusFilter = 'ALL' | 'READY_FOR_APPROVAL' | 'NEEDS_REVIEW' | 'STALE';

export function DashboardView({
  verifications,
  invoices,
  approvals,
  dataVersions,
  staleKeys,
  selectedKey,
  onSelectKey,
  onRunAllVerification,
  onUpdateLine,
  onNavigateToApproval,
  onGeminiExplained,
}: DashboardViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('ALL');

  const stats = useMemo(() => {
    const total = verifications.length;
    const stale = verifications.filter((v) => staleKeys.has(v.invoice_key)).length;
    const ready = verifications.filter((v) => !staleKeys.has(v.invoice_key) && v.status === 'READY_FOR_APPROVAL').length;
    const review = verifications.filter((v) => !staleKeys.has(v.invoice_key) && v.status === 'NEEDS_REVIEW').length;
    const approved = verifications.filter((v) => approvals[v.invoice_key]?.approval_status === 'APPROVED').length;
    return { total, ready, review, stale, approved };
  }, [verifications, approvals, staleKeys]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return verifications.filter((v) => {
      const isStale = staleKeys.has(v.invoice_key);
      if (filter === 'STALE' && !isStale) return false;
      if (filter === 'READY_FOR_APPROVAL' && (isStale || v.status !== 'READY_FOR_APPROVAL')) return false;
      if (filter === 'NEEDS_REVIEW' && (isStale || v.status !== 'NEEDS_REVIEW')) return false;
      if (!q) return true;
      return (
        v.invoice_no.toLowerCase().includes(q) ||
        v.vendor_id.toLowerCase().includes(q) ||
        v.vendor_name.toLowerCase().includes(q) ||
        v.po_nos.join(' ').toLowerCase().includes(q) ||
        v.failed_rules.join(' ').toLowerCase().includes(q)
      );
    });
  }, [verifications, search, filter, staleKeys]);

  const selectedVerification =
    verifications.find((v) => v.invoice_key === selectedKey) ?? filtered[0] ?? null;

  const selectedRawLines = useMemo(() => {
    if (!selectedVerification) return [];
    return invoices.filter(
      (i) => i.vendor_id === selectedVerification.vendor_id && i.invoice_no === selectedVerification.invoice_no
    );
  }, [invoices, selectedVerification]);

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">ภาพรวมใบแจ้งหนี้</h1>
          <p className="text-xs text-slate-600 mt-1">
            ข้อมูลจำลองสำหรับต้นแบบเท่านั้น · ไม่มีการเชื่อม ERP โอนเงิน ส่งอีเมล หรือลงบัญชีจริง
          </p>
        </div>
        <button
          onClick={onRunAllVerification}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F2342] hover:bg-[#16325c] rounded-md transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          ตรวจสอบใหม่ทั้งหมด
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-600">ใบแจ้งหนี้ทั้งหมด</div>
          <div className="text-2xl font-semibold text-slate-900 mt-1 font-mono tabular-nums">
            {stats.total}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">นับจากข้อมูลจริงในชุดปัจจุบัน</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-600">พร้อมให้คนอนุมัติ</div>
          <div className="text-2xl font-semibold text-emerald-700 mt-1 font-mono tabular-nums">
            {stats.ready}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">ผ่านกฎกำหนดแน่นอนครบ R01–R08</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-600">ต้องตรวจสอบ</div>
          <div className="text-2xl font-semibold text-red-700 mt-1 font-mono tabular-nums">
            {stats.review}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            รอตรวจใหม่ (ข้อมูลเปลี่ยน): <span className="font-mono tabular-nums">{stats.stale}</span>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-600">อนุมัติจ่ายแล้ว (จำลอง)</div>
          <div className="text-2xl font-semibold text-[#0F2342] mt-1 font-mono tabular-nums">
            {stats.approved}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">ยืนยันโดยผู้มีอำนาจเท่านั้น</div>
        </div>
      </div>

      {/* Main Split: Table + Right Detail Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          {/* Toolbar */}
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="ค้นหาเลขที่ใบแจ้งหนี้, PO, ผู้ขาย, กฎ..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0F2342]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'ALL', label: 'ทั้งหมด' },
                  { id: 'READY_FOR_APPROVAL', label: 'พร้อมอนุมัติ' },
                  { id: 'NEEDS_REVIEW', label: 'ต้องตรวจ' },
                  { id: 'STALE', label: 'ข้อมูลเปลี่ยน' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 font-medium shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* High-Density Invoice Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-600">
                  <th className="py-2.5 px-4 whitespace-nowrap">เลขที่ใบแจ้งหนี้</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">ผู้ขาย</th>
                  <th className="py-2.5 px-3 text-right whitespace-nowrap">ยอดรวม (บาท)</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">ผลตรวจ</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">การอนุมัติ</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">กฎไม่ผ่าน</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-10 px-4 text-center text-slate-500">
                      ไม่พบรายการใบแจ้งหนี้ตามเงื่อนไขที่เลือก
                    </td>
                  </tr>
                ) : (
                  filtered.map((row) => {
                    const isSelected = selectedVerification?.invoice_key === row.invoice_key;
                    const isStale = staleKeys.has(row.invoice_key);
                    const appr = approvals[row.invoice_key]?.approval_status ?? 'PENDING';
                    return (
                      <tr
                        key={row.invoice_key}
                        onClick={() => onSelectKey(row.invoice_key)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-[#0F2342]/[0.06]' : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono font-medium text-slate-900 whitespace-nowrap">
                            {row.invoice_no}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono whitespace-nowrap">
                            {row.po_nos.join(', ')}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-slate-900 truncate max-w-[160px]">{row.vendor_name}</div>
                          <div className="text-[11px] text-slate-500 font-mono">{row.vendor_id}</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                          {formatMoneyTHB(row.total_amount)}
                        </td>
                        <td className="py-3 px-3">
                          <VerificationStatusText status={isStale ? 'STALE' : row.status} />
                        </td>
                        <td className="py-3 px-3">
                          <ApprovalStatusText status={appr} />
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-red-700 whitespace-nowrap">
                          {row.failed_rules.length > 0 ? row.failed_rules.join(', ') : '-'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Detail Panel */}
        <div className="xl:col-span-5">
          <InvoiceDetailPanel
            verification={selectedVerification}
            rawLines={selectedRawLines}
            approval={selectedVerification ? approvals[selectedVerification.invoice_key] : undefined}
            currentDataVersion={
              selectedVerification ? (dataVersions[selectedVerification.invoice_key] ?? 1) : 1
            }
            isStale={selectedVerification ? staleKeys.has(selectedVerification.invoice_key) : false}
            onUpdateLine={onUpdateLine}
            onReverify={onRunAllVerification}
            onNavigateToApproval={onNavigateToApproval}
            onGeminiExplained={onGeminiExplained}
          />
        </div>
      </div>
    </div>
  );
}
