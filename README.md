# AI Invoice Verification Assistant (ระบบตรวจสอบใบแจ้งหนี้ต้นแบบ)

> [!NOTE]
> **ต้นแบบใช้ข้อมูลจำลองเท่านั้น (Prototype with Mock Data Only):** แอปนี้เป็นต้นแบบสำหรับสาธิตแนวคิด ใช้ข้อมูลจำลองทั้งหมด **ไม่ได้เชื่อมต่อระบบ ERP จริง ไม่มีการโอนเงินหรือจ่ายเงินจริง** ไม่ส่งอีเมล และไม่ลงบัญชีจริง

## สรุปย่อ (ภาษาไทย)

- **ปัญหาที่แก้:** ช่วยลดความผิดพลาดและความล่าช้าในการตรวจสอบใบแจ้งหนี้ฝั่งบัญชีจ่าย (3-Way Match: Invoice / PO / GR) เช่น ราคาไม่ตรง PO ฉบับมีผล วางบิลเกินยอดรับสินค้า/ยอดสั่งคงเหลือ ใบแจ้งหนี้ซ้ำ ผู้ขายหรือรายการสินค้าไม่ตรง และคำนวณส่วนลด/VAT/ยอดรวมผิด พร้อมเก็บประวัติการตรวจสอบย้อนหลังได้
- **วิธีตรวจด้วยกฎ R01–R08:** ใช้ Deterministic Rule Engine (ไม่ใช้ AI ในการตัดสิน) คำนวณทศนิยมคงที่ด้วย `BigInt` (ปัดเศษ `HALF_UP` 2 ตำแหน่ง, VAT 7%, จัดสรรยอด GR แบบ FIFO, เลือก PO `ACTIVE` revision ล่าสุด) ตรวจครบทุกกฎตั้งแต่ **R01–R08** โดยไม่หยุดเมื่อพบข้อผิดแรก (ความครบถ้วนของเอกสาร/PO/GR, ผู้ขาย, รายการ/หน่วย, ราคา, จำนวนคงเหลือ, ยอดเงิน/VAT, ใบซ้ำ `vendor_id + invoice_no`, และความไม่กำกวมของข้อมูล)
- **บทบาทของคนและ AI:**
  - **AI (Gemini ฝั่งเซิร์ฟเวอร์):** ทำหน้าที่สกัดข้อความ/ไฟล์เอกสารจำลองเป็น JSON (ระบุ `null` เมื่อไม่ชัดเจน ไม่เดาค่า) และช่วยอธิบายผลตรวจจาก Rule Engine เท่านั้น **ไม่มีสิทธิ์อนุมัติหรือสั่งจ่ายเงิน**
  - **คน (เจ้าหน้าที่/ผู้จัดการ/ผู้ตรวจสอบ):** ตรวจสอบและแก้ไขข้อมูลที่นำเข้า ยืนยันผลการตรวจ ระบุเหตุผล และอนุมัติหรือปฏิเสธใบแจ้งหนี้ พร้อมบันทึก Audit Log (หากมีการแก้ไขเอกสารหลังอนุมัติ สถานะตรวจจะเปลี่ยนเป็น `STALE` และยกเลิกการอนุมัติเป็น `INVALIDATED` อัตโนมัติ)
- **ผลทดสอบที่รันจริง (บนชุดข้อมูลจำลองของโปรเจกต์):**
  - ตรวจสอบ TypeScript (`npx tsc --noEmit`) ผ่าน
  - รันชุดทดสอบ `executeGroundTruthTestSuite()` (12 กรณีจำลอง): ชุดหลักผ่าน **10/10** (`CASE-01`–`CASE-10`), ตรวจพบกรณีผิดปกติ **6/6** (`CASE-05`–`CASE-10`), แจ้งเตือนผิดในกรณีปกติ **0/4** (`CASE-01`–`CASE-04`), และชุดทดสอบพิเศษผ่าน **2/2** (`CASE-11` ใช้ GR ซ้ำ, `CASE-12` แก้เอกสารหลังอนุมัติ)
- **ข้อจำกัด:** ใช้ข้อมูลจำลองในหน่วยความจำเบราว์เซอร์เท่านั้น ไม่มีระบบยืนยันตัวตนจริง (บทบาทผู้ใช้เป็นการจำลอง) ไม่เชื่อม ERP หรือระบบการเงินจริง ผลทดสอบวัดจากกรณีจำลอง 12 ชุด ไม่ใช่ข้อมูลผลิตจริง และส่วนสกัด/อธิบายด้วย Gemini ต้องตั้งค่า `GEMINI_API_KEY` ฝั่งเซิร์ฟเวอร์

## Executive Summary (English)

- **Problem Solved:** Helps reduce manual errors and missed discrepancies in Accounts Payable 3-Way Match (Invoice / PO / GR)—such as mismatched PO prices, over-billing beyond remaining GR/PO quantities, duplicate invoices, vendor or line-item mismatches, and discount/VAT/total calculation errors—while preserving auditability.
- **Verification via Rules R01–R08:** Uses a deterministic Rule Engine (no AI in decision logic) with `BigInt` fixed-point decimal math (`HALF_UP` to 2 decimals, 7% VAT, FIFO GR allocation, highest `ACTIVE` PO revision). It evaluates all rules **R01–R08** without stopping on the first failure (document/PO/GR linkage, vendor match, item/unit/line match, unit price, remaining GR/PO quantity, line/VAT/total math, duplicate `vendor_id + invoice_no`, and required/unambiguous fields).
- **Human & AI Roles:**
  - **AI (Server-side Gemini):** Only extracts simulated document text/files into JSON (using `null` for unclear fields without guessing) and explains Rule Engine outputs. **AI has no authority to approve or trigger payments.**
  - **Human:** Reviews imported/extracted data, confirms checks, provides reasons, and approves or rejects invoices with an Audit Log (editing an invoice after approval automatically marks validation `STALE` and `INVALIDATED`s the approval).
- **Observed Test Results (on the project's simulated dataset):**
  - TypeScript check (`npx tsc --noEmit`) passed.
  - `executeGroundTruthTestSuite()` (12 simulated cases): **10/10** core cases passed (`CASE-01`–`CASE-10`), **6/6** anomalies caught (`CASE-05`–`CASE-10`), **0/4** false positives on normal cases (`CASE-01`–`CASE-04`), and **2/2** extra cases passed (`CASE-11` reused GR, `CASE-12` post-approval edit invalidation).
- **Limitations:** Prototype using mock data in browser memory only; not connected to any real ERP, payment, email, or accounting system. User roles are simulated (no real auth). Test metrics reflect the 12 simulated cases rather than live production data, and Gemini features require a server-side `GEMINI_API_KEY`.

---

เว็บแอปพลิเคชันภาษาไทยสำหรับเจ้าหน้าที่บัญชีจ่าย (Accounts Payable) เพื่อสาธิตแนวทางการตรวจสอบใบแจ้งหนี้แบบ 3-Way Match (Invoice / PO / GR) โดยแยกชั้น **UI**, **ข้อมูลจำลอง**, **Rule Engine กำหนดแน่นอน**, **การอนุมัติโดยคน + Audit Log**, และ **ผู้ช่วย Gemini ฝั่งเซิร์ฟเวอร์** ออกจากกันอย่างชัดเจน

## 1. ขอบเขตและข้อจำกัด (Scope & Limitations)

- **ใช้ข้อมูลจำลองเท่านั้น**: ไม่เชื่อมต่อระบบ ERP ไม่โอนเงิน ไม่ส่งอีเมล และไม่ลงบัญชีจริง
- **ระบบสิทธิ์เป็นแบบจำลอง**: บทบาทในหน้า “ตรวจสอบโดยคน” (`เจ้าหน้าที่บัญชีจ่าย`, `ผู้จัดการบัญชีจ่าย`, `ผู้ตรวจสอบภายใน`) เป็นเพียงการจำลองเพื่อสาธิตหลักการแบ่งแยกหน้าที่ ไม่ใช่ระบบ Authentication/Authorization สำหรับใช้งานจริง
- **AI ไม่มีสิทธิ์ตัดสินใจหรือจ่ายเงิน**: Gemini ทำหน้าที่เฉพาะอ่านเอกสารจำลองเป็น JSON (พร้อมระบุ `null` หากไม่ชัดเจน) และอธิบายผลตรวจจาก Rule Engine เท่านั้น
- **การเก็บข้อมูล**: ข้อมูลทำงานเก็บอยู่ในหน่วยความจำของเบราว์เซอร์ (สามารถรีเซ็ตกลับเป็นชุดจำลองเริ่มต้นได้ที่หน้า **ทดสอบ**)

## 2. โครงสร้างสถาปัตยกรรม

- `src/types/invoice.ts` — โครงสร้างข้อมูลกลางสำหรับ Invoice, PO, GR, History, Validation, Approval และ Audit Log
- `src/data/mockData.ts` — ข้อมูลจำลอง 10 ชุด (รองรับหลายบรรทัด รับของบางส่วน PO Revision และประวัติการเรียกเก็บ) พร้อม `DEFAULT_POLICY`
- `src/data/csvUtils.ts` — ตัวอ่าน/ตรวจสอบ CSV แบบเข้มงวด แสดงแถวและฟิลด์ที่ผิดโดยไม่เดาค่าที่ขาด และส่งออก CSV แบบ UTF-8 BOM พร้อมป้องกัน Formula Injection
- `src/validation/decimal.ts` — โมดูลคำนวณเลขทศนิยมคงที่ด้วย `BigInt` (scale 6, ปัดเศษ `HALF_UP`)
- `src/validation/ruleEngine.ts` — Deterministic Rule Engine (R01–R08) ไม่ใช้ AI และไม่หยุดตรวจเมื่อเจอข้อผิดแรก
- `src/approval/approvalService.ts` — แยกสถานะผลตรวจออกจากสถานะการอนุมัติ บังคับยืนยันโดยคน ระบุเหตุผล และยกเลิกการอนุมัติอัตโนมัติเมื่อเอกสารเปลี่ยน
- `src/data/groundTruthTests.ts` & `src/validation/testRunner.ts` — ชุดทดสอบ 10 ชุดหลัก + 2 ชุดพิเศษ (ใช้ GR ซ้ำ และแก้เอกสารหลังตรวจ) แยกเฉลยออกจาก engine
- `server.ts` — Express server พร้อม Vite middleware และ API routes ฝั่งเซิร์ฟเวอร์ (`/api/gemini/extract`, `/api/gemini/explain`) โดยเก็บ `GEMINI_API_KEY` ฝั่ง server เท่านั้น
- `src/components/` — หน้าจอภาษาไทยครบทั้ง 6 หน้า (ภาพรวม, ข้อมูลนำเข้า, ผลตรวจ, ตรวจสอบโดยคน, ประวัติ, ทดสอบ)

## 3. กติกาการคำนวณและตรวจสอบ (R01–R08)

กำหนดก่อนการทดสอบใน `DEFAULT_POLICY`:

- **VAT**: `7%` (`0.07`)
- **การปัดเศษ**: `HALF_UP` ที่ `2` ตำแหน่งทศนิยม (ระดับบรรทัด)
  - `net = round2(qty × unit_price − discount)`
  - `tax = round2(net × 0.07)`
  - `total = round2(net + tax)`
- **PO ฉบับมีผล**: เลือก `revision` สูงสุดที่มีสถานะ `ACTIVE` (หากพบซ้ำกันใน revision เดียวกันจะแจ้งกำกวม `R08`/`R01`)
- **การจัดสรรยอดรับสินค้า (GR)**: จัดสรรแบบ **FIFO** เรียงตาม `(gr_no, gr_line_no)` โดยหักยอดประวัติที่มีผลแล้วก่อนตัดยอดในชุดปัจจุบัน
- **สถานะประวัติที่นับรวมเป็นยอดวางบิลแล้ว**: `POSTED`, `APPROVED`, `PAID` (ไม่นับ `DRAFT`, `PENDING`, `REJECTED`, `CANCELLED`)

กฎทั้งหมด:
- **R01**: เอกสารครบและเชื่อมโยงได้ (PO และ GR)
- **R02**: ผู้ขายตรง (`vendor_id` ใน Invoice ตรงกับ PO)
- **R03**: สินค้า หน่วย และบรรทัดตรง (`po_line_no`, `item_code`, `unit`)
- **R04**: ราคาตรง PO ฉบับมีผล
- **R05**: จำนวนไม่เกินยอดรับ (GR) และยอดสั่ง (PO) คงเหลือ รวมรายการในชุดเดียวกันและประวัติที่มีผล
- **R06**: ยอดบรรทัด ส่วนลด ภาษี และยอดรวมถูกต้องตามกติกา
- **R07**: ไม่ซ้ำ `vendor_id + invoice_no` ในชุดและประวัติที่มีผล
- **R08**: ข้อมูลสำคัญครบ ไม่กำกวม

## 4. วิธีใช้งานและขั้นตอนสาธิต (Demo Steps)

1. **ภาพรวม (Dashboard)**: ดูยอดสรุปจากข้อมูลจริง ตาราง Invoice 10 ชุด และคลิกแถวเพื่อดูแผงรายละเอียดด้านขวา (รองรับแก้ไขตัวเลขเพื่อทดสอบการตรวจซ้ำ)
2. **ข้อมูลนำเข้า**:
   - แท็บ **นำเข้า CSV**: โหลดตัวอย่าง CSV สำหรับ Invoice/PO/GR/History กดตรวจสอบ เพื่อดูแถวที่ขาดฟิลด์หรือรูปแบบผิด (ระบบไม่เดาค่าที่ขาด)
   - แท็บ **อ่าน PDF/ภาพด้วย Gemini**: แนบไฟล์หรือใช้ข้อความจำลองเพื่อสกัดเป็น JSON พร้อมอ้างอิงหน้าเอกสาร ฟิลด์ที่ไม่ชัดเจนจะเป็น `null` เพื่อให้คนตรวจแก้ก่อนส่งเข้า Rule Engine เดิม
3. **ผลตรวจ**: กรองตามสถานะหรือรหัสกฎ เปรียบเทียบ Invoice/PO/GR/คำนวณ ระดับบรรทัด และส่งออก CSV ได้
4. **ตรวจสอบโดยคน**: สลับบทบาทจำลอง ยืนยันช่องเช็กบ็อกซ์ และใส่เหตุผลก่อนบันทึกอนุมัติ/ปฏิเสธ ระบบจะไม่อนุญาตให้อนุมัติใบที่ไม่ผ่านกฎหรือข้อมูลเปลี่ยนหลังตรวจ (`STALE`)
5. **ประวัติ (Audit Log)**: ตรวจสอบเวลา ผู้ดำเนินการ บทบาท รุ่นข้อมูล เหตุผล และสถานะก่อน–หลัง พร้อมส่งออก CSV
6. **ทดสอบ**: กด **รันชุดทดสอบทั้งหมด (01–12)** เพื่อดูผล expected/actual และ pass/fail จากการรันจริง (ไม่แสดงตัวเลขความแม่นยำก่อนทดสอบ)

## 5. ผลทดสอบจริง (วัดจาก Rule Engine เทียบเฉลยแยก)

ผลการรัน `executeGroundTruthTestSuite()` จริงกับชุดข้อมูลเฉลยแยกใน `src/data/groundTruthTests.ts`:

- **ชุดหลัก (01–10)**: ผ่านตรงเฉลยทั้งสถานะและรหัสกฎ **10/10**
- **ตรวจพบปัญหา (05–10)**: **6/6** (เกณฑ์ 6/6)
- **แจ้งเตือนผิด (01–04)**: **0/4** (เกณฑ์ไม่เกิน 1/4)
- **ทดสอบพิเศษ (11–12)**: **2/2**
  - `CASE-11` (ใช้ GR ซ้ำเต็มจำนวน): `NEEDS_REVIEW` (`R05`)
  - `CASE-12` (แก้เอกสารหลังตรวจและอนุมัติ): รุ่นข้อมูลเพิ่ม สถานะตรวจเปลี่ยนเป็น `STALE` การอนุมัติถูกยกเลิกเป็น `INVALIDATED` และตรวจซ้ำพบรหัส `R04`

ผู้ใช้สามารถกดรันซ้ำแบบสดได้ที่หน้า **ทดสอบ** ในแอปได้ทุกเวลา

## 6. วิธีติดตั้งและรันในเครื่อง (Local Setup)

ใช้ Node.js และ `npm` (lockfile มาตรฐานคือ `package-lock.json`):

```bash
# 1. ติดตั้ง dependencies จาก lockfile
npm ci

# 2. (ตัวเลือก) ตั้งค่า GEMINI_API_KEY ฝั่งเซิร์ฟเวอร์หากต้องการทดสอบแท็บ Gemini
cp .env.example .env

# 3. ตรวจสอบ TypeScript และ build
npx tsc --noEmit
npm run build

# 4. รันแอปในเครื่อง (ค่าเริ่มต้นพอร์ต 3000 หรือกำหนด PORT=3001)
npm run dev
# หรือรันเวอร์ชัน production หลัง build:
npm run start
```
