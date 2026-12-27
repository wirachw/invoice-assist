import {
  AuditLogEntry,
  GoodsReceiptLine,
  HistoryLine,
  InvoiceApprovalRecord,
  InvoiceLine,
  InvoiceVerificationResult,
  PurchaseOrderLine,
} from '../types/invoice';

export interface WorkspaceStateSnapshot {
  invoices: InvoiceLine[];
  pos: PurchaseOrderLine[];
  grs: GoodsReceiptLine[];
  history: HistoryLine[];
  verifications: InvoiceVerificationResult[];
  dataVersions: Record<string, number>;
  staleKeys: string[];
  approvals: Record<string, InvoiceApprovalRecord>;
}

export interface FullWorkspaceResponse extends WorkspaceStateSnapshot {
  auditLogs: AuditLogEntry[];
}

export async function fetchWorkspaceState(): Promise<FullWorkspaceResponse> {
  const res = await fetch('/api/state');
  if (!res.ok) {
    throw new Error(`โหลดข้อมูลไม่สำเร็จ (${res.status})`);
  }
  return (await res.json()) as FullWorkspaceResponse;
}

export async function persistWorkspaceState(snapshot: WorkspaceStateSnapshot): Promise<void> {
  const res = await fetch('/api/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(snapshot),
  });
  if (!res.ok) {
    throw new Error(`บันทึกข้อมูลไม่สำเร็จ (${res.status})`);
  }
}

export async function persistAuditLogs(entries: AuditLogEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const res = await fetch('/api/audit-logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entries }),
  });
  if (!res.ok) {
    throw new Error(`บันทึก Audit Log ไม่สำเร็จ (${res.status})`);
  }
}

export async function resetWorkspaceOnServer(
  actorName: string,
  actorRole: string
): Promise<FullWorkspaceResponse> {
  const res = await fetch('/api/state/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ actorName, actorRole }),
  });
  if (!res.ok) {
    throw new Error(`รีเซ็ตข้อมูลไม่สำเร็จ (${res.status})`);
  }
  return (await res.json()) as FullWorkspaceResponse;
}
