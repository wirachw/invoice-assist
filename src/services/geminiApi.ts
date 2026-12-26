import {
  ExtractedInvoiceDraft,
  GeminiExplainResponse,
  InvoiceVerificationResult,
} from '../types/invoice';

export async function extractInvoiceWithGemini(payload: {
  fileBase64?: string;
  mimeType?: string;
  documentText?: string;
}): Promise<ExtractedInvoiceDraft> {
  const res = await fetch('/api/gemini/extract', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `การเรียก API สกัดข้อมูลล้มเหลว (${res.status})`);
  }
  return data as ExtractedInvoiceDraft;
}

export async function explainVerificationWithGemini(
  verification: InvoiceVerificationResult
): Promise<GeminiExplainResponse> {
  const res = await fetch('/api/gemini/explain', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      invoice_no: verification.invoice_no,
      vendor_id: verification.vendor_id,
      vendor_name: verification.vendor_name,
      status: verification.status,
      failed_rules: verification.failed_rules,
      findings: verification.findings,
      total_amount: verification.total_amount,
      data_version: verification.data_version,
      policy_snapshot: verification.policy_snapshot,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `การเรียก API อธิบายผลล้มเหลว (${res.status})`);
  }
  return data as GeminiExplainResponse;
}
