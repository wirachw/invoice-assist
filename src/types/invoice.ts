export type RuleCode = 'R01' | 'R02' | 'R03' | 'R04' | 'R05' | 'R06' | 'R07' | 'R08';

export type VerificationStatus = 'READY_FOR_APPROVAL' | 'NEEDS_REVIEW' | 'STALE';

export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'INVALIDATED';

export type HistoryStatus = 'DRAFT' | 'PENDING' | 'POSTED' | 'APPROVED' | 'PAID' | 'REJECTED' | 'CANCELLED';

export type PoRevisionStatus = 'ACTIVE' | 'SUPERSEDED';

export type UserRole = 'AP_CLERK' | 'AP_MANAGER' | 'AUDITOR';

export type AppPage = 'dashboard' | 'import' | 'results' | 'approval' | 'history' | 'tests';

export interface PolicyConfig {
  vatRate: string; // decimal string e.g. "0.07"
  roundingMode: 'HALF_UP';
  moneyScale: number; // 2 decimals for THB
  amountTolerance: string; // "0.00" exact match in prototype
  countedHistoryStatuses: HistoryStatus[];
  grAllocationMethod: 'FIFO_BY_GR_NO_LINE';
  effectivePoRule: 'ACTIVE_MAX_REVISION';
}

export interface VendorInfo {
  vendor_id: string;
  vendor_name: string;
  tax_id: string;
}

export interface InvoiceLine {
  id: string;
  vendor_id: string;
  invoice_no: string;
  po_no: string;
  po_line_no: number | string;
  item_code: string;
  unit: string;
  qty: string;
  unit_price: string;
  discount: string;
  tax: string;
  total: string;
  invoice_date?: string;
  due_date?: string;
  case_id?: string;
  notes?: string;
}

export interface PurchaseOrderLine {
  po_no: string;
  revision: number;
  status?: PoRevisionStatus;
  vendor_id: string;
  po_line_no: number;
  item_code: string;
  item_name?: string;
  unit: string;
  ordered_qty: string;
  unit_price: string;
}

export interface GoodsReceiptLine {
  gr_no: string;
  gr_line_no: number;
  po_no: string;
  po_line_no: number;
  received_qty: string;
  received_date?: string;
}

export interface HistoryLine {
  vendor_id: string;
  invoice_no: string;
  gr_no: string;
  gr_line_no: number;
  billed_qty: string;
  status: HistoryStatus;
  posted_date?: string;
}

export interface RuleFinding {
  rule_code: RuleCode;
  rule_name: string;
  severity: 'FAIL' | 'PASS';
  line_ref: string;
  expected: string;
  actual: string;
  difference: string;
  evidence: string;
}

export interface GrAllocationRecord {
  gr_no: string;
  gr_line_no: number;
  po_no: string;
  po_line_no: number;
  received_qty: string;
  prior_billed_qty: string;
  batch_allocated_qty: string;
  remaining_qty: string;
}

export interface LineComparison {
  invoice_line_id: string;
  po_line_no: string;
  item_code: string;
  unit: string;
  inv_qty: string;
  po_ordered_qty: string | null;
  gr_received_total: string | null;
  prior_billed_qty: string;
  gr_available_qty: string | null;
  po_available_qty: string | null;
  inv_unit_price: string;
  po_unit_price: string | null;
  inv_discount: string;
  inv_tax: string;
  calc_tax: string | null;
  inv_total: string;
  calc_total: string | null;
  po_revision_used: number | null;
  allocated_grs: GrAllocationRecord[];
  line_passed: boolean;
  failed_rules: RuleCode[];
}

export interface InvoiceVerificationResult {
  invoice_key: string; // `${vendor_id}::${invoice_no}`
  vendor_id: string;
  vendor_name: string;
  invoice_no: string;
  po_nos: string[];
  line_count: number;
  total_amount: string;
  status: VerificationStatus;
  failed_rules: RuleCode[];
  findings: RuleFinding[];
  passed_rules: RuleCode[];
  line_comparisons: LineComparison[];
  data_version: number;
  verified_at: string;
  policy_snapshot: PolicyConfig;
}

export interface InvoiceApprovalRecord {
  invoice_key: string;
  approval_status: ApprovalStatus;
  approved_by?: string;
  approved_role?: UserRole;
  approved_at?: string;
  reason?: string;
  verified_data_version?: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  invoice_key: string;
  invoice_no: string;
  action: 'VERIFY' | 'APPROVE' | 'REJECT' | 'DATA_MODIFIED' | 'INVALIDATE' | 'IMPORT_CSV' | 'GEMINI_EXTRACT' | 'GEMINI_EXPLAIN' | 'RESET';
  actor_name: string;
  actor_role: UserRole | 'SYSTEM' | 'AI_ASSISTANT';
  data_version: number;
  before_status: string;
  after_status: string;
  reason: string;
}

export interface CsvValidationIssue {
  row: number;
  field: string;
  value: string;
  message: string;
}

export interface CsvParseResult<T> {
  rows: T[];
  issues: CsvValidationIssue[];
  headers: string[];
  totalRows: number;
  validRows: number;
}

export interface TestCaseDataset {
  case_id: string;
  title: string;
  description: string;
  category: 'NORMAL' | 'ANOMALY' | 'WORKFLOW';
  invoices: InvoiceLine[];
  pos: PurchaseOrderLine[];
  grs: GoodsReceiptLine[];
  history: HistoryLine[];
}

export interface GroundTruthExpectation {
  case_id: string;
  expected_status: VerificationStatus | 'INVALIDATED_AND_STALE';
  expected_failed_rules: RuleCode[];
  expected_approval_status?: ApprovalStatus;
  rationale: string;
}

export interface TestExecutionRow {
  case_id: string;
  title: string;
  category: 'NORMAL' | 'ANOMALY' | 'WORKFLOW';
  expected_status: string;
  actual_status: string;
  expected_failed_rules: RuleCode[];
  actual_failed_rules: RuleCode[];
  passed: boolean;
  false_positive: boolean;
  missed_anomaly: boolean;
  detail: string;
  rationale: string;
}

export interface ExtractedInvoiceFieldEvidence {
  field: string;
  page: number | null;
  snippet: string | null;
}

export interface ExtractedInvoiceLineDraft {
  po_no: string | null;
  po_line_no: number | null;
  item_code: string | null;
  unit: string | null;
  qty: string | null;
  unit_price: string | null;
  discount: string | null;
  tax: string | null;
  total: string | null;
  page: number | null;
}

export interface ExtractedInvoiceDraft {
  vendor_id: string | null;
  vendor_name: string | null;
  invoice_no: string | null;
  invoice_date: string | null;
  lines: ExtractedInvoiceLineDraft[];
  evidence: ExtractedInvoiceFieldEvidence[];
  unclear_fields: string[];
  model_used?: string;
}

export interface GeminiExplainResponse {
  summary_th: string;
  rule_explanations: Array<{
    rule_code: string;
    explanation_th: string;
    recommended_human_action_th: string;
  }>;
  disclaimer_th: string;
  model_used?: string;
}
