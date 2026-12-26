import {
  GoodsReceiptLine,
  HistoryLine,
  InvoiceLine,
  PolicyConfig,
  PurchaseOrderLine,
  VendorInfo,
} from '../types/invoice';

export const DEFAULT_POLICY: PolicyConfig = {
  vatRate: '0.07',
  roundingMode: 'HALF_UP',
  moneyScale: 2,
  amountTolerance: '0.00',
  countedHistoryStatuses: ['POSTED', 'APPROVED', 'PAID'],
  grAllocationMethod: 'FIFO_BY_GR_NO_LINE',
  effectivePoRule: 'ACTIVE_MAX_REVISION',
};

export const MOCK_VENDORS: VendorInfo[] = [
  { vendor_id: 'V001', vendor_name: 'บจก. ไทยเปเปอร์ ซัพพลาย (จำลอง)', tax_id: '0105500000001' },
  { vendor_id: 'V002', vendor_name: 'บจก. สยามออฟฟิศเทค (จำลอง)', tax_id: '0105500000002' },
  { vendor_id: 'V003', vendor_name: 'บจก. นอร์ทเทิร์น อิเล็กทริก (จำลอง)', tax_id: '0105500000003' },
  { vendor_id: 'V004', vendor_name: 'บจก. แม่โขง โลจิสติกส์ (จำลอง)', tax_id: '0105500000004' },
  { vendor_id: 'V005', vendor_name: 'บจก. อีสเทิร์น พริ้นติ้ง (จำลอง)', tax_id: '0105500000005' },
];

export function getVendorName(vendorId: string): string {
  return MOCK_VENDORS.find((v) => v.vendor_id === vendorId)?.vendor_name ?? `ไม่พบชื่อผู้ขาย (${vendorId})`;
}

export const MOCK_POS: PurchaseOrderLine[] = [
  // CASE-01
  { po_no: 'PO-2026-101', revision: 1, status: 'ACTIVE', vendor_id: 'V001', po_line_no: 1, item_code: 'ITEM-A4', item_name: 'กระดาษถ่ายเอกสาร A4 80 แกรม', unit: 'กล่อง', ordered_qty: '10', unit_price: '550.00' },

  // CASE-02 (Partial receipt & partial billing)
  { po_no: 'PO-2026-102', revision: 1, status: 'ACTIVE', vendor_id: 'V002', po_line_no: 1, item_code: 'ITEM-PRN', item_name: 'เครื่องพิมพ์เลเซอร์สำนักงาน', unit: 'เครื่อง', ordered_qty: '20', unit_price: '4200.00' },

  // CASE-03 (Multi-line + PO revision 2 active)
  { po_no: 'PO-2026-103', revision: 1, status: 'SUPERSEDED', vendor_id: 'V003', po_line_no: 1, item_code: 'ITEM-LED', item_name: 'หลอดไฟ LED 18W', unit: 'หลอด', ordered_qty: '50', unit_price: '300.00' },
  { po_no: 'PO-2026-103', revision: 1, status: 'SUPERSEDED', vendor_id: 'V003', po_line_no: 2, item_code: 'ITEM-SW', item_name: 'สวิตช์เครือข่าย 8 พอร์ต', unit: 'ชิ้น', ordered_qty: '30', unit_price: '150.00' },
  { po_no: 'PO-2026-103', revision: 2, status: 'ACTIVE', vendor_id: 'V003', po_line_no: 1, item_code: 'ITEM-LED', item_name: 'หลอดไฟ LED 18W', unit: 'หลอด', ordered_qty: '50', unit_price: '280.00' },
  { po_no: 'PO-2026-103', revision: 2, status: 'ACTIVE', vendor_id: 'V003', po_line_no: 2, item_code: 'ITEM-SW', item_name: 'สวิตช์เครือข่าย 8 พอร์ต', unit: 'ชิ้น', ordered_qty: '30', unit_price: '145.50' },

  // CASE-04 (Same invoice_no INV-9001 exists under V001, NOT V004)
  { po_no: 'PO-2026-104', revision: 1, status: 'ACTIVE', vendor_id: 'V004', po_line_no: 1, item_code: 'ITEM-PAL', item_name: 'พาเลทพลาสติกมาตรฐาน', unit: 'แผ่น', ordered_qty: '40', unit_price: '325.75' },

  // CASE-05 (Price mismatch vs active rev 2)
  { po_no: 'PO-2026-105', revision: 1, status: 'SUPERSEDED', vendor_id: 'V001', po_line_no: 1, item_code: 'ITEM-BOX', item_name: 'กล่องลูกฟูกขนาด L', unit: 'แพ็ก', ordered_qty: '10', unit_price: '900.00' },
  { po_no: 'PO-2026-105', revision: 2, status: 'ACTIVE', vendor_id: 'V001', po_line_no: 1, item_code: 'ITEM-BOX', item_name: 'กล่องลูกฟูกขนาด L', unit: 'แพ็ก', ordered_qty: '10', unit_price: '850.00' },

  // CASE-06 (Over-billed qty vs remaining GR)
  { po_no: 'PO-2026-106', revision: 1, status: 'ACTIVE', vendor_id: 'V002', po_line_no: 1, item_code: 'ITEM-TON', item_name: 'ตลับหมึกแท้สีดำ', unit: 'ตลับ', ordered_qty: '15', unit_price: '1200.00' },

  // CASE-07 (Missing GR)
  { po_no: 'PO-2026-107', revision: 1, status: 'ACTIVE', vendor_id: 'V003', po_line_no: 1, item_code: 'ITEM-CAB', item_name: 'สาย LAN Cat6 305m', unit: 'ม้วน', ordered_qty: '10', unit_price: '750.00' },

  // CASE-08 (Duplicate vendor_id + invoice_no in History)
  { po_no: 'PO-2026-108', revision: 1, status: 'ACTIVE', vendor_id: 'V004', po_line_no: 1, item_code: 'ITEM-STR', item_name: 'ฟิล์มยืดพันพาเลท', unit: 'ม้วน', ordered_qty: '20', unit_price: '500.00' },

  // CASE-09 (Vendor mismatch: PO belongs to V002, Invoice claims V005)
  { po_no: 'PO-2026-109', revision: 1, status: 'ACTIVE', vendor_id: 'V002', po_line_no: 1, item_code: 'ITEM-SCR', item_name: 'จอมอนิเตอร์ 24 นิ้ว', unit: 'จอ', ordered_qty: '10', unit_price: '1500.00' },

  // CASE-10 (Arithmetic / VAT calculation mismatch)
  { po_no: 'PO-2026-110', revision: 1, status: 'ACTIVE', vendor_id: 'V001', po_line_no: 1, item_code: 'ITEM-INK', item_name: 'ชุดหมึกเติมเครื่องถ่ายเอกสาร', unit: 'ชุด', ordered_qty: '10', unit_price: '1000.00' },
];

export const MOCK_GRS: GoodsReceiptLine[] = [
  // CASE-01
  { gr_no: 'GR-2026-101', gr_line_no: 1, po_no: 'PO-2026-101', po_line_no: 1, received_qty: '10', received_date: '2026-11-18' },

  // CASE-02 (Split GR lines)
  { gr_no: 'GR-2026-102', gr_line_no: 1, po_no: 'PO-2026-102', po_line_no: 1, received_qty: '10', received_date: '2026-11-10' },
  { gr_no: 'GR-2026-102', gr_line_no: 2, po_no: 'PO-2026-102', po_line_no: 1, received_qty: '5', received_date: '2026-11-20' },

  // CASE-03 (Multi-line)
  { gr_no: 'GR-2026-103', gr_line_no: 1, po_no: 'PO-2026-103', po_line_no: 1, received_qty: '50', received_date: '2026-11-19' },
  { gr_no: 'GR-2026-103', gr_line_no: 2, po_no: 'PO-2026-103', po_line_no: 2, received_qty: '30', received_date: '2026-11-19' },

  // CASE-04
  { gr_no: 'GR-2026-104', gr_line_no: 1, po_no: 'PO-2026-104', po_line_no: 1, received_qty: '40', received_date: '2026-11-21' },

  // CASE-05
  { gr_no: 'GR-2026-105', gr_line_no: 1, po_no: 'PO-2026-105', po_line_no: 1, received_qty: '4', received_date: '2026-11-22' },

  // CASE-06 (Received 10, history billed 4 => available 6)
  { gr_no: 'GR-2026-106', gr_line_no: 1, po_no: 'PO-2026-106', po_line_no: 1, received_qty: '10', received_date: '2026-11-15' },

  // CASE-07 deliberately has NO GR!

  // CASE-08
  { gr_no: 'GR-2026-108', gr_line_no: 1, po_no: 'PO-2026-108', po_line_no: 1, received_qty: '20', received_date: '2026-11-16' },

  // CASE-09
  { gr_no: 'GR-2026-109', gr_line_no: 1, po_no: 'PO-2026-109', po_line_no: 1, received_qty: '10', received_date: '2026-11-23' },

  // CASE-10
  { gr_no: 'GR-2026-110', gr_line_no: 1, po_no: 'PO-2026-110', po_line_no: 1, received_qty: '10', received_date: '2026-11-24' },
];

export const MOCK_HISTORY: HistoryLine[] = [
  // CASE-02 prior valid billing (POSTED => counted) & REJECTED (NOT counted)
  { vendor_id: 'V002', invoice_no: 'INV-2026-0002A', gr_no: 'GR-2026-102', gr_line_no: 1, billed_qty: '10', status: 'POSTED', posted_date: '2026-11-12' },
  { vendor_id: 'V002', invoice_no: 'INV-2026-0002X', gr_no: 'GR-2026-102', gr_line_no: 2, billed_qty: '5', status: 'REJECTED', posted_date: '2026-11-21' },

  // CASE-04 existing INV-9001 belongs to V001 (different vendor!)
  { vendor_id: 'V001', invoice_no: 'INV-9001', gr_no: 'GR-2026-001H', gr_line_no: 1, billed_qty: '10', status: 'PAID', posted_date: '2026-10-05' },

  // CASE-06 prior valid billing (APPROVED => counted) leaving only 6 available on GR-2026-106
  { vendor_id: 'V002', invoice_no: 'INV-2026-0006P', gr_no: 'GR-2026-106', gr_line_no: 1, billed_qty: '4', status: 'APPROVED', posted_date: '2026-11-17' },

  // CASE-08 exact duplicate vendor_id + invoice_no (PAID)
  { vendor_id: 'V004', invoice_no: 'INV-2026-0008', gr_no: 'GR-2026-108', gr_line_no: 1, billed_qty: '5', status: 'PAID', posted_date: '2026-11-18' },
];

export const MOCK_INVOICES: InvoiceLine[] = [
  // 01: Match all
  {
    id: 'LN-01-1',
    case_id: 'CASE-01',
    vendor_id: 'V001',
    invoice_no: 'INV-2026-0001',
    po_no: 'PO-2026-101',
    po_line_no: 1,
    item_code: 'ITEM-A4',
    unit: 'กล่อง',
    qty: '10',
    unit_price: '550.00',
    discount: '0.00',
    tax: '385.00',
    total: '5885.00',
    invoice_date: '2026-11-25',
    due_date: '2026-12-25',
    notes: 'ตรงตาม PO และ GR ทุกเงื่อนไข',
  },
  // 02: Partial billing (valid)
  {
    id: 'LN-02-1',
    case_id: 'CASE-02',
    vendor_id: 'V002',
    invoice_no: 'INV-2026-0002',
    po_no: 'PO-2026-102',
    po_line_no: 1,
    item_code: 'ITEM-PRN',
    unit: 'เครื่อง',
    qty: '5',
    unit_price: '4200.00',
    discount: '1000.00',
    tax: '1400.00',
    total: '21400.00',
    invoice_date: '2026-11-26',
    due_date: '2026-12-26',
    notes: 'วางบิลบางส่วนงวดที่ 2 (GR-2026-102 บรรทัด 2)',
  },
  // 03: Multi-line (valid, PO rev 2)
  {
    id: 'LN-03-1',
    case_id: 'CASE-03',
    vendor_id: 'V003',
    invoice_no: 'INV-2026-0003',
    po_no: 'PO-2026-103',
    po_line_no: 1,
    item_code: 'ITEM-LED',
    unit: 'หลอด',
    qty: '25',
    unit_price: '280.00',
    discount: '0.00',
    tax: '490.00',
    total: '7490.00',
    invoice_date: '2026-11-26',
    due_date: '2026-12-26',
    notes: 'ใบแจ้งหนี้หลายรายการ (อ้าง PO ฉบับแก้ไขที่ 2)',
  },
  {
    id: 'LN-03-2',
    case_id: 'CASE-03',
    vendor_id: 'V003',
    invoice_no: 'INV-2026-0003',
    po_no: 'PO-2026-103',
    po_line_no: 2,
    item_code: 'ITEM-SW',
    unit: 'ชิ้น',
    qty: '10',
    unit_price: '145.50',
    discount: '55.00',
    tax: '98.00',
    total: '1498.00',
    invoice_date: '2026-11-26',
    due_date: '2026-12-26',
    notes: 'ใบแจ้งหนี้หลายรายการ (อ้าง PO ฉบับแก้ไขที่ 2)',
  },
  // 04: Non-duplicate (same invoice no under different vendor)
  {
    id: 'LN-04-1',
    case_id: 'CASE-04',
    vendor_id: 'V004',
    invoice_no: 'INV-9001',
    po_no: 'PO-2026-104',
    po_line_no: 1,
    item_code: 'ITEM-PAL',
    unit: 'แผ่น',
    qty: '12',
    unit_price: '325.75',
    discount: '0.00',
    tax: '273.63',
    total: '4182.63',
    invoice_date: '2026-11-27',
    due_date: '2026-12-27',
    notes: 'เลขที่คล้ายประวัติแต่คนละผู้ขาย (V004 ≠ V001)',
  },
  // 05: Price mismatch (R04)
  {
    id: 'LN-05-1',
    case_id: 'CASE-05',
    vendor_id: 'V001',
    invoice_no: 'INV-2026-0005',
    po_no: 'PO-2026-105',
    po_line_no: 1,
    item_code: 'ITEM-BOX',
    unit: 'แพ็ก',
    qty: '4',
    unit_price: '900.00',
    discount: '0.00',
    tax: '252.00',
    total: '3852.00',
    invoice_date: '2026-11-27',
    due_date: '2026-12-27',
    notes: 'ผู้ขายใช้ราคาเดิมก่อนปรับใน PO Rev 2',
  },
  // 06: Qty exceeds remaining GR (R05)
  {
    id: 'LN-06-1',
    case_id: 'CASE-06',
    vendor_id: 'V002',
    invoice_no: 'INV-2026-0006',
    po_no: 'PO-2026-106',
    po_line_no: 1,
    item_code: 'ITEM-TON',
    unit: 'ตลับ',
    qty: '8',
    unit_price: '1200.00',
    discount: '0.00',
    tax: '672.00',
    total: '10272.00',
    invoice_date: '2026-11-28',
    due_date: '2026-12-28',
    notes: 'หักประวัติวางบิลแล้ว 4 ตลับ เหลือสิทธิ์วางบิล 6 ตลับ',
  },
  // 07: Missing GR (R01, R05)
  {
    id: 'LN-07-1',
    case_id: 'CASE-07',
    vendor_id: 'V003',
    invoice_no: 'INV-2026-0007',
    po_no: 'PO-2026-107',
    po_line_no: 1,
    item_code: 'ITEM-CAB',
    unit: 'ม้วน',
    qty: '5',
    unit_price: '750.00',
    discount: '0.00',
    tax: '262.50',
    total: '4012.50',
    invoice_date: '2026-11-28',
    due_date: '2026-12-28',
    notes: 'ยังไม่มีใบรับสินค้า (GR) ในระบบ',
  },
  // 08: Duplicate vendor_id + invoice_no (R07)
  {
    id: 'LN-08-1',
    case_id: 'CASE-08',
    vendor_id: 'V004',
    invoice_no: 'INV-2026-0008',
    po_no: 'PO-2026-108',
    po_line_no: 1,
    item_code: 'ITEM-STR',
    unit: 'ม้วน',
    qty: '5',
    unit_price: '500.00',
    discount: '0.00',
    tax: '175.00',
    total: '2675.00',
    invoice_date: '2026-11-29',
    due_date: '2026-12-29',
    notes: 'ซ้ำกับประวัติที่จ่ายเงินไปแล้ว (PAID)',
  },
  // 09: Vendor mismatch (R02)
  {
    id: 'LN-09-1',
    case_id: 'CASE-09',
    vendor_id: 'V005',
    invoice_no: 'INV-2026-0009',
    po_no: 'PO-2026-109',
    po_line_no: 1,
    item_code: 'ITEM-SCR',
    unit: 'จอ',
    qty: '2',
    unit_price: '1500.00',
    discount: '0.00',
    tax: '210.00',
    total: '3210.00',
    invoice_date: '2026-11-29',
    due_date: '2026-12-29',
    notes: 'รหัสผู้ขายในใบแจ้งหนี้ไม่ตรงกับ PO',
  },
  // 10: Wrong arithmetic / tax (R06)
  {
    id: 'LN-10-1',
    case_id: 'CASE-10',
    vendor_id: 'V001',
    invoice_no: 'INV-2026-0010',
    po_no: 'PO-2026-110',
    po_line_no: 1,
    item_code: 'ITEM-INK',
    unit: 'ชุด',
    qty: '3',
    unit_price: '1000.00',
    discount: '100.00',
    tax: '210.00',
    total: '3110.00',
    invoice_date: '2026-11-30',
    due_date: '2026-12-30',
    notes: 'คำนวณ VAT โดยไม่ได้หักส่วนลดก่อน',
  },
];

export const SAMPLE_SIMULATED_INVOICE_TEXT = `ใบกำกับภาษี / ใบแจ้งหนี้ (เอกสารจำลองเพื่อทดสอบการสกัดข้อมูล)
หน้าที่ 1 / 1
ผู้ขาย: บจก. ไทยเปเปอร์ ซัพพลาย (รหัส V001)
เลขที่ใบแจ้งหนี้: INV-2026-0999
วันที่ออกเอกสาร: 2026-12-01
อ้างอิงใบสั่งซื้อ: PO-2026-101

รายการสินค้า:
1. PO Line 1 | รหัส ITEM-A4 | หน่วย: กล่อง | จำนวน: 2 | ราคาต่อหน่วย: 550.00 | ส่วนลด: 0.00 | VAT 7%: 77.00 | รวมสุทธิ: 1,177.00
2. PO Line 2 | รหัส ITEM-PEN | หน่วย: (ไม่ชัดเจน-หมึกเลือน) | จำนวน: 5 | ราคาต่อหน่วย: (อ่านไม่ได้) | ส่วนลด: 0.00 | VAT: null | รวม: null`;
