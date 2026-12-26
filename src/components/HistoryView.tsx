import { useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { buildCsvString, downloadCsvFile } from '../data/csvUtils';
import { AuditLogEntry } from '../types/invoice';

interface HistoryViewProps {
  logs: AuditLogEntry[];
}

const ACTION_LABEL: Record<AuditLogEntry['action'], string> = {
  VERIFY: 'ตรวจกฎอัตโนมัติ',
  APPROVE: 'อนุมัติจ่าย (จำลอง)',
  REJECT: 'ส่งกลับ/ปฏิเสธ',
  DATA_MODIFIED: 'แก้ไขข้อมูลเอกสาร',
  INVALIDATE: 'ยกเลิกการอนุมัติอัตโนมัติ',
  IMPORT_CSV: 'นำเข้า CSV',
  GEMINI_EXTRACT: 'Gemini อ่านเอกสาร',
  GEMINI_EXPLAIN: 'Gemini อธิบายผล',
  RESET: 'รีเซ็ตข้อมูลจำลอง',
};

function formatThaiTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString('th-TH', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function HistoryView({ logs }: HistoryViewProps) {
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('ALL');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actionFilter !== 'ALL' && l.action !== actionFilter) return false;
      if (!q) return true;
      return (
        l.invoice_no.toLowerCase().includes(q) ||
        l.actor_name.toLowerCase().includes(q) ||
        l.reason.toLowerCase().includes(q) ||
        l.before_status.toLowerCase().includes(q) ||
        l.after_status.toLowerCase().includes(q)
      );
    });
  }, [logs, search, actionFilter]);

  const handleExport = () => {
    const headers = [
      'id',
      'timestamp',
      'invoice_no',
      'action',
      'actor_name',
      'actor_role',
      'data_version',
      'before_status',
      'after_status',
      'reason',
    ];
    const rows = filtered.map((l) => [
      l.id,
      l.timestamp,
      l.invoice_no,
      l.action,
      l.actor_name,
      l.actor_role,
      l.data_version,
      l.before_status,
      l.after_status,
      l.reason,
    ]);
    downloadCsvFile('audit_log.csv', buildCsvString(headers, rows));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">ประวัติการดำเนินการ (Audit Log)</h1>
          <p className="text-xs text-slate-600 mt-1 tabular-nums">
            บันทึกผู้ดำเนินการ เวลา รุ่นข้อมูล เหตุผล และสถานะก่อน–หลัง ครบทั้งหมด {logs.length} รายการ
          </p>
        </div>
        <button
          onClick={handleExport}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-[#0F2342] border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          ส่งออก Audit Log CSV
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ค้นหาเลขที่เอกสาร, ผู้ดำเนินการ, เหตุผล..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md focus:outline-none focus:border-[#0F2342]"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0F2342]"
        >
          <option value="ALL">ทุกกิจกรรม</option>
          {(Object.keys(ACTION_LABEL) as AuditLogEntry['action'][]).map((k) => (
            <option key={k} value={k}>
              {ACTION_LABEL[k]}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600">
                <th className="py-2.5 px-4 whitespace-nowrap">เวลา</th>
                <th className="py-2.5 px-3 whitespace-nowrap">เลขที่เอกสาร</th>
                <th className="py-2.5 px-3 whitespace-nowrap">กิจกรรม</th>
                <th className="py-2.5 px-3 whitespace-nowrap">ผู้ดำเนินการ / บทบาท</th>
                <th className="py-2.5 px-3 whitespace-nowrap">รุ่นข้อมูล</th>
                <th className="py-2.5 px-3 whitespace-nowrap">สถานะก่อน → หลัง</th>
                <th className="py-2.5 px-4">เหตุผล</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-500">
                    ยังไม่มีรายการบันทึกตามเงื่อนไขที่เลือก
                  </td>
                </tr>
              ) : (
                filtered.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600 whitespace-nowrap tabular-nums">
                      {formatThaiTimestamp(entry.timestamp)}
                    </td>
                    <td className="py-3 px-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                      {entry.invoice_no}
                    </td>
                    <td className="py-3 px-3 text-slate-900 whitespace-nowrap">
                      {ACTION_LABEL[entry.action]}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <div className="text-slate-900">{entry.actor_name}</div>
                      <div className="text-[11px] text-slate-500 font-mono">{entry.actor_role}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      v{entry.data_version}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                      {entry.before_status} → {entry.after_status}
                    </td>
                    <td className="py-3 px-4 text-slate-700 min-w-[200px]">{entry.reason}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
