import { useState } from 'react';
import { LogIn } from 'lucide-react';
import { SIMULATED_ROLES } from '../approval/approvalService';
import { UserRole } from '../types/invoice';

// Demo login only: no password and no real authentication.
export function LoginView({ onLogin }: { onLogin: (role: UserRole) => void }) {
  const [role, setRole] = useState<UserRole>('AP_MANAGER');

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0F2342] p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onLogin(role);
        }}
        className="w-full max-w-sm bg-white rounded-lg p-6 space-y-5 text-slate-900"
      >
        <div>
          <h1 className="text-lg font-semibold">ระบบตรวจใบแจ้งหนี้</h1>
          <p className="text-xs text-slate-500 mt-1">AP Verification Prototype</p>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold mb-2">เลือกผู้ใช้สมมุติ</legend>
          {(Object.keys(SIMULATED_ROLES) as UserRole[]).map((r) => (
            <label
              key={r}
              className={`flex gap-3 items-start border rounded-md p-3 cursor-pointer ${
                role === r ? 'border-[#0F2342] bg-slate-50' : 'border-slate-200'
              }`}
            >
              <input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} className="mt-0.5" />
              <span>
                <span className="block text-xs font-medium">{SIMULATED_ROLES[r].defaultActor}</span>
                <span className="block text-[11px] text-slate-500">
                  {SIMULATED_ROLES[r].label} · {SIMULATED_ROLES[r].canApprove ? 'อนุมัติได้' : 'อนุมัติไม่ได้'}
                </span>
              </span>
            </label>
          ))}
        </fieldset>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 bg-[#0F2342] text-white text-xs font-medium rounded-md py-2.5"
        >
          <LogIn className="w-4 h-4" />
          เข้าสู่ระบบ
        </button>

        <p className="text-[11px] text-slate-500">
          หน้าจอจำลองเพื่อสาธิตบทบาท ไม่ใช่การยืนยันตัวตนจริง ใช้กับข้อมูลจำลองเท่านั้น
        </p>
      </form>
    </div>
  );
}
