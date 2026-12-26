import { useState } from 'react';
import { CheckCircle2, Play, XCircle, RotateCcw } from 'lucide-react';
import { DEFAULT_POLICY } from '../data/mockData';
import { executeGroundTruthTestSuite, TestSuiteSummary } from '../validation/testRunner';

interface TestsAndDocsViewProps {
  onResetMockData: () => void;
}

export function TestsAndDocsView({ onResetMockData }: TestsAndDocsViewProps) {
  const [subTab, setSubTab] = useState<'runner' | 'docs'>('runner');
  const [suite, setSuite] = useState<TestSuiteSummary | null>(null);

  const handleRunTests = () => {
    const result = executeGroundTruthTestSuite();
    setSuite(result);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">ชุดทดสอบและคู่มือโครงการ</h1>
          <p className="text-xs text-slate-600 mt-1">
            เฉลยแยกจาก Rule Engine อย่างเด็ดขาด · คำนวณตัวเลขผลลัพธ์จากการรันจริงเท่านั้น · ห้ามแก้เฉลยเพื่อให้ผ่าน
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
          <button
            onClick={() => setSubTab('runner')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              subTab === 'runner' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ทดสอบจริง (12 ชุด)
          </button>
          <button
            onClick={() => setSubTab('docs')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              subTab === 'docs' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            คู่มือและขอบเขต (README)
          </button>
        </div>
      </div>

      {subTab === 'runner' ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleRunTests}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F2342] hover:bg-[#16325c] rounded-md transition-colors whitespace-nowrap"
              >
                <Play className="w-3.5 h-3.5" />
                รันชุดทดสอบทั้งหมด (01–12)
              </button>
              <button
                onClick={onResetMockData}
                className="inline-flex items-center gap-2 px-3 py-2 text-xs text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                รีเซ็ตข้อมูลจำลองในแอป
              </button>
            </div>
            {suite && (
              <span className="text-[11px] text-slate-500 font-mono">
                รันล่าสุด: {new Date(suite.executedAt).toLocaleString('th-TH')}
              </span>
            )}
          </div>

          {!suite ? (
            <div className="bg-white border border-slate-200 rounded-lg p-10 text-center space-y-2">
              <p className="text-sm font-medium text-slate-800">ยังไม่ได้รันการทดสอบในรอบนี้</p>
              <p className="text-xs text-slate-500">
                ระบบไม่แสดงตัวเลขความแม่นยำหรืออัตราการตรวจพบที่ยังไม่ได้ทดสอบจริง กรุณากด “รันชุดทดสอบทั้งหมด (01–12)”
              </p>
            </div>
          ) : (
            <>
              {/* Real Computed Test Metrics */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-600">ชุดหลักผ่านตรงเฉลย</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
                    {suite.corePassed}/{suite.coreTotal}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">เคส 01–10 (สถานะ + รหัสกฎตรง)</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-600">ตรวจพบปัญหา (เกณฑ์ 6/6)</div>
                  <div
                    className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${
                      suite.anomaliesCaught === suite.anomaliesTotal ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {suite.anomaliesCaught}/{suite.anomaliesTotal}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">เคส 05–10 จับสาเหตุได้ถูกต้อง</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-600">แจ้งเตือนผิด (เกณฑ์ ≤ 1/4)</div>
                  <div
                    className={`text-2xl font-mono font-semibold tabular-nums mt-1 ${
                      suite.falsePositives <= 1 ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {suite.falsePositives}/{suite.normalsTotal}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">เคสปกติ 01–04 ถูกตีเป็นต้องตรวจ</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-lg p-4">
                  <div className="text-xs text-slate-600">ทดสอบพิเศษ (11–12)</div>
                  <div className="text-2xl font-mono font-semibold tabular-nums text-slate-900 mt-1">
                    {suite.extraTestsPassed}/{suite.extraTestsTotal}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">ใช้ GR ซ้ำ & แก้เอกสารหลังตรวจ</div>
                </div>
              </div>

              {/* Overall Criteria Line */}
              <div
                className={`p-3.5 rounded-lg border text-xs flex items-center gap-2 ${
                  suite.meetsTargetCriteria
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {suite.meetsTargetCriteria ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <XCircle className="w-4 h-4 shrink-0" />
                )}
                <span>
                  {suite.meetsTargetCriteria
                    ? `ผ่านเกณฑ์ทดสอบจริง: พบปัญหา ${suite.anomaliesCaught}/${suite.anomaliesTotal}, แจ้งเตือนผิด ${suite.falsePositives}/${suite.normalsTotal}`
                    : `ไม่ผ่านเกณฑ์ทดสอบ: พบปัญหา ${suite.anomaliesCaught}/${suite.anomaliesTotal}, แจ้งเตือนผิด ${suite.falsePositives}/${suite.normalsTotal}`}
                </span>
              </div>

              {/* Result Table */}
              <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-600">
                        <th className="py-2.5 px-4 whitespace-nowrap">ชุดทดสอบ</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">คาดหวัง (เฉลย)</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">ผลจริง (Engine)</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">ผลลัพธ์</th>
                        <th className="py-2.5 px-4">หลักฐาน / เหตุผล</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {suite.rows.map((r) => (
                        <tr key={r.case_id} className="align-top hover:bg-slate-50">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="font-medium text-slate-900">{r.title}</div>
                            <div className="text-[11px] text-slate-500 font-mono">{r.case_id}</div>
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                            <div className="text-slate-900">{r.expected_status}</div>
                            <div className="text-slate-500">
                              กฎ: {r.expected_failed_rules.length > 0 ? r.expected_failed_rules.join(', ') : 'ไม่มี'}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-mono text-[11px] whitespace-nowrap">
                            <div className="text-slate-900">{r.actual_status}</div>
                            <div className={r.actual_failed_rules.length > 0 ? 'text-red-700' : 'text-emerald-700'}>
                              กฎ: {r.actual_failed_rules.length > 0 ? r.actual_failed_rules.join(', ') : 'ไม่มี'}
                            </div>
                          </td>
                          <td className="py-3 px-3 whitespace-nowrap">
                            {r.passed ? (
                              <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                PASS
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                                <XCircle className="w-3.5 h-3.5" />
                                FAIL
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 text-[11px] text-slate-700 min-w-[260px]">
                            <div>{r.detail}</div>
                            <div className="text-slate-500 mt-1">{r.rationale}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-6 text-sm text-slate-800 max-w-4xl">
          <section className="space-y-2">
            <h2 className="text-base font-semibold text-slate-900">1. ภาพรวมและขอบเขตของต้นแบบ</h2>
            <p className="text-xs leading-relaxed text-slate-700">
              เว็บแอปพลิเคชันนี้เป็นต้นแบบสำหรับเจ้าหน้าที่บัญชีจ่าย (Accounts Payable) ใช้สาธิตแนวทางการตรวจสอบใบแจ้งหนี้แบบ 3-Way Match (Invoice / PO / GR) พร้อมประวัติการวางบิล โดยแยกโครงสร้างออกเป็น UI, ข้อมูล (data), กฎตรวจสอบ (validation) และกระบวนการอนุมัติ (approval) อย่างชัดเจน
            </p>
            <p className="text-xs leading-relaxed text-slate-700">
              <strong>ข้อจำกัดสำคัญ:</strong> ใช้ข้อมูลจำลองเท่านั้น ไม่เชื่อม ERP ไม่โอนเงิน ไม่ส่งอีเมล ไม่ลงบัญชีจริง ระบบสิทธิ์ในหน้า “ตรวจสอบโดยคน” เป็นบทบาทจำลองเพื่อสาธิตหลักการแบ่งแยกหน้าที่ และไม่ควรนำไปใช้เป็นระบบควบคุมสิทธิ์จริงในองค์กร
            </p>
          </section>

          <section className="space-y-2 pt-4 border-t border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">2. กติกาการคำนวณและการจัดสรรยอด (กำหนดก่อนทดสอบ)</h2>
            <ul className="text-xs leading-relaxed text-slate-700 list-disc pl-5 space-y-1">
              <li>ใช้เลขทศนิยมคงที่ด้วย BigInt (ความละเอียดภายใน 6 ตำแหน่ง) เพื่อลดความคลาดเคลื่อนของ IEEE-754 floating-point</li>
              <li>อัตราภาษีมูลค่าเพิ่ม (VAT): {Number(DEFAULT_POLICY.vatRate) * 100}% · ปัดเศษแบบ {DEFAULT_POLICY.roundingMode} ที่ 2 ตำแหน่งทศนิยม</li>
              <li>สูตรบรรทัด: <span className="font-mono">net = round2(qty * unit_price - discount)</span>, <span className="font-mono">tax = round2(net * 0.07)</span>, <span className="font-mono">total = round2(net + tax)</span></li>
              <li>PO ฉบับมีผล: เลือก revision สูงสุดที่มีสถานะ <span className="font-mono">ACTIVE</span> หากพบซ้ำกันใน revision เดียวกันจะแจ้ง R08/R01 (กำกวม)</li>
              <li>การจัดสรรยอดรับสินค้า (GR): แบบ FIFO เรียงตาม <span className="font-mono">(gr_no, gr_line_no)</span> หักยอดประวัติที่มีผลแล้วก่อนจัดสรรชุดปัจจุบัน</li>
              <li>สถานะประวัติที่นับรวมเป็นยอดวางบิลแล้ว: <span className="font-mono">{DEFAULT_POLICY.countedHistoryStatuses.join(', ')}</span> (ไม่นับ DRAFT/PENDING/REJECTED/CANCELLED)</li>
            </ul>
          </section>

          <section className="space-y-2 pt-4 border-t border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">3. บทบาทของ Gemini API (ฝั่งเซิร์ฟเวอร์เท่านั้น)</h2>
            <ul className="text-xs leading-relaxed text-slate-700 list-disc pl-5 space-y-1">
              <li>เรียกใช้ผ่าน Express API routes (<span className="font-mono">/api/gemini/extract</span> และ <span className="font-mono">/api/gemini/explain</span>) โดยเก็บ API key ฝั่งเซิร์ฟเวอร์</li>
              <li>การอ่าน PDF/ภาพ: แปลงเป็น JSON พร้อมอ้างอิงหน้าเอกสาร ฟิลด์ที่ไม่ชัดเจนต้องเป็น <span className="font-mono">null</span> และให้คนตรวจแก้ก่อนส่งเข้า Rule Engine เดิม</li>
              <li>การอธิบายผล: อธิบายจากผลลัพธ์ของ Rule Engine เท่านั้น ไม่คำนวณยอดเงินใหม่ และไม่มีสิทธิ์อนุมัติหรือสั่งจ่าย</li>
            </ul>
          </section>

          <section className="space-y-2 pt-4 border-t border-slate-100">
            <h2 className="text-base font-semibold text-slate-900">4. ขั้นตอนสาธิตแนะนำ (Demo Script)</h2>
            <ol className="text-xs leading-relaxed text-slate-700 list-decimal pl-5 space-y-1">
              <li>เปิดหน้า <strong>ภาพรวม</strong>: แสดงใบแจ้งหนี้ 10 ชุด คลิก INV-2026-0005 (ราคาผิด R04), INV-2026-0006 (จำนวนเกิน R05), INV-2026-0010 (VAT ผิด R06) เพื่อดู expected/actual/difference</li>
              <li>สาธิตการแก้เอกสารหลังอนุมัติ: ไปหน้า <strong>ตรวจสอบโดยคน</strong> เปลี่ยนบทบาทเป็น “ผู้จัดการบัญชีจ่าย” อนุมัติ INV-2026-0001 จากนั้นกลับหน้าภาพรวม กด “แก้ไขทดสอบ” ที่ราคาต่อหน่วย → สถานะตรวจจะกลายเป็นต้องตรวจใหม่ และสถานะอนุมัติถูกยกเลิกอัตโนมัติใน Audit Log</li>
              <li>ไปหน้า <strong>ข้อมูลนำเข้า</strong>: กดตรวจสอบ CSV ตัวอย่างเพื่อดูการจับฟิลด์ว่างและตัวเลขผิดโดยไม่เดาค่า หรือทดลองแท็บอ่านเอกสารด้วย Gemini</li>
              <li>ไปหน้า <strong>ผลตรวจ</strong>: กรองตามกฎ และกดส่งออกไฟล์ CSV (เปิดด้วย Excel ภาษาไทยไม่เพี้ยน)</li>
              <li>ไปหน้า <strong>ทดสอบ</strong>: กด “รันชุดทดสอบทั้งหมด (01–12)” เพื่อตรวจผลจริงเทียบเฉลยแยก</li>
            </ol>
          </section>
        </div>
      )}
    </div>
  );
}
