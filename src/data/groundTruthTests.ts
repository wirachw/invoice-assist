import { GroundTruthExpectation, TestCaseDataset } from '../types/invoice';
import { MOCK_GRS, MOCK_HISTORY, MOCK_INVOICES, MOCK_POS } from './mockData';

/**
 * Ground Truth Test Expectations — kept strictly SEPARATE from the Rule Engine
 * and from any adjustment logic. Never modify ground truth just to make tests pass.
 */
export const GROUND_TRUTH_EXPECTATIONS: GroundTruthExpectation[] = [
  {
    case_id: 'CASE-01',
    expected_status: 'READY_FOR_APPROVAL',
    expected_failed_rules: [],
    rationale: 'ตรงทั้งหมด: PO, GR, ราคา, จำนวน, ภาษี และยอดรวมตรงตามเงื่อนไข',
  },
  {
    case_id: 'CASE-02',
    expected_status: 'READY_FOR_APPROVAL',
    expected_failed_rules: [],
    rationale: 'วางบิลบางส่วนถูกต้อง: หักประวัติ POSTED 10 เหลือรับจริงใน GR-2026-102#2 อีก 5 (ไม่นับ REJECTED)',
  },
  {
    case_id: 'CASE-03',
    expected_status: 'READY_FOR_APPROVAL',
    expected_failed_rules: [],
    rationale: 'หลายรายการถูกต้อง: อ้างอิง PO Revision 2 (ACTIVE) ทั้ง 2 บรรทัด คำนวณ VAT HALF_UP ถูกต้อง',
  },
  {
    case_id: 'CASE-04',
    expected_status: 'READY_FOR_APPROVAL',
    expected_failed_rules: [],
    rationale: 'ไม่ซ้ำ: เลขที่ INV-9001 ซ้ำในประวัติเฉพาะผู้ขาย V001 แต่ใบนี้เป็นของ V004',
  },
  {
    case_id: 'CASE-05',
    expected_status: 'NEEDS_REVIEW',
    expected_failed_rules: ['R04'],
    rationale: 'ราคาผิด: เสนอราคาเก่า 900.00 บาท แต่ PO ฉบับมีผล (Rev 2) กำหนด 850.00 บาท',
  },
  {
    case_id: 'CASE-06',
    expected_status: 'NEEDS_REVIEW',
    expected_failed_rules: ['R05'],
    rationale: 'จำนวนเกิน: GR รับรวม 10 หักประวัติ APPROVED 4 เหลือ 6 แต่ขอวางบิล 8',
  },
  {
    case_id: 'CASE-07',
    expected_status: 'NEEDS_REVIEW',
    expected_failed_rules: ['R01', 'R05'],
    rationale: 'ไม่มี GR: ยังไม่พบใบรับสินค้าในระบบ จึงเชื่อมโยงและตัดยอดรับไม่ได้',
  },
  {
    case_id: 'CASE-08',
    expected_status: 'NEEDS_REVIEW',
    expected_failed_rules: ['R07'],
    rationale: 'ซ้ำ: พบ vendor_id V004 + invoice_no INV-2026-0008 ในประวัติสถานะ PAID แล้ว',
  },
  {
    case_id: 'CASE-09',
    expected_status: 'NEEDS_REVIEW',
    expected_failed_rules: ['R02'],
    rationale: 'ผู้ขายผิด: ใบแจ้งหนี้ระบุ V005 แต่ PO-2026-109 ออกให้ V002',
  },
  {
    case_id: 'CASE-10',
    expected_status: 'NEEDS_REVIEW',
    expected_failed_rules: ['R06'],
    rationale: 'ยอดผิด: ไม่ได้หักส่วนลด 100.00 ก่อนคำนวณ VAT 7% (ควรได้ VAT 203.00 รวม 3,103.00)',
  },
  {
    case_id: 'CASE-11',
    expected_status: 'NEEDS_REVIEW',
    expected_failed_rules: ['R05'],
    rationale: 'ใช้ GR ซ้ำ: GR-2026-111#1 รับ 10 ชิ้น และถูกวางบิลเต็มจำนวนแล้วในประวัติ (PAID 10)',
  },
  {
    case_id: 'CASE-12',
    expected_status: 'INVALIDATED_AND_STALE',
    expected_failed_rules: ['R04'],
    expected_approval_status: 'INVALIDATED',
    rationale: 'แก้เอกสารหลังตรวจ: หลังคนอนุมัติแล้วมีการแก้ราคาในเอกสาร รุ่นข้อมูลเพิ่ม สถานะตรวจต้องเป็น STALE และการอนุมัติต้องถูกยกเลิก (INVALIDATED)',
  },
];

function buildCaseDataset(
  caseId: string,
  title: string,
  description: string,
  category: 'NORMAL' | 'ANOMALY' | 'WORKFLOW',
  poNoList: string[],
  extraHistoryKeys?: string[]
): TestCaseDataset {
  const invoices = MOCK_INVOICES.filter((i) => i.case_id === caseId);
  const pos = MOCK_POS.filter((p) => poNoList.includes(p.po_no));
  const grs = MOCK_GRS.filter((g) => poNoList.includes(g.po_no));
  const grNos = new Set(grs.map((g) => g.gr_no));
  const history = MOCK_HISTORY.filter(
    (h) => grNos.has(h.gr_no) || (extraHistoryKeys && extraHistoryKeys.includes(`${h.vendor_id}::${h.invoice_no}`))
  );
  return { case_id: caseId, title, description, category, invoices, pos, grs, history };
}

export const TEST_CASE_DATASETS: TestCaseDataset[] = [
  buildCaseDataset('CASE-01', '01 ตรงทั้งหมด', 'Invoice/PO/GR ครบตรงทุกรายการ', 'NORMAL', ['PO-2026-101']),
  buildCaseDataset('CASE-02', '02 วางบิลบางส่วนถูกต้อง', 'หักประวัติ POSTED ไม่นับ REJECTED', 'NORMAL', ['PO-2026-102']),
  buildCaseDataset('CASE-03', '03 หลายรายการถูกต้อง', '2 บรรทัด อ้าง PO Revision 2 (ACTIVE)', 'NORMAL', ['PO-2026-103']),
  buildCaseDataset('CASE-04', '04 ไม่ซ้ำ (คนละผู้ขาย)', 'เลข INV-9001 ชนประวัติของ V001 แต่ใบนี้เป็น V004', 'NORMAL', ['PO-2026-104'], ['V001::INV-9001']),
  buildCaseDataset('CASE-05', '05 ราคาผิด', 'วางบิลราคา Rev 1 แทน Rev 2 ที่มีผล', 'ANOMALY', ['PO-2026-105']),
  buildCaseDataset('CASE-06', '06 จำนวนเกิน', 'ขอวางบิล 8 แต่ GR คงเหลือหลังหักประวัติคือ 6', 'ANOMALY', ['PO-2026-106']),
  buildCaseDataset('CASE-07', '07 ไม่มี GR', 'PO มีแต่ยังไม่มีใบรับสินค้า', 'ANOMALY', ['PO-2026-107']),
  buildCaseDataset('CASE-08', '08 ซ้ำ (ผู้ขาย + เลขที่)', 'ซ้ำกับประวัติที่จ่ายเงินไปแล้ว (PAID)', 'ANOMALY', ['PO-2026-108']),
  buildCaseDataset('CASE-09', '09 ผู้ขายผิด', 'Invoice V005 แต่ PO ของ V002', 'ANOMALY', ['PO-2026-109']),
  buildCaseDataset('CASE-10', '10 ยอดผิด', 'คำนวณ VAT โดยไม่หักส่วนลดก่อน', 'ANOMALY', ['PO-2026-110']),
  {
    case_id: 'CASE-11',
    title: '11 ทดสอบพิเศษ: ใช้ GR ซ้ำเต็มจำนวน',
    description: 'พยายามวางบิล GR ที่ถูกใช้งานครบ 10/10 ในประวัติแล้ว',
    category: 'ANOMALY',
    invoices: [
      {
        id: 'LN-11-1',
        case_id: 'CASE-11',
        vendor_id: 'V002',
        invoice_no: 'INV-2026-0011',
        po_no: 'PO-2026-111',
        po_line_no: 1,
        item_code: 'ITEM-CAB2',
        unit: 'เส้น',
        qty: '2',
        unit_price: '600.00',
        discount: '0.00',
        tax: '84.00',
        total: '1284.00',
      },
    ],
    pos: [
      {
        po_no: 'PO-2026-111',
        revision: 1,
        status: 'ACTIVE',
        vendor_id: 'V002',
        po_line_no: 1,
        item_code: 'ITEM-CAB2',
        unit: 'เส้น',
        ordered_qty: '20',
        unit_price: '600.00',
      },
    ],
    grs: [
      {
        gr_no: 'GR-2026-111',
        gr_line_no: 1,
        po_no: 'PO-2026-111',
        po_line_no: 1,
        received_qty: '10',
      },
    ],
    history: [
      {
        vendor_id: 'V002',
        invoice_no: 'INV-2026-0011H',
        gr_no: 'GR-2026-111',
        gr_line_no: 1,
        billed_qty: '10',
        status: 'PAID',
      },
    ],
  },
  {
    case_id: 'CASE-12',
    title: '12 ทดสอบพิเศษ: แก้เอกสารหลังตรวจและอนุมัติ',
    description: 'ตรวจผ่าน → คนอนุมัติ → แก้ราคา → ต้อง invalidated และตรวจใหม่พบ R04',
    category: 'WORKFLOW',
    invoices: MOCK_INVOICES.filter((i) => i.case_id === 'CASE-01'),
    pos: MOCK_POS.filter((p) => p.po_no === 'PO-2026-101'),
    grs: MOCK_GRS.filter((g) => g.po_no === 'PO-2026-101'),
    history: [],
  },
];
