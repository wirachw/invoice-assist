import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { buildCsvString, downloadCsvFile } from '../data/csvUtils';
import {
  InvoiceVerificationResult,
  PolicyConfig,
  RuleCode,
} from '../types/invoice';
import { formatMoneyTHB } from '../validation/decimal';
import { RULE_META } from '../validation/ruleEngine';
import { VerificationStatusText } from './StatusText';

interface ResultsViewProps {
  verifications: InvoiceVerificationResult[];
  staleKeys: Set<string>;
  policy: PolicyConfig;
  onInspectInvoice: (invoiceKey: string) => void;
}

export function ResultsView({
  verifications,
  staleKeys,
  policy,
  onInspectInvoice,
}: ResultsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'READY_FOR_APPROVAL' | 'NEEDS_REVIEW'>('ALL');
  const [ruleFilter, setRuleFilter] = useState<string>('ALL');

  const counts = useMemo(() => {
    const ready = verifications.filter((v) => !staleKeys.has(v.invoice_key) && v.status === 'READY_FOR_APPROVAL').length;
    const review = verifications.filter((v) => !staleKeys.has(v.invoice_key) && v.status === 'NEEDS_REVIEW').length;
    const stale = verifications.filter((v) => staleKeys.has(v.invoice_key)).length;
    return { total: verifications.length, ready, review, stale };
  }, [verifications, staleKeys]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return verifications.filter((v) => {
      if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
      if (ruleFilter !== 'ALL' && !v.failed_rules.includes(ruleFilter as RuleCode)) return false;
      if (!q) return true;
      return (
        v.invoice_no.toLowerCase().includes(q) ||
        v.vendor_id.toLowerCase().includes(q) ||
        v.vendor_name.toLowerCase().includes(q) ||
        v.po_nos.join(' ').toLowerCase().includes(q)
      );
    });
  }, [verifications, search, statusFilter, ruleFilter]);

  const handleExportCsv = () => {
    const headers = [
      'invoice_no',
      'vendor_id',
      'vendor_name',
      'po_no',
      'po_line_no',
      'item_code',
      'unit',
      'inv_qty',
      'po_ordered_qty',
      'gr_received_total',
      'prior_billed_qty',
      'gr_available_qty',
      'inv_unit_price',
      'po_unit_price',
      'inv_discount',
      'inv_tax',
      'calc_tax',
      'inv_total',
      'calc_total',
      'status',
      'failed_rules',
      'data_version',
    ];
    const rows: Array<Array<unknown>> = [];
    for (const v of filtered) {
      for (const lc of v.line_comparisons) {
        rows.push([
          v.invoice_no,
          v.vendor_id,
          v.vendor_name,
          v.po_nos.join('|'),
          lc.po_line_no,
          lc.item_code,
          lc.unit,
          lc.inv_qty,
          lc.po_ordered_qty ?? '',
          lc.gr_received_total ?? '',
          lc.prior_billed_qty,
          lc.gr_available_qty ?? '',
          lc.inv_unit_price,
          lc.po_unit_price ?? '',
          lc.inv_discount,
          lc.inv_tax,
          lc.calc_tax ?? '',
          lc.inv_total,
          lc.calc_total ?? '',
          staleKeys.has(v.invoice_key) ? 'STALE' : v.status,
          lc.failed_rules.join('|'),
          v.data_version,
        ]);
      }
    }
    const content = buildCsvString(headers, rows);
    downloadCsvFile('invoice_verification_results.csv', content);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">ผลตรวจจับคู่ระดับบรรทัด</h1>
          <p className="text-xs text-slate-600 mt-1 tabular-nums">
            สรุปจากข้อมูลจริง: ทั้งหมด {counts.total} · พร้อมให้คนอนุมัติ {counts.ready} · ต้องตรวจสอบ {counts.review} · ต้องตรวจใหม่ {counts.stale}
          </p>
        </div>
        <button
          onClick={handleExportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F2342] border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          ส่งออกผลตรวจ CSV
        </button>
      </div>

      {/* Explicit Policy Info */}
      <div className="bg-slate-50 border border-slate-200 rounded-lg px-4 py-3 text-xs text-slate-700 flex flex-wrap items-center gap-x-4 gap-y-1">
        <span>กติกาที่ใช้ตรวจ: VAT {Number(policy.vatRate) * 100}%</span>
        <span aria-hidden="true">·</span>
        <span>การปัดเศษ: {policy.roundingMode} ({policy.moneyScale} ตำแหน่ง)</span>
        <span aria-hidden="true">·</span>
        <span>จัดสรรยอด GR: FIFO ตามเลขที่ GR และบรรทัด</span>
        <span aria-hidden="true">·</span>
        <span>สถานะประวัติที่นับ: {policy.countedHistoryStatuses.join(', ')}</span>
        <span aria-hidden="true">·</span>
        <span>PO ที่มีผล: ฉบับแก้ไขสูงสุดที่มีสถานะ ACTIVE</span>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาเลขที่ใบแจ้งหนี้, PO, ผู้ขาย..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0F2342]"
            />
          </div>

          <select
            value={ruleFilter}
            onChange={(e) => setRuleFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0F2342]"
          >
            <option value="ALL">ทุกกฎ (R01–R08)</option>
            {(Object.keys(RULE_META) as RuleCode[]).map((rc) => (
              <option key={rc} value={rc}>
                {rc} · {RULE_META[rc].title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          {(
            [
              { id: 'ALL', label: 'ทั้งหมด' },
              { id: 'READY_FOR_APPROVAL', label: 'พร้อมอนุมัติ' },
              { id: 'NEEDS_REVIEW', label: 'ต้องตรวจสอบ' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                statusFilter === tab.id ? 'bg-white text-slate-900 font-medium shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Detailed Comparison Table */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">ใบแจ้งหนี้ / PO</th>
                <th className="py-2.5 px-3 whitespace-nowrap">สินค้า (บรรทัด)</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">Inv Qty</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">PO สั่ง</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">GR รับ/ประวัติ</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">GR คงเหลือ</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">ราคา Inv / PO</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">VAT Inv / คำนวณ</th>
                <th className="py-2.5 px-3 text-right whitespace-nowrap">รวม Inv / คำนวณ</th>
                <th className="py-2.5 px-4 whitespace-nowrap">สถานะ / กฎไม่ผ่าน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs tabular-nums">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center text-slate-500">
                    ไม่พบผลตรวจตามตัวกรองที่เลือก
                  </td>
                </tr>
              ) : (
                filtered.flatMap((v) =>
                  v.line_comparisons.map((lc) => (
                    <tr
                      key={`${v.invoice_key}-${lc.invoice_line_id}`}
                      onClick={() => onInspectInvoice(v.invoice_key)}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono font-medium text-slate-900">{v.invoice_no}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {v.vendor_id} · {v.po_nos.join(', ')}
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <div className="text-slate-900 font-mono">{lc.item_code || '-'}</div>
                        <div className="text-[11px] text-slate-500">
                          บรรทัด {lc.po_line_no} · {lc.unit}
                          {lc.po_revision_used ? ` · Rev ${lc.po_revision_used}` : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono">{lc.inv_qty}</td>
                      <td className="py-3 px-3 text-right font-mono text-slate-600">
                        {lc.po_ordered_qty ?? '-'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-slate-600 whitespace-nowrap">
                        {lc.gr_received_total ?? 'ไม่มี'} / {lc.prior_billed_qty}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        {lc.gr_available_qty ?? '-'}
                      </td>
                      <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                        <div className="text-slate-900">{formatMoneyTHB(lc.inv_unit_price)}</div>
                        <div className="text-[11px] text-slate-500">{formatMoneyTHB(lc.po_unit_price)}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                        <div className="text-slate-900">{formatMoneyTHB(lc.inv_tax)}</div>
                        <div className="text-[11px] text-slate-500">{formatMoneyTHB(lc.calc_tax)}</div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono whitespace-nowrap">
                        <div className="text-slate-900">{formatMoneyTHB(lc.inv_total)}</div>
                        <div className="text-[11px] text-slate-500">{formatMoneyTHB(lc.calc_total)}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <VerificationStatusText status={staleKeys.has(v.invoice_key) ? 'STALE' : v.status} />
                        {lc.failed_rules.length > 0 && (
                          <div className="text-[11px] font-mono text-red-700 mt-0.5">
                            {lc.failed_rules.join(', ')}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reference Rule Legend */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {(Object.keys(RULE_META) as RuleCode[]).map((code) => (
          <div key={code} className="bg-white border border-slate-200 rounded-md p-3">
            <div className="font-semibold text-slate-900 font-mono">{code}</div>
            <div className="font-medium text-slate-800 mt-0.5">{RULE_META[code].title}</div>
            <p className="text-[11px] text-slate-500 mt-1">{RULE_META[code].description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
