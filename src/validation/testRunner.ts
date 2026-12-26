import { approveInvoice, handleDocumentMutation } from '../approval/approvalService';
import { GROUND_TRUTH_EXPECTATIONS, TEST_CASE_DATASETS } from '../data/groundTruthTests';
import { DEFAULT_POLICY } from '../data/mockData';
import { InvoiceApprovalRecord, TestExecutionRow } from '../types/invoice';
import { runRuleEngine } from './ruleEngine';

export interface TestSuiteSummary {
  executedAt: string;
  rows: TestExecutionRow[];
  coreTotal: number;
  corePassed: number;
  anomaliesTotal: number;
  anomaliesCaught: number;
  normalsTotal: number;
  falsePositives: number;
  extraTestsPassed: number;
  extraTestsTotal: number;
  meetsTargetCriteria: boolean;
}

function sameRules(a: string[], b: string[]): boolean {
  const sA = [...a].sort().join(',');
  const sB = [...b].sort().join(',');
  return sA === sB;
}

export function executeGroundTruthTestSuite(): TestSuiteSummary {
  const executedAt = new Date().toISOString();
  const rows: TestExecutionRow[] = [];

  for (const dataset of TEST_CASE_DATASETS) {
    const gt = GROUND_TRUTH_EXPECTATIONS.find((g) => g.case_id === dataset.case_id);
    if (!gt) continue;

    if (dataset.case_id === 'CASE-12') {
      // Dynamic workflow test: Verify -> Approve -> Mutate -> Invalidate -> Re-verify
      const initialResult = runRuleEngine({
        invoices: dataset.invoices,
        pos: dataset.pos,
        grs: dataset.grs,
        history: dataset.history,
        policy: DEFAULT_POLICY,
        dataVersion: 1,
        verifiedAt: executedAt,
      })[0];

      const approvalMap: Record<string, InvoiceApprovalRecord> = {};
      const approveAttempt = approveInvoice({
        verification: initialResult,
        currentDataVersion: 1,
        actorName: 'สมชาย ผู้จัดการทดสอบ',
        actorRole: 'AP_MANAGER',
        reason: 'อนุมัติเพื่อทดสอบกรณีแก้เอกสารหลังตรวจ',
        humanConfirmed: true,
        existingApproval: approvalMap[initialResult.invoice_key],
      });

      if (approveAttempt.ok && approveAttempt.record) {
        approvalMap[initialResult.invoice_key] = approveAttempt.record;
      }

      const mutation = handleDocumentMutation({
        invoiceKey: initialResult.invoice_key,
        invoiceNo: initialResult.invoice_no,
        previousVersion: 1,
        previousVerificationStatus: initialResult.status,
        previousApproval: approvalMap[initialResult.invoice_key],
        actorName: 'เจ้าหน้าที่แก้ไขข้อมูล (จำลอง)',
        actorRole: 'AP_CLERK',
        reason: 'แก้ไขราคาต่อหน่วยหลังอนุมัติจาก 550.00 เป็น 590.00',
      });

      const mutatedInvoices = dataset.invoices.map((line) => ({
        ...line,
        unit_price: '590.00',
        tax: '413.00',
        total: '6313.00',
      }));
      const reVerified = runRuleEngine({
        invoices: mutatedInvoices,
        pos: dataset.pos,
        grs: dataset.grs,
        history: dataset.history,
        policy: DEFAULT_POLICY,
        dataVersion: mutation.newDataVersion,
        verifiedAt: executedAt,
      })[0];

      const invalidatedOk =
        mutation.newApproval.approval_status === 'INVALIDATED' &&
        mutation.newVerificationStatus === 'STALE' &&
        reVerified.failed_rules.includes('R04');

      rows.push({
        case_id: dataset.case_id,
        title: dataset.title,
        category: dataset.category,
        expected_status: 'INVALIDATED_AND_STALE',
        actual_status: `${mutation.newApproval.approval_status}_${mutation.newVerificationStatus}`,
        expected_failed_rules: gt.expected_failed_rules,
        actual_failed_rules: reVerified.failed_rules,
        passed: invalidatedOk,
        false_positive: false,
        missed_anomaly: !invalidatedOk,
        detail: `v1 อนุมัติสำเร็จ → แก้ราคาเป็น 590.00 (v${mutation.newDataVersion}) → สถานะตรวจ=${mutation.newVerificationStatus}, สถานะอนุมัติ=${mutation.newApproval.approval_status}, ตรวจซ้ำพบ=${reVerified.failed_rules.join(', ')}`,
        rationale: gt.rationale,
      });
      continue;
    }

    const [actual] = runRuleEngine({
      invoices: dataset.invoices,
      pos: dataset.pos,
      grs: dataset.grs,
      history: dataset.history,
      policy: DEFAULT_POLICY,
      dataVersion: 1,
      verifiedAt: executedAt,
    });

    const statusMatch = actual.status === gt.expected_status;
    const rulesMatch = sameRules(actual.failed_rules, gt.expected_failed_rules);
    const passed = statusMatch && rulesMatch;

    const isCoreNormal = dataset.category === 'NORMAL';
    const isAnomaly = dataset.category === 'ANOMALY';
    const false_positive = isCoreNormal && actual.status === 'NEEDS_REVIEW';
    const missed_anomaly = isAnomaly && actual.status !== 'NEEDS_REVIEW';

    rows.push({
      case_id: dataset.case_id,
      title: dataset.title,
      category: dataset.category,
      expected_status: gt.expected_status,
      actual_status: actual.status,
      expected_failed_rules: gt.expected_failed_rules,
      actual_failed_rules: actual.failed_rules,
      passed,
      false_positive,
      missed_anomaly,
      detail:
        actual.findings.length > 0
          ? actual.findings.map((f) => `[${f.rule_code}] คาดหวัง: ${f.expected} | พบจริง: ${f.actual} | ต่าง: ${f.difference}`).join(' ; ')
          : 'ผ่านครบทั้ง R01–R08 ไม่พบข้อผิดพลาด',
      rationale: gt.rationale,
    });
  }

  const coreIds = new Set(['CASE-01', 'CASE-02', 'CASE-03', 'CASE-04', 'CASE-05', 'CASE-06', 'CASE-07', 'CASE-08', 'CASE-09', 'CASE-10']);
  const coreRows = rows.filter((r) => coreIds.has(r.case_id));
  const coreAnomalyIds = new Set(['CASE-05', 'CASE-06', 'CASE-07', 'CASE-08', 'CASE-09', 'CASE-10']);
  const coreAnomalies = coreRows.filter((r) => coreAnomalyIds.has(r.case_id));
  const coreNormals = coreRows.filter((r) => r.category === 'NORMAL');
  const extraRows = rows.filter((r) => !coreIds.has(r.case_id));

  const anomaliesCaught = coreAnomalies.filter((r) => r.actual_status === 'NEEDS_REVIEW' && r.passed).length;
  const falsePositives = coreNormals.filter((r) => r.false_positive).length;

  return {
    executedAt,
    rows,
    coreTotal: coreRows.length,
    corePassed: coreRows.filter((r) => r.passed).length,
    anomaliesTotal: coreAnomalies.length,
    anomaliesCaught,
    normalsTotal: coreNormals.length,
    falsePositives,
    extraTestsTotal: extraRows.length,
    extraTestsPassed: extraRows.filter((r) => r.passed).length,
    meetsTargetCriteria: anomaliesCaught === 6 && falsePositives <= 1,
  };
}
