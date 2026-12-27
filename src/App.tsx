import { useEffect, useMemo, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Upload,
  ClipboardCheck,
  UserCheck,
  History,
  FlaskConical,
  Menu,
  X,
} from 'lucide-react';
import {
  approveInvoice,
  handleDocumentMutation,
  rejectInvoice,
  SIMULATED_ROLES,
} from './approval/approvalService';
import { DashboardView } from './components/DashboardView';
import { ImportView } from './components/ImportView';
import { ResultsView } from './components/ResultsView';
import { ApprovalView } from './components/ApprovalView';
import { HistoryView } from './components/HistoryView';
import { LoginView } from './components/LoginView';
import { TestsAndDocsView } from './components/TestsAndDocsView';
import {
  DEFAULT_POLICY,
  MOCK_GRS,
  MOCK_HISTORY,
  MOCK_INVOICES,
  MOCK_POS,
} from './data/mockData';
import {
  AppPage,
  AuditLogEntry,
  GoodsReceiptLine,
  HistoryLine,
  InvoiceApprovalRecord,
  InvoiceLine,
  InvoiceVerificationResult,
  PurchaseOrderLine,
  UserRole,
} from './types/invoice';
import {
  fetchWorkspaceState,
  persistAuditLogs,
  persistWorkspaceState,
  resetWorkspaceOnServer,
} from './services/persistenceApi';
import { makeInvoiceKey, runRuleEngine } from './validation/ruleEngine';

const NAV_ITEMS: Array<{ id: AppPage; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'ภาพรวม', icon: LayoutDashboard },
  { id: 'import', label: 'ข้อมูลนำเข้า', icon: Upload },
  { id: 'results', label: 'ผลตรวจ', icon: ClipboardCheck },
  { id: 'approval', label: 'ตรวจสอบโดยคน', icon: UserCheck },
  { id: 'history', label: 'ประวัติ', icon: History },
  { id: 'tests', label: 'ทดสอบ', icon: FlaskConical },
];

function createInitialState() {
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

  return { initialVerifications, dataVersions, initialLogs };
}

const DEMO_SESSION_KEY = 'ap_demo_session';

function readDemoSession(): { role: UserRole; actorName: string } | null {
  try {
    const raw = sessionStorage.getItem(DEMO_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { role?: UserRole; actorName?: string };
    if (parsed.role && parsed.role in SIMULATED_ROLES) {
      return {
        role: parsed.role,
        actorName: parsed.actorName?.trim() || SIMULATED_ROLES[parsed.role].defaultActor,
      };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

export default function App() {
  const [initial] = useState(createInitialState);
  const [initialSession] = useState(readDemoSession);
  const [loggedIn, setLoggedIn] = useState(Boolean(initialSession));
  const [page, setPage] = useState<AppPage>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Separated data state
  const [invoices, setInvoices] = useState<InvoiceLine[]>(MOCK_INVOICES);
  const [pos, setPos] = useState<PurchaseOrderLine[]>(MOCK_POS);
  const [grs, setGrs] = useState<GoodsReceiptLine[]>(MOCK_GRS);
  const [history, setHistory] = useState<HistoryLine[]>(MOCK_HISTORY);

  // Separated verification state
  const [verifications, setVerifications] = useState<InvoiceVerificationResult[]>(
    initial.initialVerifications
  );
  const [dataVersions, setDataVersions] = useState<Record<string, number>>(initial.dataVersions);
  const [staleKeys, setStaleKeys] = useState<Set<string>>(new Set());

  // Separated human approval & role state (prototype simulation)
  const [approvals, setApprovals] = useState<Record<string, InvoiceApprovalRecord>>({});
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(initial.initialLogs);
  const [currentRole, setCurrentRole] = useState<UserRole>(initialSession?.role ?? 'AP_MANAGER');
  const [actorName, setActorName] = useState(
    initialSession?.actorName ?? SIMULATED_ROLES.AP_MANAGER.defaultActor
  );

  const [selectedKey, setSelectedKey] = useState<string | null>(
    initial.initialVerifications[0]?.invoice_key ?? null
  );

  const hydratedRef = useRef(false);
  const skipNextPersistRef = useRef(false);

  useEffect(() => {
    let active = true;
    fetchWorkspaceState()
      .then((data) => {
        if (!active) return;
        skipNextPersistRef.current = true;
        setInvoices(data.invoices);
        setPos(data.pos);
        setGrs(data.grs);
        setHistory(data.history);
        setVerifications(data.verifications);
        setDataVersions(data.dataVersions);
        setStaleKeys(new Set(data.staleKeys));
        setApprovals(data.approvals);
        setAuditLogs(data.auditLogs);
        setSelectedKey((prev) =>
          prev && data.verifications.some((v) => v.invoice_key === prev)
            ? prev
            : (data.verifications[0]?.invoice_key ?? null)
        );
        hydratedRef.current = true;
      })
      .catch((err) => {
        console.error('SQLite state load failed, using in-memory fallback:', err);
        hydratedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydratedRef.current) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }
    persistWorkspaceState({
      invoices,
      pos,
      grs,
      history,
      verifications,
      dataVersions,
      staleKeys: Array.from(staleKeys),
      approvals,
    }).catch((err) => {
      console.error('SQLite state persist failed:', err);
    });
  }, [invoices, pos, grs, history, verifications, dataVersions, staleKeys, approvals]);

  const staleCount = staleKeys.size;
  const reviewCount = useMemo(
    () => verifications.filter((v) => !staleKeys.has(v.invoice_key) && v.status === 'NEEDS_REVIEW').length,
    [verifications, staleKeys]
  );

  const appendLog = (entry: AuditLogEntry | AuditLogEntry[]) => {
    const arr = Array.isArray(entry) ? entry : [entry];
    setAuditLogs((prev) => [...arr, ...prev]);
    if (hydratedRef.current) {
      persistAuditLogs(arr).catch((err) => {
        console.error('SQLite audit log persist failed:', err);
      });
    }
  };

  const runVerificationWithData = (
    nextInvoices: InvoiceLine[],
    nextPos: PurchaseOrderLine[],
    nextGrs: GoodsReceiptLine[],
    nextHistory: HistoryLine[],
    nextVersions: Record<string, number>,
    reason: string
  ) => {
    const results = runRuleEngine({
      invoices: nextInvoices,
      pos: nextPos,
      grs: nextGrs,
      history: nextHistory,
      policy: DEFAULT_POLICY,
      dataVersion: 1,
    }).map((r) => ({
      ...r,
      data_version: nextVersions[r.invoice_key] ?? 1,
    }));

    setVerifications(results);
    setStaleKeys(new Set());

    // Invalidate approvals if verification fails or data version changed
    setApprovals((prev) => {
      const updated = { ...prev };
      for (const r of results) {
        const existing = updated[r.invoice_key];
        if (existing?.approval_status === 'APPROVED') {
          if (r.status !== 'READY_FOR_APPROVAL' || existing.verified_data_version !== r.data_version) {
            updated[r.invoice_key] = { ...existing, approval_status: 'INVALIDATED' };
          }
        }
      }
      return updated;
    });

    appendLog({
      id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      timestamp: new Date().toISOString(),
      invoice_key: 'BATCH',
      invoice_no: `ตรวจรวม ${results.length} ใบ`,
      action: 'VERIFY',
      actor_name: 'Deterministic Rule Engine',
      actor_role: 'SYSTEM',
      data_version: Math.max(...Object.values(nextVersions), 1),
      before_status: 'STALE / UNVERIFIED',
      after_status: `พร้อมอนุมัติ ${results.filter((v) => v.status === 'READY_FOR_APPROVAL').length} / ต้องตรวจ ${results.filter((v) => v.status === 'NEEDS_REVIEW').length}`,
      reason,
    });
  };

  const handleRunAllVerification = () => {
    runVerificationWithData(
      invoices,
      pos,
      grs,
      history,
      dataVersions,
      'ผู้ใช้สั่งตรวจสอบข้อมูลทั้งหมดซ้ำด้วย Rule Engine'
    );
  };

  const handleUpdateLine = (lineId: string, updates: Partial<InvoiceLine>, reason: string) => {
    const targetLine = invoices.find((i) => i.id === lineId);
    if (!targetLine) return;

    const invoiceKey = makeInvoiceKey(targetLine.vendor_id, targetLine.invoice_no);
    const prevVersion = dataVersions[invoiceKey] ?? 1;
    const prevVerification = verifications.find((v) => v.invoice_key === invoiceKey);
    const prevApproval = approvals[invoiceKey];

    const nextInvoices = invoices.map((i) => (i.id === lineId ? { ...i, ...updates } : i));
    setInvoices(nextInvoices);

    const mutation = handleDocumentMutation({
      invoiceKey,
      invoiceNo: targetLine.invoice_no,
      previousVersion: prevVersion,
      previousVerificationStatus: prevVerification?.status ?? 'READY_FOR_APPROVAL',
      previousApproval: prevApproval,
      actorName: actorName || SIMULATED_ROLES[currentRole].defaultActor,
      actorRole: currentRole,
      reason,
    });

    setDataVersions((prev) => ({ ...prev, [invoiceKey]: mutation.newDataVersion }));
    setStaleKeys((prev) => {
      const next = new Set(prev);
      next.add(invoiceKey);
      return next;
    });
    setApprovals((prev) => ({ ...prev, [invoiceKey]: mutation.newApproval }));
    appendLog(mutation.auditEntries);
  };

  const handleAppendInvoices = (rows: InvoiceLine[], sourceNote: string) => {
    const nextInvoices = [...invoices, ...rows];
    const nextVersions = { ...dataVersions };
    for (const r of rows) {
      const k = makeInvoiceKey(r.vendor_id, r.invoice_no);
      nextVersions[k] = (nextVersions[k] ?? 0) + 1;
    }
    setInvoices(nextInvoices);
    setDataVersions(nextVersions);
    appendLog({
      id: `AUD-IMP-${Date.now()}`,
      timestamp: new Date().toISOString(),
      invoice_key: 'IMPORT',
      invoice_no: `${rows.length} รายการ`,
      action: 'IMPORT_CSV',
      actor_name: actorName || SIMULATED_ROLES[currentRole].defaultActor,
      actor_role: currentRole,
      data_version: Math.max(...Object.values(nextVersions), 1),
      before_status: `${invoices.length} บรรทัด`,
      after_status: `${nextInvoices.length} บรรทัด`,
      reason: sourceNote,
    });
    runVerificationWithData(nextInvoices, pos, grs, history, nextVersions, `ตรวจอัตโนมัติหลังนำเข้า: ${sourceNote}`);
  };

  const handleAppendPos = (rows: PurchaseOrderLine[]) => {
    const nextPos = [...pos, ...rows];
    setPos(nextPos);
    runVerificationWithData(invoices, nextPos, grs, history, dataVersions, `นำเข้า PO เพิ่ม ${rows.length} บรรทัด`);
  };

  const handleAppendGrs = (rows: GoodsReceiptLine[]) => {
    const nextGrs = [...grs, ...rows];
    setGrs(nextGrs);
    runVerificationWithData(invoices, pos, nextGrs, history, dataVersions, `นำเข้า GR เพิ่ม ${rows.length} บรรทัด`);
  };

  const handleAppendHistory = (rows: HistoryLine[]) => {
    const nextHistory = [...history, ...rows];
    setHistory(nextHistory);
    runVerificationWithData(invoices, pos, grs, nextHistory, dataVersions, `นำเข้า History เพิ่ม ${rows.length} บรรทัด`);
  };

  const handleApprove = (invoiceKey: string, reason: string, humanConfirmed: boolean) => {
    const verification = verifications.find((v) => v.invoice_key === invoiceKey);
    const effectiveVerification = verification
      ? staleKeys.has(invoiceKey)
        ? { ...verification, status: 'STALE' as const }
        : verification
      : undefined;

    const res = approveInvoice({
      verification: effectiveVerification,
      currentDataVersion: dataVersions[invoiceKey] ?? 1,
      actorName: actorName || SIMULATED_ROLES[currentRole].defaultActor,
      actorRole: currentRole,
      reason,
      humanConfirmed,
      existingApproval: approvals[invoiceKey],
    });
    if (res.ok && res.record && res.auditEntry) {
      setApprovals((prev) => ({ ...prev, [invoiceKey]: res.record! }));
      appendLog(res.auditEntry);
    }
    return { ok: res.ok, error: res.error };
  };

  const handleReject = (invoiceKey: string, reason: string) => {
    const verification = verifications.find((v) => v.invoice_key === invoiceKey);
    const res = rejectInvoice({
      verification,
      currentDataVersion: dataVersions[invoiceKey] ?? 1,
      actorName: actorName || SIMULATED_ROLES[currentRole].defaultActor,
      actorRole: currentRole,
      reason,
      existingApproval: approvals[invoiceKey],
    });
    if (res.ok && res.record && res.auditEntry) {
      setApprovals((prev) => ({ ...prev, [invoiceKey]: res.record! }));
      appendLog(res.auditEntry);
    }
    return { ok: res.ok, error: res.error };
  };

  const handleGeminiExplained = (invoiceKey: string, invoiceNo: string, modelUsed: string) => {
    appendLog({
      id: `AUD-GEMEXP-${Date.now()}`,
      timestamp: new Date().toISOString(),
      invoice_key: invoiceKey,
      invoice_no: invoiceNo,
      action: 'GEMINI_EXPLAIN',
      actor_name: `Gemini (${modelUsed})`,
      actor_role: 'AI_ASSISTANT',
      data_version: dataVersions[invoiceKey] ?? 1,
      before_status: 'READ_ONLY',
      after_status: 'READ_ONLY',
      reason: 'อธิบายผลตรวจจาก Rule Engine เท่านั้น (ไม่มีสิทธิ์แก้ไขหรืออนุมัติ)',
    });
  };

  const handleGeminiExtracted = (invoiceNo: string, modelUsed: string, unclearCount: number) => {
    appendLog({
      id: `AUD-GEMOCR-${Date.now()}`,
      timestamp: new Date().toISOString(),
      invoice_key: 'OCR_DRAFT',
      invoice_no: invoiceNo,
      action: 'GEMINI_EXTRACT',
      actor_name: `Gemini (${modelUsed})`,
      actor_role: 'AI_ASSISTANT',
      data_version: 0,
      before_status: 'RAW_DOCUMENT',
      after_status: 'DRAFT_FOR_HUMAN_REVIEW',
      reason: `สกัดเอกสารเป็น JSON ก่อนเข้า Rule Engine (พบฟิลด์ไม่ชัด/null: ${unclearCount})`,
    });
  };

  const handleResetMockData = () => {
    const currentActor = actorName || SIMULATED_ROLES[currentRole].defaultActor;
    resetWorkspaceOnServer(currentActor, currentRole)
      .then((data) => {
        skipNextPersistRef.current = true;
        setInvoices(data.invoices);
        setPos(data.pos);
        setGrs(data.grs);
        setHistory(data.history);
        setVerifications(data.verifications);
        setDataVersions(data.dataVersions);
        setStaleKeys(new Set(data.staleKeys));
        setApprovals(data.approvals);
        setAuditLogs(data.auditLogs);
        setSelectedKey(data.verifications[0]?.invoice_key ?? null);
      })
      .catch((err) => {
        console.error('SQLite reset failed, resetting in memory:', err);
        const fresh = createInitialState();
        setInvoices(MOCK_INVOICES);
        setPos(MOCK_POS);
        setGrs(MOCK_GRS);
        setHistory(MOCK_HISTORY);
        setVerifications(fresh.initialVerifications);
        setDataVersions(fresh.dataVersions);
        setStaleKeys(new Set());
        setApprovals({});
        setSelectedKey(fresh.initialVerifications[0]?.invoice_key ?? null);
        appendLog({
          id: `AUD-RST-${Date.now()}`,
          timestamp: new Date().toISOString(),
          invoice_key: 'BATCH',
          invoice_no: 'ทั้งหมด',
          action: 'RESET',
          actor_name: currentActor,
          actor_role: currentRole,
          data_version: 1,
          before_status: 'CURRENT',
          after_status: 'DEFAULT_MOCK_10_SETS',
          reason: 'รีเซ็ตข้อมูลจำลองกลับเป็นค่าเริ่มต้น',
        });
      });
  };

  const currentNavTitle = NAV_ITEMS.find((n) => n.id === page)?.label ?? 'ภาพรวม';

  if (!loggedIn) {
    return (
      <LoginView
        onLogin={(role, customActorName) => {
          const finalActor = customActorName.trim() || SIMULATED_ROLES[role].defaultActor;
          setCurrentRole(role);
          setActorName(finalActor);
          try {
            sessionStorage.setItem(
              DEMO_SESSION_KEY,
              JSON.stringify({ role, actorName: finalActor })
            );
          } catch {
            // ignore storage errors
          }
          setPage('dashboard');
          setMobileMenuOpen(false);
          setLoggedIn(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-slate-50/60 text-slate-900">
      {/* Mobile overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Dark Navy Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-60 bg-[#0F2342] text-white flex flex-col shrink-0 transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight text-white whitespace-nowrap truncate">
              ระบบตรวจใบแจ้งหนี้
            </div>
            <div className="text-[11px] text-slate-300 mt-0.5 truncate">
              AP Verification Prototype
            </div>
          </div>
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="lg:hidden p-1 text-slate-300 hover:text-white"
            aria-label="ปิดเมนู"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setPage(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-xs font-medium transition-colors text-left ${
                  active
                    ? 'bg-[#1f4478] text-white'
                    : 'text-slate-200 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="inline-flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="w-4 h-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === 'results' && reviewCount > 0 && (
                  <span className="font-mono text-[11px] text-amber-200 tabular-nums">
                    {reviewCount}
                  </span>
                )}
                {item.id === 'approval' && staleCount > 0 && (
                  <span className="font-mono text-[11px] text-amber-200 tabular-nums">
                    !{staleCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-white/10 text-[11px] text-slate-300 space-y-1">
          <div className="text-white font-medium truncate">{actorName}</div>
          <div className="truncate">{SIMULATED_ROLES[currentRole].label} (จำลอง)</div>
          <button
            onClick={() => {
              try {
                sessionStorage.removeItem(DEMO_SESSION_KEY);
              } catch {
                // ignore storage errors
              }
              setLoggedIn(false);
            }}
            className="underline hover:text-white cursor-pointer"
          >
            ออกจากระบบ
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Top Bar */}
        <header className="sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
              aria-label="เปิดเมนูนำทาง"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
              <span className="whitespace-nowrap hidden sm:inline">บัญชีจ่าย (AP)</span>
              <span className="hidden sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 whitespace-nowrap truncate">
                {currentNavTitle}
              </span>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 whitespace-nowrap shrink-0">
            ข้อมูลจำลอง · ไม่เชื่อม ERP หรือการจ่ายเงินจริง
          </div>
        </header>

        {/* Active Page Canvas */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {page === 'dashboard' && (
            <DashboardView
              verifications={verifications}
              invoices={invoices}
              approvals={approvals}
              dataVersions={dataVersions}
              staleKeys={staleKeys}
              selectedKey={selectedKey}
              onSelectKey={setSelectedKey}
              onRunAllVerification={handleRunAllVerification}
              onUpdateLine={handleUpdateLine}
              onNavigateToApproval={() => setPage('approval')}
              onGeminiExplained={handleGeminiExplained}
            />
          )}

          {page === 'import' && (
            <ImportView
              invoices={invoices}
              pos={pos}
              grs={grs}
              history={history}
              onAppendInvoices={handleAppendInvoices}
              onAppendPos={handleAppendPos}
              onAppendGrs={handleAppendGrs}
              onAppendHistory={handleAppendHistory}
              onGeminiExtracted={handleGeminiExtracted}
            />
          )}

          {page === 'results' && (
            <ResultsView
              verifications={verifications}
              staleKeys={staleKeys}
              policy={DEFAULT_POLICY}
              onInspectInvoice={(key) => {
                setSelectedKey(key);
                setPage('dashboard');
              }}
            />
          )}

          {page === 'approval' && (
            <ApprovalView
              verifications={verifications}
              approvals={approvals}
              dataVersions={dataVersions}
              staleKeys={staleKeys}
              currentRole={currentRole}
              actorName={actorName}
              onApprove={handleApprove}
              onReject={handleReject}
              onReverifyAll={handleRunAllVerification}
            />
          )}

          {page === 'history' && <HistoryView logs={auditLogs} />}

          {page === 'tests' && <TestsAndDocsView onResetMockData={handleResetMockData} />}
        </main>
      </div>
    </div>
  );
}
