import fs from 'fs';
import path from 'path';
import { DatabaseSync } from 'node:sqlite';
import {
  DEFAULT_POLICY,
  MOCK_GRS,
  MOCK_HISTORY,
  MOCK_INVOICES,
  MOCK_POS,
} from '../src/data/mockData';
import {
  AuditLogEntry,
  GoodsReceiptLine,
  HistoryLine,
  InvoiceApprovalRecord,
  InvoiceLine,
  InvoiceVerificationResult,
  PurchaseOrderLine,
} from '../src/types/invoice';
import { runRuleEngine } from '../src/validation/ruleEngine';

export interface PersistedWorkspaceState {
  invoices: InvoiceLine[];
  pos: PurchaseOrderLine[];
  grs: GoodsReceiptLine[];
  history: HistoryLine[];
  verifications: InvoiceVerificationResult[];
  dataVersions: Record<string, number>;
  staleKeys: string[];
  approvals: Record<string, InvoiceApprovalRecord>;
}

export interface FullWorkspacePayload extends PersistedWorkspaceState {
  auditLogs: AuditLogEntry[];
}

const DEFAULT_DB_PATH = path.resolve(process.cwd(), 'data', 'ap-verification.db');

export function getDbPath(): string {
  return process.env.SQLITE_DB_PATH?.trim() || DEFAULT_DB_PATH;
}

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      invoice_key TEXT NOT NULL,
      invoice_no TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_name TEXT NOT NULL,
      actor_role TEXT NOT NULL,
      data_version INTEGER NOT NULL,
      before_status TEXT NOT NULL,
      after_status TEXT NOT NULL,
      reason TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp ON audit_logs (timestamp DESC);
  `);

  dbInstance = db;
  return db;
}

function buildSeedState(): FullWorkspacePayload {
  const initialVerifications = runRuleEngine({
    invoices: MOCK_INVOICES,
    pos: MOCK_POS,
    grs: MOCK_GRS,
    history: MOCK_HISTORY,
    policy: DEFAULT_POLICY,
    dataVersion: 1,
  });

  const dataVersions: Record<string, number> = {};
  for (const v of initialVerifications) {
    dataVersions[v.invoice_key] = 1;
  }

  const initialLogs: AuditLogEntry[] = [
    {
      id: 'AUD-INIT-01',
      timestamp: new Date().toISOString(),
      invoice_key: 'BATCH',
      invoice_no: 'ชุดข้อมูลจำลอง 01–10',
      action: 'VERIFY',
      actor_name: 'Deterministic Rule Engine',
      actor_role: 'SYSTEM',
      data_version: 1,
      before_status: 'UNVERIFIED',
      after_status: `พร้อมอนุมัติ ${initialVerifications.filter((v) => v.status === 'READY_FOR_APPROVAL').length} / ต้องตรวจ ${initialVerifications.filter((v) => v.status === 'NEEDS_REVIEW').length}`,
      reason: 'ตรวจสอบชุดข้อมูลจำลองเริ่มต้น 10 ชุด (VAT 7% HALF_UP, FIFO GR)',
    },
  ];

  return {
    invoices: MOCK_INVOICES,
    pos: MOCK_POS,
    grs: MOCK_GRS,
    history: MOCK_HISTORY,
    verifications: initialVerifications,
    dataVersions,
    staleKeys: [],
    approvals: {},
    auditLogs: initialLogs,
  };
}

const STATE_KEYS: Array<keyof PersistedWorkspaceState> = [
  'invoices',
  'pos',
  'grs',
  'history',
  'verifications',
  'dataVersions',
  'staleKeys',
  'approvals',
];

export function saveWorkspaceState(state: PersistedWorkspaceState): void {
  const db = getDb();
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO app_state (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET
      value = excluded.value,
      updated_at = excluded.updated_at
  `);

  db.exec('BEGIN');
  try {
    for (const key of STATE_KEYS) {
      upsert.run(key, JSON.stringify(state[key]), now);
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function appendAuditLogs(entries: AuditLogEntry[]): void {
  if (entries.length === 0) return;
  const db = getDb();
  const insert = db.prepare(`
    INSERT OR IGNORE INTO audit_logs (
      id, timestamp, invoice_key, invoice_no, action,
      actor_name, actor_role, data_version, before_status, after_status, reason
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const e of entries) {
      insert.run(
        e.id,
        e.timestamp,
        e.invoice_key,
        e.invoice_no,
        e.action,
        e.actor_name,
        e.actor_role,
        e.data_version,
        e.before_status,
        e.after_status,
        e.reason
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function loadWorkspaceState(): FullWorkspacePayload {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM app_state').all() as Array<{
    key: string;
    value: string;
  }>;

  if (rows.length === 0) {
    const seed = buildSeedState();
    saveWorkspaceState(seed);
    appendAuditLogs(seed.auditLogs);
    return seed;
  }

  const map = new Map<string, unknown>();
  for (const row of rows) {
    map.set(row.key, JSON.parse(row.value));
  }

  const auditLogs = db
    .prepare(
      `SELECT id, timestamp, invoice_key, invoice_no, action,
              actor_name, actor_role, data_version, before_status, after_status, reason
       FROM audit_logs
       ORDER BY timestamp DESC`
    )
    .all() as unknown as AuditLogEntry[];

  const fallback = buildSeedState();

  return {
    invoices: (map.get('invoices') as InvoiceLine[]) ?? fallback.invoices,
    pos: (map.get('pos') as PurchaseOrderLine[]) ?? fallback.pos,
    grs: (map.get('grs') as GoodsReceiptLine[]) ?? fallback.grs,
    history: (map.get('history') as HistoryLine[]) ?? fallback.history,
    verifications: (map.get('verifications') as InvoiceVerificationResult[]) ?? fallback.verifications,
    dataVersions: (map.get('dataVersions') as Record<string, number>) ?? fallback.dataVersions,
    staleKeys: (map.get('staleKeys') as string[]) ?? fallback.staleKeys,
    approvals: (map.get('approvals') as Record<string, InvoiceApprovalRecord>) ?? fallback.approvals,
    auditLogs,
  };
}

export function resetWorkspaceState(actorName: string, actorRole: string): FullWorkspacePayload {
  const seed = buildSeedState();
  const resetLog: AuditLogEntry = {
    id: `AUD-RST-${Date.now()}`,
    timestamp: new Date().toISOString(),
    invoice_key: 'BATCH',
    invoice_no: 'ทั้งหมด',
    action: 'RESET',
    actor_name: actorName,
    actor_role: actorRole as AuditLogEntry['actor_role'],
    data_version: 1,
    before_status: 'CURRENT',
    after_status: 'DEFAULT_MOCK_10_SETS',
    reason: 'รีเซ็ตข้อมูลจำลองกลับเป็นค่าเริ่มต้น (SQLite)',
  };

  saveWorkspaceState(seed);
  appendAuditLogs([resetLog]);

  const auditLogs = getDb()
    .prepare(
      `SELECT id, timestamp, invoice_key, invoice_no, action,
              actor_name, actor_role, data_version, before_status, after_status, reason
       FROM audit_logs
       ORDER BY timestamp DESC`
    )
    .all() as unknown as AuditLogEntry[];

  return {
    ...seed,
    auditLogs,
  };
}
