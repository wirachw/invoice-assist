import { useState } from 'react';
import { LogIn, ShieldCheck } from 'lucide-react';
import { SIMULATED_ROLES } from '../approval/approvalService';
import { UserRole } from '../types/invoice';

// Demo login only: no password and no real authentication.
export function LoginView({
  onLogin,
}: {
  onLogin: (role: UserRole, actorName: string) => void;
}) {
  const [role, setRole] = useState<UserRole>('AP_MANAGER');
  const [nameInput, setNameInput] = useState<string>(SIMULATED_ROLES.AP_MANAGER.defaultActor);

  const handleRoleChange = (nextRole: UserRole) => {
    const prevDefault = SIMULATED_ROLES[role].defaultActor;
    setRole(nextRole);
    if (!nameInput.trim() || nameInput === prevDefault) {
      setNameInput(SIMULATED_ROLES[nextRole].defaultActor);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0F2342] p-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const finalName = nameInput.trim() || SIMULATED_ROLES[role].defaultActor;
          onLogin(role, finalName);
        }}
        className="w-full max-w-md bg-white rounded-xl shadow-xl p-6 sm:p-7 space-y-5 text-slate-900"
      >
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-lg bg-[#0F2342] text-white shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold leading-snug">ระบบตรวจใบแจ้งหนี้</h1>
            <p className="text-xs text-slate-500 mt-0.5">
              AP Verification Prototype · 3-Way Match
            </p>
          </div>
        </div>

        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-slate-700 mb-2">
            เลือกบทบาทผู้ใช้สมมุติ
          </legend>
          {(Object.keys(SIMULATED_ROLES) as UserRole[]).map((r) => {
            const info = SIMULATED_ROLES[r];
            const selected = role === r;
            return (
              <label
                key={r}
                className={`flex gap-3 items-start border rounded-lg p-3 cursor-pointer transition-colors ${
                  selected
                    ? 'border-[#0F2342] bg-slate-50 ring-1 ring-[#0F2342]/15'
                    : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50/50'
                }`}
              >
                <input
                  type="radio"
                  name="role"
                  checked={selected}
                  onChange={() => handleRoleChange(r)}
                  className="mt-1 accent-[#0F2342]"
                />
                <span className="flex-1 min-w-0">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900">
                      {info.label}
                    </span>
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${
                        info.canApprove
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      }`}
                    >
                      {info.canApprove ? 'อนุมัติได้' : 'อนุมัติไม่ได้'}
                    </span>
                  </span>
                  <span className="block text-[11px] text-slate-500 mt-0.5">
                    {info.defaultActor} · {info.description}
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>

        <div>
          <label htmlFor="actor-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
            ชื่อผู้ดำเนินการ (บันทึกใน Audit Log)
          </label>
          <input
            id="actor-name"
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder={SIMULATED_ROLES[role].defaultActor}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F2342]/20 focus:border-[#0F2342]"
          />
        </div>

        <button
          type="submit"
          className="w-full inline-flex items-center justify-center gap-2 bg-[#0F2342] hover:bg-[#16325c] active:bg-[#0b1b33] text-white text-xs font-medium rounded-lg py-2.5 transition-colors cursor-pointer"
        >
          <LogIn className="w-4 h-4" />
          เข้าสู่ระบบ
        </button>

        <p className="text-[11px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 leading-relaxed">
          หน้าจอจำลองเพื่อสาธิตหลักการแบ่งแยกหน้าที่ (SoD) ไม่ใช่ระบบยืนยันตัวตนจริง และใช้กับข้อมูลจำลองเท่านั้น
        </p>
      </form>
    </div>
  );
}
