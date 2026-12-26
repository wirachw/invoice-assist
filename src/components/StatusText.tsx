import { AlertCircle, CheckCircle2, Clock, ShieldAlert, XCircle } from 'lucide-react';
import { ApprovalStatus, VerificationStatus } from '../types/invoice';

export function verificationStatusLabel(status: VerificationStatus): string {
  switch (status) {
    case 'READY_FOR_APPROVAL':
      return 'พร้อมให้คนอนุมัติ';
    case 'NEEDS_REVIEW':
      return 'ต้องตรวจสอบ';
    case 'STALE':
      return 'ต้องตรวจใหม่ (ข้อมูลเปลี่ยน)';
  }
}

export function approvalStatusLabel(status: ApprovalStatus): string {
  switch (status) {
    case 'PENDING':
      return 'รอดำเนินการ';
    case 'APPROVED':
      return 'อนุมัติจ่ายแล้ว (จำลอง)';
    case 'REJECTED':
      return 'ส่งกลับ/ปฏิเสธ';
    case 'INVALIDATED':
      return 'ยกเลิกอัตโนมัติ (ข้อมูลเปลี่ยน)';
  }
}

export function VerificationStatusText({ status }: { status: VerificationStatus }) {
  if (status === 'READY_FOR_APPROVAL') {
    return (
      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium text-xs whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        พร้อมให้คนอนุมัติ
      </span>
    );
  }
  if (status === 'STALE') {
    return (
      <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium text-xs whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" />
        ต้องตรวจใหม่
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-red-700 font-medium text-xs whitespace-nowrap">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
      ต้องตรวจสอบ
    </span>
  );
}

export function ApprovalStatusText({ status }: { status: ApprovalStatus }) {
  if (status === 'APPROVED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium text-xs whitespace-nowrap">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
        อนุมัติแล้ว
      </span>
    );
  }
  if (status === 'REJECTED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-red-700 font-medium text-xs whitespace-nowrap">
        <XCircle className="w-3.5 h-3.5 shrink-0" />
        ปฏิเสธ
      </span>
    );
  }
  if (status === 'INVALIDATED') {
    return (
      <span className="inline-flex items-center gap-1.5 text-amber-700 font-medium text-xs whitespace-nowrap">
        <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
        ถูกยกเลิก (ต้องตรวจใหม่)
      </span>
    );
  }
  return (
    <span className="text-slate-600 text-xs whitespace-nowrap">
      รอดำเนินการ
    </span>
  );
}
