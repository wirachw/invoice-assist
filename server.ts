import 'dotenv/config';
import express, { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import {
  appendAuditLogs,
  getDb,
  getDbPath,
  loadWorkspaceState,
  resetWorkspaceState,
  saveWorkspaceState,
} from './server/db';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'application/pdf',
]);
const MAX_BASE64_BYTES = 10 * 1024 * 1024; // ~7.5MB binary file
const MAX_TEXT_CHARS = 30000;

const GEMINI_MODEL = 'gemini-3.5-flash-lite';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
      timeout: 30000,
    },
  });
}

function handleGeminiError(err: unknown, res: Response): void {
  const message = err instanceof Error ? err.message : String(err);
  const statusMatch = message.match(/\b(400|401|403|404|429|500|503)\b/);
  const statusCode = statusMatch ? Number(statusMatch[1]) : 500;

  if (statusCode === 403 || statusCode === 401 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(message)) {
    res.status(403).json({
      error: 'API Key ของ Gemini ไม่ถูกต้องหรือไม่มีสิทธิ์ กรุณาตรวจสอบใน Settings > Secrets ของ AI Studio',
    });
    return;
  }
  if (statusCode === 429 || /RESOURCE_EXHAUSTED/i.test(message)) {
    res.status(429).json({
      error: 'เกินโควต้าการใช้งาน Gemini API ชั่วคราว กรุณารอสักครู่หรือตรวจสอบแพ็กเกจใน Settings > Secrets',
    });
    return;
  }
  res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
    error: `เรียกใช้ Gemini API ไม่สำเร็จ: ${message}`,
  });
}

async function startServer() {
  getDb();
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // Basic health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: GEMINI_MODEL,
      db: {
        ok: true,
        engine: 'node:sqlite',
        path: getDbPath(),
      },
    });
  });

  // SQLite Workspace State Persistence APIs
  app.get('/api/state', (_req: Request, res: Response) => {
    try {
      const state = loadWorkspaceState();
      res.json(state);
    } catch (err) {
      res.status(500).json({
        error: `ไม่สามารถโหลดข้อมูลจาก SQLite ได้: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  });

  app.put('/api/state', (req: Request, res: Response) => {
    try {
      const body = req.body ?? {};
      if (!Array.isArray(body.invoices) || !Array.isArray(body.verifications)) {
        res.status(400).json({ error: 'รูปแบบข้อมูลสถานะไม่ถูกต้อง' });
        return;
      }
      saveWorkspaceState({
        invoices: body.invoices,
        pos: Array.isArray(body.pos) ? body.pos : [],
        grs: Array.isArray(body.grs) ? body.grs : [],
        history: Array.isArray(body.history) ? body.history : [],
        verifications: body.verifications,
        dataVersions: body.dataVersions ?? {},
        staleKeys: Array.isArray(body.staleKeys) ? body.staleKeys : [],
        approvals: body.approvals ?? {},
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: `ไม่สามารถบันทึกข้อมูลลง SQLite ได้: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  });

  app.post('/api/audit-logs', (req: Request, res: Response) => {
    try {
      const entries = Array.isArray(req.body?.entries) ? req.body.entries : [];
      appendAuditLogs(entries);
      res.json({ ok: true, count: entries.length });
    } catch (err) {
      res.status(500).json({
        error: `ไม่สามารถบันทึก Audit Log ลง SQLite ได้: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  });

  app.post('/api/state/reset', (req: Request, res: Response) => {
    try {
      const actorName = typeof req.body?.actorName === 'string' && req.body.actorName.trim()
        ? req.body.actorName.trim()
        : 'เจ้าหน้าที่บัญชีจ่าย';
      const actorRole = typeof req.body?.actorRole === 'string' && req.body.actorRole.trim()
        ? req.body.actorRole.trim()
        : 'AP_CLERK';
      const state = resetWorkspaceState(actorName, actorRole);
      res.json(state);
    } catch (err) {
      res.status(500).json({
        error: `ไม่สามารถรีเซ็ตข้อมูลใน SQLite ได้: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  });

  /**
   * Step 7: Extract simulated PDF/image or invoice text into structured JSON with page evidence.
   * Unclear or missing values MUST be null (never guessed).
   */
  app.post('/api/gemini/extract', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์ (ตรวจสอบได้ที่ Settings > Secrets)',
        });
        return;
      }

      const { fileBase64, mimeType, documentText } = req.body ?? {};
      const hasFile = typeof fileBase64 === 'string' && fileBase64.trim().length > 0;
      const hasText = typeof documentText === 'string' && documentText.trim().length > 0;

      if (!hasFile && !hasText) {
        res.status(400).json({ error: 'กรุณาแนบไฟล์ภาพ/PDF หรือใส่ข้อความเอกสารจำลอง' });
        return;
      }

      const inputBlocks: Array<
        | { type: 'text'; text: string }
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'document'; mime_type: string; data: string }
      > = [];

      if (hasFile) {
        const cleanMime = typeof mimeType === 'string' ? mimeType.trim().toLowerCase() : '';
        if (!ALLOWED_MIME_TYPES.has(cleanMime)) {
          res.status(400).json({
            error: 'รองรับเฉพาะไฟล์ PNG, JPEG, WEBP หรือ PDF เท่านั้น',
          });
          return;
        }
        const strippedBase64 = fileBase64.replace(/^data:[^;]+;base64,/, '').trim();
        if (strippedBase64.length > MAX_BASE64_BYTES) {
          res.status(400).json({ error: 'ไฟล์มีขนาดใหญ่เกินกำหนด (สูงสุด ~7.5MB)' });
          return;
        }
        if (cleanMime === 'application/pdf') {
          inputBlocks.push({
            type: 'document',
            mime_type: cleanMime,
            data: strippedBase64,
          });
        } else {
          inputBlocks.push({
            type: 'image',
            mime_type: cleanMime,
            data: strippedBase64,
          });
        }
      }

      const textPrompt = hasText
        ? `สกัดข้อมูลใบแจ้งหนี้จากเอกสารต่อไปนี้และส่งคืนเป็น JSON ตาม Schema เท่านั้น:\n\n${documentText.slice(0, MAX_TEXT_CHARS)}`
        : 'สกัดข้อมูลใบแจ้งหนี้จากเอกสาร/ภาพที่แนบและส่งคืนเป็น JSON ตาม Schema เท่านั้น';

      inputBlocks.push({ type: 'text', text: textPrompt });

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction: [
          'คุณคือระบบอ่านและสกัดข้อมูลใบแจ้งหนี้ภาษาไทยและอังกฤษ (OCR & Structured Extraction)',
          'กติกาเหล็ก:',
          '1. ห้ามเดาข้อมูลที่ขาด เลือน ไม่ชัดเจน หรือขัดแย้ง ให้คืนค่า null และใส่ชื่อฟิลด์ลงใน unclear_fields',
          '2. ห้ามคำนวณยอดภาษี ส่วนลด หรือยอดรวมใหม่เอง ให้อ่านตามที่ปรากฏในเอกสารเท่านั้น หากไม่มีหรืออ่านไม่ออกให้คืนค่า null',
          '3. บันทึกหลักฐานหน้าเอกสาร (page) และข้อความอ้างอิงสั้นๆ (snippet) ใน evidence สำหรับแต่ละฟิลด์สำคัญ',
          '4. ส่งออกเฉพาะตัวเลขทศนิยมรูปแบบ string ไม่มีเครื่องหมายจุลภาค เช่น "1177.00" หรือ null',
        ].join('\n'),
        input: inputBlocks,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              vendor_id: { type: ['string', 'null'] },
              vendor_name: { type: ['string', 'null'] },
              invoice_no: { type: ['string', 'null'] },
              invoice_date: { type: ['string', 'null'] },
              lines: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    po_no: { type: ['string', 'null'] },
                    po_line_no: { type: ['integer', 'null'] },
                    item_code: { type: ['string', 'null'] },
                    unit: { type: ['string', 'null'] },
                    qty: { type: ['string', 'null'] },
                    unit_price: { type: ['string', 'null'] },
                    discount: { type: ['string', 'null'] },
                    tax: { type: ['string', 'null'] },
                    total: { type: ['string', 'null'] },
                    page: { type: ['integer', 'null'] },
                  },
                  required: ['po_no', 'po_line_no', 'item_code', 'unit', 'qty', 'unit_price', 'discount', 'tax', 'total', 'page'],
                },
              },
              evidence: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    field: { type: 'string' },
                    page: { type: ['integer', 'null'] },
                    snippet: { type: ['string', 'null'] },
                  },
                  required: ['field', 'page', 'snippet'],
                },
              },
              unclear_fields: {
                type: 'array',
                items: { type: 'string' },
              },
            },
            required: ['vendor_id', 'vendor_name', 'invoice_no', 'invoice_date', 'lines', 'evidence', 'unclear_fields'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini ไม่สามารถส่งกลับผลลัพธ์ JSON ได้' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({ ...parsed, model_used: GEMINI_MODEL });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  /**
   * Step 7: Explain verification findings strictly from the deterministic rule engine output.
   * AI must NEVER recalculate totals or invent rules/numbers or authorize payment.
   */
  app.post('/api/gemini/explain', async (req: Request, res: Response) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'ยังไม่ได้ตั้งค่า GEMINI_API_KEY บนเซิร์ฟเวอร์ (ตรวจสอบได้ที่ Settings > Secrets)',
        });
        return;
      }

      const {
        invoice_no,
        vendor_id,
        vendor_name,
        status,
        failed_rules,
        findings,
        total_amount,
        data_version,
        policy_snapshot,
      } = req.body ?? {};

      if (!invoice_no || !status || !Array.isArray(findings)) {
        res.status(400).json({ error: 'ข้อมูลผลตรวจจาก Rule Engine ไม่ครบถ้วน' });
        return;
      }

      const rulePayload = JSON.stringify(
        {
          invoice_no,
          vendor_id,
          vendor_name,
          status,
          failed_rules: Array.isArray(failed_rules) ? failed_rules : [],
          findings,
          total_amount,
          data_version,
          policy_snapshot,
        },
        null,
        2
      );

      const interaction = await ai.interactions.create({
        model: GEMINI_MODEL,
        store: false,
        system_instruction: [
          'คุณคือผู้ช่วยอธิบายผลตรวจสอบใบแจ้งหนี้สำหรับเจ้าหน้าที่บัญชีจ่าย (ภาษาไทย)',
          'กติกาเหล็ก:',
          '1. อธิบายจากข้อมูล findings และ status ที่ได้รับจาก Deterministic Rule Engine เท่านั้น',
          '2. ห้ามคำนวณยอดเงินใหม่ ห้ามสมมติตัวเลขที่ไม่ได้ปรากฏในข้อมูล ห้ามเพิ่มกฎที่ไม่มีอยู่',
          '3. ระบุอย่างชัดเจนว่า AI ไม่มีสิทธิ์อนุมัติหรือสั่งจ่ายเงิน การตัดสินใจเป็นหน้าที่ของผู้มีอำนาจ',
          '4. ใช้ภาษาไทยกระชับ สุภาพ เป็นทางการ แบบมืออาชีพ',
        ].join('\n'),
        input: `อธิบายผลตรวจสอบใบแจ้งหนี้ต่อไปนี้เป็น JSON ตาม Schema:\n${rulePayload.slice(0, MAX_TEXT_CHARS)}`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary_th: { type: 'string' },
              rule_explanations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    rule_code: { type: 'string' },
                    explanation_th: { type: 'string' },
                    recommended_human_action_th: { type: 'string' },
                  },
                  required: ['rule_code', 'explanation_th', 'recommended_human_action_th'],
                },
              },
              disclaimer_th: { type: 'string' },
            },
            required: ['summary_th', 'rule_explanations', 'disclaimer_th'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini ไม่สามารถสร้างคำอธิบายได้' });
        return;
      }

      const parsed = JSON.parse(rawText);
      res.json({ ...parsed, model_used: GEMINI_MODEL });
    } catch (err) {
      handleGeminiError(err, res);
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname);
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`AP Verification server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
