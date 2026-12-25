import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, UserPlus } from 'lucide-react';
import type { BackupCandidate, RosterConflict, WorkspaceData } from '../types/roster';
import { recommendBackups } from '../engine/validator';

interface ConflictPanelProps {
  workspace: WorkspaceData;
  focusedTarget: { dateStr: string; brandProcessId: string } | null;
  onAssignBackup: (employeeId: string, dateStr: string, brandProcessId: string) => Promise<void>;
}

export function ConflictPanel({
  workspace,
  focusedTarget,
  onAssignBackup,
}: ConflictPanelProps) {
  const [tab, setTab] = useState<'critical' | 'warning'>('critical');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [assigningId, setAssigningId] = useState<string | null>(null);

  const criticals = workspace.conflicts.filter((c) => c.severity === 'critical');
  const warnings = workspace.conflicts.filter((c) => c.severity === 'warning');
  const list = tab === 'critical' ? criticals : warnings;

  // Determine which (dateStr, brandProcessId) to show backup candidates for
  let activeDate: string | null = focusedTarget?.dateStr ?? null;
  let activeBpId: string | null = focusedTarget?.brandProcessId ?? null;
  let activeHeading = 'Select a coverage gap to see backup options';

  if (selectedIdx !== null && list[selectedIdx]) {
    const c: RosterConflict = list[selectedIdx];
    if (c.brand_id && c.process_id) {
      const bp = workspace.brandProcesses.find(
        (x) => x.brand_id === c.brand_id && x.process_id === c.process_id
      );
      if (bp) {
        activeDate = c.conflict_date;
        activeBpId = bp.id;
      }
    }
  }

  let candidates: BackupCandidate[] = [];
  if (activeDate && activeBpId) {
    const bp = workspace.brandProcesses.find((x) => x.id === activeBpId);
    const bName = workspace.brands.find((b) => b.id === bp?.brand_id)?.name ?? 'Brand';
    const pCode = workspace.processes.find((p) => p.id === bp?.process_id)?.process_code ?? '';
    activeHeading = `Backups for ${bName} (${pCode}) on ${activeDate}`;
    candidates = recommendBackups(workspace, workspace.entries, activeDate, activeBpId);
  }

  async function handleAssign(empId: string) {
    if (!activeDate || !activeBpId) return;
    try {
      setAssigningId(empId);
      await onAssignBackup(empId, activeDate, activeBpId);
    } finally {
      setAssigningId(null);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {/* Left 2 cols: Conflicts Feed */}
      <div className="lg:col-span-2 rounded-xl border border-slate-800 bg-slate-900/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                setTab('critical');
                setSelectedIdx(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                tab === 'critical'
                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              Hard Blockers ({criticals.length})
            </button>
            <button
              onClick={() => {
                setTab('warning');
                setSelectedIdx(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                tab === 'warning'
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Soft Warnings ({warnings.length})
            </button>
          </div>
          <span className="text-[11px] text-slate-400">
            Click any coverage gap to rank & assign backups
          </span>
        </div>

        {list.length === 0 ? (
          <div className="flex items-center gap-2 text-sm text-emerald-400 py-8 justify-center">
            <CheckCircle2 className="w-5 h-5" />
            {tab === 'critical'
              ? 'Zero hard blockers! Roster is safe to publish.'
              : 'No soft preference warnings.'}
          </div>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {list.map((c, idx) => (
              <button
                key={`${c.conflict_date}-${c.conflict_type}-${idx}`}
                onClick={() => setSelectedIdx(idx)}
                className={`w-full text-left p-3 rounded-lg border transition ${
                  selectedIdx === idx
                    ? 'border-indigo-500 bg-indigo-950/40'
                    : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span
                    className={`font-mono uppercase font-semibold ${
                      c.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'
                    }`}
                  >
                    {c.conflict_type.replace(/_/g, ' ')}
                  </span>
                  <span className="text-slate-400">{c.conflict_date}</span>
                </div>
                <p className="text-xs text-slate-200 leading-relaxed">{c.message}</p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Right col: Ranked Backup Resolver */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 flex flex-col">
        <h3 className="text-sm font-semibold text-slate-100 mb-1">Smart Backup Resolver</h3>
        <p className="text-xs text-indigo-300 mb-3">{activeHeading}</p>

        {!activeDate || !activeBpId ? (
          <p className="text-xs text-slate-400 leading-relaxed">
            Click any <strong>zero coverage</strong> or <strong>understaffed</strong> conflict on
            the left (or any red cell in the Brand-Wise view) to view skill-matched floaters, Pod
            Leads, and safe cross-trained peers.
          </p>
        ) : candidates.length === 0 ? (
          <p className="text-xs text-rose-300">
            No safe backup staff available without breaking another brand&apos;s SLA. Consider
            authorizing overtime or reassigning a Pod Lead manually.
          </p>
        ) : (
          <div className="space-y-2.5 overflow-y-auto max-h-64 pr-1">
            {candidates.map((cand) => (
              <div
                key={cand.employee.id}
                className="p-3 rounded-lg bg-slate-950 border border-slate-800 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-slate-100">
                      {cand.employee.full_name}
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">{cand.reason}</div>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-semibold shrink-0">
                    Score {cand.score}
                  </span>
                </div>

                <button
                  onClick={() => void handleAssign(cand.employee.id)}
                  disabled={assigningId === cand.employee.id}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-md bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-50 transition"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {assigningId === cand.employee.id
                    ? 'Assigning & Re-validating...'
                    : 'Assign as Backup'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}