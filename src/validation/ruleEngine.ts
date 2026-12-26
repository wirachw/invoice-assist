import { DEFAULT_POLICY, getVendorName } from '../data/mockData';
import {
  GoodsReceiptLine,
  GrAllocationRecord,
  HistoryLine,
  InvoiceLine,
  InvoiceVerificationResult,
  LineComparison,
  PolicyConfig,
  PurchaseOrderLine,
  RuleCode,
  RuleFinding,
} from '../types/invoice';
import {
  absDec,
  addDec,
  formatDecimal,
  formatQty,
  minDec,
  mulDec,
  parseDecimal,
  roundHalfUp,
  subDec,
  tryParseDecimal,
  ZERO_DEC,
} from './decimal';

export const RULE_META: Record<RuleCode, { title: string; description: string }> = {
  R01: { title: 'เอกสารครบและเชื่อมโยงได้', description: 'มี PO ฉบับมีผลและมีใบรับสินค้า (GR) เชื่อมโยงครบทุกรายการ' },
  R02: { title: 'ผู้ขายตรงกัน', description: 'รหัสผู้ขาย (vendor_id) ในใบแจ้งหนี้ต้องตรงกับ PO' },
  R03: { title: 'สินค้า หน่วย และบรรทัดตรง', description: 'po_line_no, item_code และ unit ตรงกับ PO' },
  R04: { title: 'ราคาตรง PO ฉบับมีผล', description: 'ราคาต่อหน่วย (unit_price) ตรงกับ PO revision ที่มีผลบังคับใช้' },
  R05: { title: 'จำนวนไม่เกินยอดรับและยอดสั่งคงเหลือ', description: 'จัดสรรยอดรับแบบ FIFO รวมทั้งชุดปัจจุบันและประวัติที่มีผล' },
  R06: { title: 'ยอดบรรทัด ส่วนลด ภาษี และยอดรวมถูกต้อง', description: 'คำนวณแบบทศนิยมคงที่ HALF_UP ตามอัตรา VAT ที่กำหนด' },
  R07: { title: 'ไม่ซ้ำ vendor_id + invoice_no', description: 'ตรวจสอบซ้ำกับประวัติที่มีผลและรายการซ้ำภายในชุด' },
  R08: { title: 'ข้อมูลสำคัญครบ ไม่กำกวม', description: 'ฟิลด์บังคับครบ รูปแบบตัวเลขถูกต้อง และไม่มีข้อมูลอ้างอิงขัดแย้ง' },
};

const ALL_RULES: RuleCode[] = ['R01', 'R02', 'R03', 'R04', 'R05', 'R06', 'R07', 'R08'];

export function makeInvoiceKey(vendorId: string, invoiceNo: string): string {
  return `${vendorId.trim()}::${invoiceNo.trim()}`;
}

function signedDiff(actual: bigint, expected: bigint, isMoney = true): string {
  const diff = subDec(actual, expected);
  const formatted = isMoney ? formatDecimal(diff, 2) : formatQty(diff);
  return diff > ZERO_DEC ? `+${formatted}` : formatted;
}

interface EffectivePoResolution {
  line: PurchaseOrderLine | null;
  ambiguous: boolean;
  reason?: string;
}

function resolveEffectivePoLine(
  pos: PurchaseOrderLine[],
  poNo: string,
  poLineNo: number,
  policy: PolicyConfig
): EffectivePoResolution {
  const candidates = pos.filter((p) => p.po_no === poNo && p.po_line_no === poLineNo);
  if (candidates.length === 0) return { line: null, ambiguous: false };

  let effectivePool = candidates;
  if (policy.effectivePoRule === 'ACTIVE_MAX_REVISION') {
    const active = candidates.filter((c) => c.status !== 'SUPERSEDED');
    if (active.length > 0) {
      const maxRev = Math.max(...active.map((c) => c.revision));
      const highestActive = active.filter((c) => c.revision === maxRev);
      if (highestActive.length > 1) {
        return {
          line: null,
          ambiguous: true,
          reason: `พบ PO ${poNo} บรรทัด ${poLineNo} revision ${maxRev} สถานะ ACTIVE ซ้ำกัน ${highestActive.length} รายการ`,
        };
      }
      return { line: highestActive[0], ambiguous: false };
    }
    effectivePool = candidates;
  }

  const maxRev = Math.max(...effectivePool.map((c) => c.revision));
  const top = effectivePool.filter((c) => c.revision === maxRev);
  if (top.length > 1) {
    return {
      line: null,
      ambiguous: true,
      reason: `พบ PO ${poNo} บรรทัด ${poLineNo} revision ${maxRev} ซ้ำกัน ${top.length} รายการ`,
    };
  }
  return { line: top[0], ambiguous: false };
}

/**
 * Deterministic 3-Way Match Rule Engine (R01-R08).
 * Evaluates ALL rules without AI and without short-circuiting so every failure is surfaced.
 */
export function runRuleEngine(params: {
  invoices: InvoiceLine[];
  pos: PurchaseOrderLine[];
  grs: GoodsReceiptLine[];
  history: HistoryLine[];
  policy?: PolicyConfig;
  dataVersion?: number;
  verifiedAt?: string;
}): InvoiceVerificationResult[] {
  const {
    invoices,
    pos,
    grs,
    history,
    policy = DEFAULT_POLICY,
    dataVersion = 1,
    verifiedAt = new Date().toISOString(),
  } = params;

  const vatRateDec = parseDecimal(policy.vatRate);
  const toleranceDec = parseDecimal(policy.amountTolerance);
  const countedStatuses = new Set(policy.countedHistoryStatuses);

  // Detect duplicate GR keys (gr_no + gr_line_no)
  const grKeyCounts = new Map<string, number>();
  for (const g of grs) {
    const k = `${g.gr_no}::${g.gr_line_no}`;
    grKeyCounts.set(k, (grKeyCounts.get(k) ?? 0) + 1);
  }

  // Track effective history billed qty per (gr_no::gr_line_no)
  const historyBilledByGrKey = new Map<string, bigint>();
  const effectiveHistoryInvoiceKeys = new Set<string>();
  const effectiveHistoryDetails = new Map<string, HistoryLine[]>();

  for (const h of history) {
    if (!countedStatuses.has(h.status)) continue;
    const invKey = makeInvoiceKey(h.vendor_id, h.invoice_no);
    effectiveHistoryInvoiceKeys.add(invKey);
    const list = effectiveHistoryDetails.get(invKey) ?? [];
    list.push(h);
    effectiveHistoryDetails.set(invKey, list);

    const qty = tryParseDecimal(h.billed_qty) ?? ZERO_DEC;
    const grKey = `${h.gr_no}::${h.gr_line_no}`;
    historyBilledByGrKey.set(grKey, addDec(historyBilledByGrKey.get(grKey) ?? ZERO_DEC, qty));
  }

  // Initialize deterministic GR remaining capacity map (sorted FIFO by gr_no, gr_line_no)
  const sortedGrs = [...grs].sort((a, b) => {
    const cmp = a.gr_no.localeCompare(b.gr_no);
    if (cmp !== 0) return cmp;
    return a.gr_line_no - b.gr_line_no;
  });

  const grRemainingMap = new Map<string, bigint>();
  for (const g of sortedGrs) {
    const grKey = `${g.gr_no}::${g.gr_line_no}`;
    const rec = tryParseDecimal(g.received_qty) ?? ZERO_DEC;
    const prior = historyBilledByGrKey.get(grKey) ?? ZERO_DEC;
    const rem = subDec(rec, prior);
    grRemainingMap.set(grKey, rem > ZERO_DEC ? rem : ZERO_DEC);
  }

  // Track cumulative PO line usage across effective history + current batch
  const poBilledByHistory = new Map<string, bigint>();
  for (const g of sortedGrs) {
    const grKey = `${g.gr_no}::${g.gr_line_no}`;
    const poKey = `${g.po_no}::${g.po_line_no}`;
    const prior = historyBilledByGrKey.get(grKey) ?? ZERO_DEC;
    poBilledByHistory.set(poKey, addDec(poBilledByHistory.get(poKey) ?? ZERO_DEC, prior));
  }
  const poBatchAllocated = new Map<string, bigint>();

  // Group invoice lines by (vendor_id::invoice_no) in deterministic order
  const groups = new Map<string, InvoiceLine[]>();
  const sortedInvoices = [...invoices].sort((a, b) => {
    const kA = makeInvoiceKey(a.vendor_id, a.invoice_no);
    const kB = makeInvoiceKey(b.vendor_id, b.invoice_no);
    const cmp = kA.localeCompare(kB);
    if (cmp !== 0) return cmp;
    return a.id.localeCompare(b.id);
  });

  for (const line of sortedInvoices) {
    const key = makeInvoiceKey(line.vendor_id, line.invoice_no);
    const arr = groups.get(key) ?? [];
    arr.push(line);
    groups.set(key, arr);
  }

  const results: InvoiceVerificationResult[] = [];

  for (const [invoiceKey, lines] of groups.entries()) {
    const first = lines[0];
    const findings: RuleFinding[] = [];
    const lineComparisons: LineComparison[] = [];
    const poNoSet = new Set<string>();
    let docTotalDec = ZERO_DEC;
    let docTotalValid = true;

    const addFinding = (
      rule_code: RuleCode,
      line_ref: string,
      expected: string,
      actual: string,
      difference: string,
      evidence: string
    ) => {
      findings.push({
        rule_code,
        rule_name: RULE_META[rule_code].title,
        severity: 'FAIL',
        line_ref,
        expected,
        actual,
        difference,
        evidence,
      });
    };

    // R07: Check duplicate vendor_id + invoice_no against effective History
    if (effectiveHistoryInvoiceKeys.has(invoiceKey)) {
      const matched = effectiveHistoryDetails.get(invoiceKey) ?? [];
      const summary = matched
        .map((m) => `${m.gr_no}#${m.gr_line_no} (${m.billed_qty}, ${m.status})`)
        .join(', ');
      addFinding(
        'R07',
        'หัวเอกสาร',
        'ไม่พบ vendor_id + invoice_no ซ้ำในประวัติที่มีผล',
        `ซ้ำกับประวัติ: ${first.vendor_id} + ${first.invoice_no}`,
        `พบ ${matched.length} รายการ`,
        `พบรายการในประวัติที่มีผลบังคับใช้ (${policy.countedHistoryStatuses.join('/')}): ${summary}`
      );
    }

    // Intra-invoice duplicate (po_no, po_line_no, item_code) check for R07
    const seenLineKeys = new Set<string>();
    for (const line of lines) {
      const lk = `${line.po_no}::${line.po_line_no}::${line.item_code}`;
      if (seenLineKeys.has(lk)) {
        addFinding(
          'R07',
          `บรรทัด ${line.id}`,
          'ไม่มีรายการ PO บรรทัดเดียวกันซ้ำในใบแจ้งหนี้เดียว',
          `ซ้ำ ${line.po_no} บรรทัด ${line.po_line_no} (${line.item_code})`,
          'ซ้ำในชุด',
          `ตรวจพบบรรทัดใบแจ้งหนี้ซ้ำซ้อนภายใต้ ${first.vendor_id} + ${first.invoice_no}`
        );
      }
      seenLineKeys.add(lk);
    }

    for (const line of lines) {
      const lineRef = `${line.po_no} #${line.po_line_no} (${line.item_code || 'ไม่ระบุรหัส'})`;
      const lineFailed = new Set<RuleCode>();
      const pushLineFail = (
        rule: RuleCode,
        expected: string,
        actual: string,
        difference: string,
        evidence: string
      ) => {
        lineFailed.add(rule);
        addFinding(rule, lineRef, expected, actual, difference, evidence);
      };

      if (line.po_no) poNoSet.add(line.po_no);

      // R08: Completeness & numeric validity
      const missingFields: string[] = [];
      if (!line.vendor_id?.trim()) missingFields.push('vendor_id');
      if (!line.invoice_no?.trim()) missingFields.push('invoice_no');
      if (!line.po_no?.trim()) missingFields.push('po_no');
      if (line.po_line_no === '' || line.po_line_no === null || line.po_line_no === undefined) missingFields.push('po_line_no');
      if (!line.item_code?.trim()) missingFields.push('item_code');
      if (!line.unit?.trim()) missingFields.push('unit');
      if (!line.qty?.trim()) missingFields.push('qty');
      if (!line.unit_price?.trim()) missingFields.push('unit_price');
      if (line.discount === undefined || line.discount === '') missingFields.push('discount');
      if (line.tax === undefined || line.tax === '') missingFields.push('tax');
      if (line.total === undefined || line.total === '') missingFields.push('total');

      if (missingFields.length > 0) {
        pushLineFail(
          'R08',
          'ฟิลด์จำเป็นครบทั้งหมด',
          `ขาด: ${missingFields.join(', ')}`,
          `ขาด ${missingFields.length} ฟิลด์`,
          'ไม่สามารถเดาค่าที่ขาดได้ กรุณาตรวจสอบและเติมข้อมูลต้นทาง'
        );
      }

      const poLineNoInt = /^\d+$/.test(String(line.po_line_no).trim()) ? Number(line.po_line_no) : NaN;
      if (Number.isNaN(poLineNoInt) || poLineNoInt <= 0) {
        pushLineFail(
          'R08',
          'จำนวนเต็มบวก',
          String(line.po_line_no),
          'รูปแบบไม่ถูกต้อง',
          'เลขที่บรรทัด PO (po_line_no) ไม่เป็นจำนวนเต็มบวก'
        );
      }

      const qtyDec = tryParseDecimal(line.qty);
      const priceDec = tryParseDecimal(line.unit_price);
      const discDec = tryParseDecimal(line.discount);
      const taxDec = tryParseDecimal(line.tax);
      const totalDec = tryParseDecimal(line.total);

      if (qtyDec === null || qtyDec <= ZERO_DEC) {
        pushLineFail('R08', 'qty > 0', line.qty || '(ว่าง)', 'ไม่ถูกต้อง', 'จำนวนสินค้าต้องเป็นตัวเลขมากกว่า 0');
      }
      if (priceDec === null || priceDec <= ZERO_DEC) {
        pushLineFail('R08', 'unit_price > 0', line.unit_price || '(ว่าง)', 'ไม่ถูกต้อง', 'ราคาต่อหน่วยต้องเป็นตัวเลขมากกว่า 0');
      }
      if (discDec === null || discDec < ZERO_DEC) {
        pushLineFail('R08', 'discount >= 0', line.discount || '(ว่าง)', 'ไม่ถูกต้อง', 'ส่วนลดต้องเป็นตัวเลขไม่ติดลบ');
      }
      if (taxDec === null || taxDec < ZERO_DEC) {
        pushLineFail('R08', 'tax >= 0', line.tax || '(ว่าง)', 'ไม่ถูกต้อง', 'ภาษีต้องเป็นตัวเลขไม่ติดลบ');
      }
      if (totalDec === null || totalDec < ZERO_DEC) {
        pushLineFail('R08', 'total >= 0', line.total || '(ว่าง)', 'ไม่ถูกต้อง', 'ยอดรวมต้องเป็นตัวเลขไม่ติดลบ');
        docTotalValid = false;
      } else {
        docTotalDec = addDec(docTotalDec, totalDec);
      }

      // Resolve effective PO revision
      let effectivePo: PurchaseOrderLine | null = null;
      if (line.po_no?.trim() && !Number.isNaN(poLineNoInt)) {
        const res = resolveEffectivePoLine(pos, line.po_no.trim(), poLineNoInt, policy);
        if (res.ambiguous) {
          pushLineFail(
            'R08',
            'PO revision ที่มีผลเพียง 1 รายการ',
            'พบหลายรายการซ้ำกัน',
            'กำกวม',
            res.reason ?? 'พบข้อมูล PO ขัดแย้งกัน'
          );
          pushLineFail(
            'R01',
            `PO ${line.po_no} #${poLineNoInt} ชัดเจน`,
            'กำกวม',
            'ไม่สามารถผูกเอกสารได้',
            res.reason ?? 'ต้องแก้ความกำกวมของ PO ก่อนตรวจจับคู่'
          );
        } else {
          effectivePo = res.line;
          if (!effectivePo) {
            pushLineFail(
              'R01',
              `พบ PO ${line.po_no} บรรทัด ${poLineNoInt}`,
              'ไม่พบในระบบ PO',
              'ขาดเอกสาร PO',
              `ไม่พบใบสั่งซื้อ ${line.po_no} บรรทัดที่ ${poLineNoInt} ในฐานข้อมูลอ้างอิง`
            );
          }
        }
      }

      // Find matching GR lines
      const matchingGrs =
        line.po_no?.trim() && !Number.isNaN(poLineNoInt)
          ? sortedGrs.filter((g) => g.po_no === line.po_no.trim() && g.po_line_no === poLineNoInt)
          : [];

      // Check duplicate GR master keys (ambiguity -> R08)
      for (const g of matchingGrs) {
        const gk = `${g.gr_no}::${g.gr_line_no}`;
        if ((grKeyCounts.get(gk) ?? 0) > 1) {
          pushLineFail(
            'R08',
            `GR ${g.gr_no}#${g.gr_line_no} ไม่ซ้ำ`,
            `พบ ${grKeyCounts.get(gk)} รายการ`,
            'กำกวม',
            `พบคีย์ใบรับสินค้าซ้ำซ้อน (${gk}) ทำให้จัดสรรยอดรับไม่ได้อย่างแน่ชัด`
          );
        }
      }

      if (matchingGrs.length === 0) {
        pushLineFail(
          'R01',
          `มีใบรับสินค้า (GR) สำหรับ ${line.po_no} #${line.po_line_no}`,
          'ไม่พบเอกสาร GR',
          'ขาดเอกสาร GR',
          `ยังไม่มีการบันทึกรับสินค้า (GR) ที่เชื่อมโยงกับ ${line.po_no} บรรทัด ${line.po_line_no}`
        );
      }

      // R02: Vendor match
      if (effectivePo && line.vendor_id?.trim() !== effectivePo.vendor_id) {
        pushLineFail(
          'R02',
          `${effectivePo.vendor_id} (${getVendorName(effectivePo.vendor_id)})`,
          `${line.vendor_id} (${getVendorName(line.vendor_id)})`,
          'ผู้ขายไม่ตรงกัน',
          `ใบแจ้งหนี้ออกโดยผู้ขาย ${line.vendor_id} แต่ ${effectivePo.po_no} ออกให้ผู้ขาย ${effectivePo.vendor_id}`
        );
      }

      // R03: Item, unit, and line match
      if (effectivePo) {
        if (line.item_code?.trim() !== effectivePo.item_code) {
          pushLineFail(
            'R03',
            effectivePo.item_code,
            line.item_code || '(ว่าง)',
            'รหัสสินค้าไม่ตรง',
            `รหัสสินค้าบนใบแจ้งหนี้ (${line.item_code}) ไม่ตรงกับ PO Rev ${effectivePo.revision} (${effectivePo.item_code})`
          );
        }
        if (line.unit?.trim() !== effectivePo.unit) {
          pushLineFail(
            'R03',
            effectivePo.unit,
            line.unit || '(ว่าง)',
            'หน่วยนับไม่ตรง',
            `หน่วยนับบนใบแจ้งหนี้ (${line.unit}) ไม่ตรงกับ PO Rev ${effectivePo.revision} (${effectivePo.unit})`
          );
        }
      }

      // R04: Unit price match against effective PO revision
      if (effectivePo && priceDec !== null) {
        const poPriceDec = tryParseDecimal(effectivePo.unit_price);
        if (poPriceDec !== null && absDec(subDec(priceDec, poPriceDec)) > ZERO_DEC) {
          pushLineFail(
            'R04',
            `${formatDecimal(poPriceDec, 2)} บาท (PO Rev ${effectivePo.revision})`,
            `${formatDecimal(priceDec, 2)} บาท`,
            `${signedDiff(priceDec, poPriceDec, true)} บาท/หน่วย`,
            `ราคาต่อหน่วยไม่ตรงกับ PO ${effectivePo.po_no} ฉบับมีผล (Rev ${effectivePo.revision})`
          );
        }
      }

      // R05: Quantity <= available GR (FIFO) AND <= available PO remaining (incl. batch & effective history)
      let grReceivedTotal = ZERO_DEC;
      let priorBilledForPoLine = ZERO_DEC;
      let grAvailableBefore = ZERO_DEC;
      const allocatedGrs: GrAllocationRecord[] = [];

      for (const g of matchingGrs) {
        const gk = `${g.gr_no}::${g.gr_line_no}`;
        const rec = tryParseDecimal(g.received_qty) ?? ZERO_DEC;
        const prior = historyBilledByGrKey.get(gk) ?? ZERO_DEC;
        const avail = grRemainingMap.get(gk) ?? ZERO_DEC;
        grReceivedTotal = addDec(grReceivedTotal, rec);
        priorBilledForPoLine = addDec(priorBilledForPoLine, prior);
        grAvailableBefore = addDec(grAvailableBefore, avail);
      }

      const poOrderedDec = effectivePo ? tryParseDecimal(effectivePo.ordered_qty) : null;
      const poKey = `${line.po_no.trim()}::${poLineNoInt}`;
      const priorPoBilled = poBilledByHistory.get(poKey) ?? ZERO_DEC;
      const batchPoAlready = poBatchAllocated.get(poKey) ?? ZERO_DEC;
      const poAvailableBefore =
        poOrderedDec !== null ? subDec(subDec(poOrderedDec, priorPoBilled), batchPoAlready) : null;

      if (qtyDec !== null && qtyDec > ZERO_DEC) {
        // Perform deterministic FIFO allocation across GR lines
        let needToAllocate = qtyDec;
        for (const g of matchingGrs) {
          const gk = `${g.gr_no}::${g.gr_line_no}`;
          const rec = tryParseDecimal(g.received_qty) ?? ZERO_DEC;
          const prior = historyBilledByGrKey.get(gk) ?? ZERO_DEC;
          const avail = grRemainingMap.get(gk) ?? ZERO_DEC;
          const take = needToAllocate > ZERO_DEC && avail > ZERO_DEC ? minDec(needToAllocate, avail) : ZERO_DEC;
          const remAfter = subDec(avail, take);
          grRemainingMap.set(gk, remAfter);
          needToAllocate = subDec(needToAllocate, take);

          allocatedGrs.push({
            gr_no: g.gr_no,
            gr_line_no: g.gr_line_no,
            po_no: g.po_no,
            po_line_no: g.po_line_no,
            received_qty: formatQty(rec),
            prior_billed_qty: formatQty(prior),
            batch_allocated_qty: formatQty(take),
            remaining_qty: formatQty(remAfter),
          });
        }

        // Track batch PO allocation
        poBatchAllocated.set(poKey, addDec(batchPoAlready, qtyDec));

        if (matchingGrs.length === 0) {
          pushLineFail(
            'R05',
            'ยอดรับคงเหลือ > 0 (ต้องมี GR)',
            `ขอวางบิล ${formatQty(qtyDec)} ${line.unit}`,
            `+${formatQty(qtyDec)} (ไม่มี GR)`,
            `ไม่พบยอดรับสินค้าสำหรับ ${line.po_no} บรรทัด ${line.po_line_no} จึงไม่สามารถตัดยอด GR ได้`
          );
        } else if (qtyDec > grAvailableBefore) {
          pushLineFail(
            'R05',
            `ยอดรับคงเหลือ ≤ ${formatQty(grAvailableBefore)} ${line.unit} (รับรวม ${formatQty(grReceivedTotal)} − ประวัติที่มีผล ${formatQty(priorBilledForPoLine)})`,
            `ขอวางบิล ${formatQty(qtyDec)} ${line.unit}`,
            `${signedDiff(qtyDec, grAvailableBefore, false)} ${line.unit}`,
            `จำนวนวางบิลเกินยอดรับสินค้า (GR) คงเหลือหลังหักประวัติ (${policy.countedHistoryStatuses.join('/')}) และจัดสรรในชุดนี้แบบ FIFO`
          );
        }

        if (poAvailableBefore !== null && qtyDec > poAvailableBefore) {
          pushLineFail(
            'R05',
            `ยอดสั่ง PO คงเหลือ ≤ ${formatQty(poAvailableBefore)} ${line.unit} (สั่ง ${formatQty(poOrderedDec!)} − ประวัติ ${formatQty(priorPoBilled)} − ชุดนี้ ${formatQty(batchPoAlready)})`,
            `ขอวางบิล ${formatQty(qtyDec)} ${line.unit}`,
            `${signedDiff(qtyDec, poAvailableBefore, false)} ${line.unit}`,
            `จำนวนวางบิลเกินยอดสั่งซื้อ (PO) คงเหลือ`
          );
        }
      }

      // R06: Line arithmetic, discount, VAT 7% HALF_UP, total
      let calcTaxDec: bigint | null = null;
      let calcTotalDec: bigint | null = null;

      if (qtyDec !== null && priceDec !== null && discDec !== null && qtyDec > ZERO_DEC && priceDec > ZERO_DEC && discDec >= ZERO_DEC) {
        const gross = mulDec(qtyDec, priceDec);
        if (discDec > gross) {
          pushLineFail(
            'R08',
            `ส่วนลด ≤ ${formatDecimal(gross, 2)}`,
            formatDecimal(discDec, 2),
            `+${formatDecimal(subDec(discDec, gross), 2)}`,
            'ส่วนลดมากกว่ายอดก่อนหักส่วนลด'
          );
        }
        const net = subDec(gross, discDec);
        const roundedNet = roundHalfUp(net, policy.moneyScale);
        calcTaxDec = roundHalfUp(mulDec(roundedNet, vatRateDec), policy.moneyScale);
        calcTotalDec = roundHalfUp(addDec(roundedNet, calcTaxDec), policy.moneyScale);

        if (taxDec !== null && absDec(subDec(taxDec, calcTaxDec)) > toleranceDec) {
          pushLineFail(
            'R06',
            `VAT ${formatDecimal(mulDec(vatRateDec, parseDecimal('100')), 0)}% = ${formatDecimal(calcTaxDec, 2)} บาท (ฐานสุทธิ ${formatDecimal(roundedNet, 2)})`,
            `${formatDecimal(taxDec, 2)} บาท`,
            `${signedDiff(taxDec, calcTaxDec, true)} บาท`,
            `คำนวณภาษีไม่ตรงกติกา: roundHalfUp((${formatQty(qtyDec)} × ${formatDecimal(priceDec, 2)} − ${formatDecimal(discDec, 2)}) × ${policy.vatRate})`
          );
        }

        if (totalDec !== null && absDec(subDec(totalDec, calcTotalDec)) > toleranceDec) {
          pushLineFail(
            'R06',
            `${formatDecimal(calcTotalDec, 2)} บาท`,
            `${formatDecimal(totalDec, 2)} บาท`,
            `${signedDiff(totalDec, calcTotalDec, true)} บาท`,
            `ยอดรวมบรรทัดไม่ตรงสูตร: ฐานสุทธิ (${formatDecimal(roundedNet, 2)}) + VAT (${formatDecimal(calcTaxDec, 2)}) = ${formatDecimal(calcTotalDec, 2)}`
          );
        }
      }

      lineComparisons.push({
        invoice_line_id: line.id,
        po_line_no: String(line.po_line_no),
        item_code: line.item_code,
        unit: line.unit,
        inv_qty: line.qty,
        po_ordered_qty: effectivePo ? effectivePo.ordered_qty : null,
        gr_received_total: matchingGrs.length > 0 ? formatQty(grReceivedTotal) : null,
        prior_billed_qty: formatQty(priorBilledForPoLine),
        gr_available_qty: matchingGrs.length > 0 ? formatQty(grAvailableBefore) : null,
        po_available_qty: poAvailableBefore !== null ? formatQty(poAvailableBefore) : null,
        inv_unit_price: line.unit_price,
        po_unit_price: effectivePo ? effectivePo.unit_price : null,
        inv_discount: line.discount,
        inv_tax: line.tax,
        calc_tax: calcTaxDec !== null ? formatDecimal(calcTaxDec, 2) : null,
        inv_total: line.total,
        calc_total: calcTotalDec !== null ? formatDecimal(calcTotalDec, 2) : null,
        po_revision_used: effectivePo ? effectivePo.revision : null,
        allocated_grs: allocatedGrs,
        line_passed: lineFailed.size === 0,
        failed_rules: Array.from(lineFailed).sort(),
      });
    }

    const failedRuleSet = new Set<RuleCode>(findings.map((f) => f.rule_code));
    const failed_rules = ALL_RULES.filter((r) => failedRuleSet.has(r));
    const passed_rules = ALL_RULES.filter((r) => !failedRuleSet.has(r));
    const status = failed_rules.length === 0 ? 'READY_FOR_APPROVAL' : 'NEEDS_REVIEW';

    results.push({
      invoice_key: invoiceKey,
      vendor_id: first.vendor_id,
      vendor_name: getVendorName(first.vendor_id),
      invoice_no: first.invoice_no,
      po_nos: Array.from(poNoSet),
      line_count: lines.length,
      total_amount: docTotalValid ? formatDecimal(docTotalDec, 2) : 'ข้อมูลไม่ครบ',
      status,
      failed_rules,
      passed_rules,
      findings,
      line_comparisons: lineComparisons,
      data_version: dataVersion,
      verified_at: verifiedAt,
      policy_snapshot: policy,
    });
  }

  return results;
}
