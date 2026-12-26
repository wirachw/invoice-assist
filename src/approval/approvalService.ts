import {
  AuditLogEntry,
  InvoiceApprovalRecord,
  InvoiceVerificationResult,
  UserRole,
  VerificationStatus,
} from '../types/invoice';

export const SIMULATED_ROLES: Record<
  UserRole,
  { label: string; defaultActor: string; description: string; canApprove: boolean }
> = {
  AP_CLERK: {
    label: 'เจ้าหน้าที่บัญชีจ่าย',
    defaultActor: 'นภาพร ศรีวิชัย',
    description: 'นำเข้า/แก้ไขข้อมูล และรันการตรวจสอบได้ แต่ไม่มีสิทธิ์อนุมัติจ่าย',
    canApprove: false,
  },
  AP_MANAGER: {
    label: 'ผู้จัดการบัญชีจ่าย',
    defaultActor: 'สมชาย วัฒนากุล',
    description: 'ตรวจสอบและยืนยันอนุมัติ/ปฏิเสธใบแจ้งหนี้ที่ผ่านผลตรวจล่าสุดได้ (บทบาทจำลองในต้นแบบ)',
    canApprove: true,
  },
  AUDITOR: {
    label: 'ผู้ตรวจสอบภายใน',
    defaultActor: 'อรุณี พิพัฒน์',
    description: 'ดูผลตรวจ ประวัติ Audit Log และรันชุดทดสอบได้อย่างเดียว',
    canApprove: false,
  },
};

export interface ApprovalActionResult {
  ok: boolean;
  error?: string;
  record?: InvoiceApprovalRecord;
  auditEntry?: AuditLogEntry;
}

function makeAuditId(): string {
  return `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
}

export function approveInvoice(params: {
  verification: InvoiceVerificationResult | undefined;
  currentDataVersion: number;
  actorName: string;
  actorRole: UserRole;
  reason: string;
  humanConfirmed: boolean;
  existingApproval?: InvoiceApprovalRecord;
}): ApprovalActionResult {
  const { verification, currentDataVersion, actorName, actorRole, reason, humanConfirmed, existingApproval } = params;

  if (!SIMULATED_ROLES[actorRole].canApprove) {
    return {
      ok: false,
      error: 'บทบาทปัจจุบันไม่มีสิทธิ์อนุมัติ (ต้องเป็นผู้จัดการบัญชีจ่าย และ AI ไม่มีสิทธิ์อนุมัติ)',
    };
  }
  if (!verification) {
    return { ok: false, error: 'ยังไม่พบผลตรวจล่าสุด กรุณารันการตรวจสอบก่อน' };
  }
  if (verification.data_version !== currentDataVersion || verification.status === 'STALE') {
    return {
      ok: false,
      error: `ข้อมูลมีการเปลี่ยนแปลงหลังตรวจ (ผลตรวจรุ่น v${verification.data_version} แต่ข้อมูลปัจจุบัน v${currentDataVersion}) กรุณาตรวจใหม่ก่อนอนุมัติ`,
    };
  }
  if (verification.status !== 'READY_FOR_APPROVAL' || verification.failed_rules.length > 0) {
    return {
      ok: false,
      error: `ไม่สามารถอนุมัติได้ เนื่องจากผลตรวจไม่ผ่านกฎ: ${verification.failed_rules.join(', ')}`,
    };
  }
  if (!humanConfirmed) {
    return { ok: false, error: 'กรุณาทำเครื่องหมายยืนยันโดยผู้มีอำนาจก่อนบันทึกอนุมัติ' };
  }
  if (!reason.trim()) {
    return { ok: false, error: 'กรุณาระบุเหตุผลการอนุมัติเพื่อบันทึกใน Audit Log' };
  }

  const now = new Date().toISOString();
  const beforeStatus = existingApproval?.approval_status ?? 'PENDING';
  const record: InvoiceApprovalRecord = {
    invoice_key: verification.invoice_key,
    approval_status: 'APPROVED',
    approved_by: actorName.trim() || SIMULATED_ROLES[actorRole].defaultActor,
    approved_role: actorRole,
    approved_at: now,
    reason: reason.trim(),
    verified_data_version: currentDataVersion,
  };

  const auditEntry: AuditLogEntry = {
    id: makeAuditId(),
    timestamp: now,
    invoice_key: verification.invoice_key,
    invoice_no: verification.invoice_no,
    action: 'APPROVE',
    actor_name: record.approved_by!,
    actor_role: actorRole,
    data_version: currentDataVersion,
    before_status: `${verification.status} / ${beforeStatus}`,
    after_status: `${verification.status} / APPROVED`,
    reason: reason.trim(),
  };

  return { ok: true, record, auditEntry };
}

export function rejectInvoice(params: {
  verification: InvoiceVerificationResult | undefined;
  currentDataVersion: number;
  actorName: string;
  actorRole: UserRole;
  reason: string;
  existingApproval?: InvoiceApprovalRecord;
}): ApprovalActionResult {
  const { verification, currentDataVersion, actorName, actorRole, reason, existingApproval } = params;

  if (!SIMULATED_ROLES[actorRole].canApprove) {
    return { ok: false, error: 'บทบาทปัจจุบันไม่มีสิทธิ์บันทึกการปฏิเสธ' };
  }
  if (!verification) {
    return { ok: false, error: 'ไม่พบข้อมูลใบแจ้งหนี้' };
  }
  if (!reason.trim()) {
    return { ok: false, error: 'กรุณาระบุเหตุผลการส่งกลับ/ปฏิเสธ' };
  }

  const now = new Date().toISOString();
  const beforeStatus = existingApproval?.approval_status ?? 'PENDING';
  const record: InvoiceApprovalRecord = {
    invoice_key: verification.invoice_key,
    approval_status: 'REJECTED',
    approved_by: actorName.trim() || SIMULATED_ROLES[actorRole].defaultActor,
    approved_role: actorRole,
    approved_at: now,
    reason: reason.trim(),
    verified_data_version: verification.data_version,
  };

  const auditEntry: AuditLogEntry = {
    id: makeAuditId(),
    timestamp: now,
    invoice_key: verification.invoice_key,
    invoice_no: verification.invoice_no,
    action: 'REJECT',
    actor_name: record.approved_by!,
    actor_role: actorRole,
    data_version: currentDataVersion,
    before_status: `${verification.status} / ${beforeStatus}`,
    after_status: `${verification.status} / REJECTED`,
    reason: reason.trim(),
  };

  return { ok: true, record, auditEntry };
}

export function handleDocumentMutation(params: {
  invoiceKey: string;
  invoiceNo: string;
  previousVersion: number;
  previousVerificationStatus: VerificationStatus;
  previousApproval?: InvoiceApprovalRecord;
  actorName: string;
  actorRole: UserRole;
  reason: string;
}): {
  newDataVersion: number;
  newVerificationStatus: VerificationStatus;
  newApproval: InvoiceApprovalRecord;
  auditEntries: AuditLogEntry[];
} {
  const now = new Date().toISOString();
  const newDataVersion = params.previousVersion + 1;
  const beforeApproval = params.previousApproval?.approval_status ?? 'PENDING';
  const wasApproved = beforeApproval === 'APPROVED';

  const newApproval: InvoiceApprovalRecord = {
    invoice_key: params.invoiceKey,
    approval_status: wasApproved ? 'INVALIDATED' : beforeApproval === 'REJECTED' ? 'INVALIDATED' : 'PENDING',
    approved_by: params.previousApproval?.approved_by,
    approved_role: params.previousApproval?.approved_role,
    approved_at: params.previousApproval?.approved_at,
    reason: wasApproved ? 'ถูกยกเลิกอัตโนมัติเนื่องจากเอกสารมีการแก้ไขหลังอนุมัติ' : params.previousApproval?.reason,
    verified_data_version: undefined,
  };

  const auditEntries: AuditLogEntry[] = [
    {
      id: makeAuditId(),
      timestamp: now,
      invoice_key: params.invoiceKey,
      invoice_no: params.invoiceNo,
      action: 'DATA_MODIFIED',
      actor_name: params.actorName,
      actor_role: params.actorRole,
      data_version: newDataVersion,
      before_status: `${params.previousVerificationStatus} / ${beforeApproval}`,
      after_status: `STALE / ${newApproval.approval_status}`,
      reason: params.reason,
    },
  ];

  if (wasApproved) {
    auditEntries.push({
      id: makeAuditId(),
      timestamp: now,
      invoice_key: params.invoiceKey,
      invoice_no: params.invoiceNo,
      action: 'INVALIDATE',
      actor_name: 'ระบบตรวจสอบอัตโนมัติ',
      actor_role: 'SYSTEM',
      data_version: newDataVersion,
      before_status: `${params.previousVerificationStatus} / APPROVED`,
      after_status: 'STALE / INVALIDATED',
      reason: 'ต้องตรวจสอบซ้ำและให้ผู้มีอำนาจยืนยันอนุมัติใหม่ก่อนดำเนินการ',
    });
  }

  return {
    newDataVersion,
    newVerificationStatus: 'STALE',
    newApproval,
    auditEntries,
  };
}
