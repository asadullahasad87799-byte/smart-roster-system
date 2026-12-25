import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Download,
  Layers,
  RefreshCw,
  ShieldAlert,
  Sliders,
  User,
  Users,
  Zap,
} from 'lucide-react';
import {
  loadWorkspaceData,
  demoMode,
  persistRosterSnapshot,
  saveSingleRosterEntry,
} from './lib/supabase';
import { updateRosterStatus } from './lib/mutations';
import { exportRosterToCsv } from './lib/exportCsv';
import { generateMonthlyRoster } from './engine/scheduler';
import { entryKey, validateRoster } from './engine/validator';
import type {
  Employee,
  RosterEntry,
  RosterSummary,
  WorkspaceData,
} from './types/roster';
import { RosterGridView } from './components/RosterGridView';
import { BrandCoverageView } from './components/BrandCoverageView';
import { EmployeeCalendarView } from './components/EmployeeCalendarView';
import { ConflictPanel } from './components/ConflictPanel';
import { CellEditModal } from './components/CellEditModal';
import { AdminConfigModal } from './components/AdminConfigModal';

type ActiveView = 'company' | 'pod' | 'brand' | 'process' | 'employee';

export default function App() {
  const [monthKey, setMonthKey] = useState('2027-01');
  const [activeView, setActiveView] = useState<ActiveView>('company');
  const [workspace, setWorkspace] = useState<WorkspaceData | null>(null);
  const [summary, setSummary] = useState<RosterSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);

  // Interactive drawers & modals
  const [editingCell, setEditingCell] = useState<{
    employee: Employee;
    dateStr: string;
    entry: RosterEntry | undefined;
  } | null>(null);
  const [focusedGap, setFocusedGap] = useState<{
    dateStr: string;
    brandProcessId: string;
  } | null>(null);
  const [showAdmin, setShowAdmin] = useState(false);

  async function hydrateWorkspace(targetMonth: string, forceRegenerate = false) {
    try {
      setLoading(true);
      setError(null);
      const data = await loadWorkspaceData(targetMonth);

      if (data.entries.length === 0 || forceRegenerate) {
        const result = generateMonthlyRoster(data, targetMonth);
        await persistRosterSnapshot(data.roster.id, result.entries, result.conflicts);
        setWorkspace({ ...data, entries: result.entries, conflicts: result.conflicts });
        setSummary(result.summary);
      } else {
        const validated = validateRoster(data, data.entries, targetMonth);
        setWorkspace({ ...data, conflicts: validated.conflicts });
        setSummary(validated.summary);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed loading workspace');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void hydrateWorkspace(monthKey);
  }, [monthKey]);

  async function applyEntryUpdate(updatedEntry: RosterEntry, toastText: string) {
    if (!workspace) return;
    setBusy(true);
    try {
      const nextEntries = [...workspace.entries];
      const idx = nextEntries.findIndex(
        (e) =>
          e.work_date === updatedEntry.work_date &&
          e.employee_id === updatedEntry.employee_id
      );
      if (idx >= 0) nextEntries[idx] = updatedEntry;
      else nextEntries.push(updatedEntry);

      const validated = validateRoster(workspace, nextEntries, monthKey);
      await saveSingleRosterEntry(updatedEntry);
      await persistRosterSnapshot(workspace.roster.id, nextEntries, validated.conflicts);

      setWorkspace({
        ...workspace,
        entries: nextEntries,
        conflicts: validated.conflicts,
      });
      setSummary(validated.summary);
      setBannerMsg(toastText);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed saving edit');
    } finally {
      setBusy(false);
    }
  }

  async function handleAssignBackup(
    employeeId: string,
    dateStr: string,
    brandProcessId: string
  ) {
    if (!workspace) return;
    const emp = workspace.employees.find((e) => e.id === employeeId);
    const bp = workspace.brandProcesses.find((x) => x.id === brandProcessId);
    const brand = workspace.brands.find((b) => b.id === bp?.brand_id);
    const proc = workspace.processes.find((p) => p.id === bp?.process_id);

    await applyEntryUpdate(
      {
        roster_id: workspace.roster.id,
        work_date: dateStr,
        employee_id: employeeId,
        status: 'backup_cover',
        backup_for_brand_process_id: brandProcessId,
        is_manual_override: true,
        override_note: `Backup for ${brand?.name ?? 'Brand'} (${proc?.process_code ?? ''})`,
      },
      `Assigned ${emp?.full_name ?? 'Backup'} to cover ${brand?.name ?? 'Brand'} (${
        proc?.process_code ?? ''
      }) on ${dateStr}. Live conflicts recalculated.`
    );
  }

  /**
   * Requirement F Demo 1: Single-brand sole owner calls in sick on a required working day.
   */
  async function handleSimulateSoleOwnerSick() {
    if (!workspace) return;
    const ritika = workspace.employees.find((e) => e.emp_code === 'EMP15');
    if (!ritika) return;
    const targetDate = `${monthKey}-14`;
    const strideBp = workspace.brandProcesses.find((bp) => {
      const b = workspace.brands.find((x) => x.id === bp.brand_id);
      const p = workspace.processes.find((x) => x.id === bp.process_id);
      return b?.brand_code === 'STRIDE' && p?.process_code === 'CS';
    });

    await applyEntryUpdate(
      {
        roster_id: workspace.roster.id,
        work_date: targetDate,
        employee_id: ritika.id,
        status: 'sick_leave',
        backup_for_brand_process_id: null,
        is_manual_override: true,
        override_note: 'Simulated sudden sick leave',
      },
      `Simulated Change: Ritika Bose (sole owner of StrideUp Sneakers) marked Sick on ${targetDate}. Gap flagged below with ranked backup suggestions!`
    );

    setActiveView('brand');
    if (strideBp) {
      setFocusedGap({ dateStr: targetDate, brandProcessId: strideBp.id });
    }
  }

  /**
   * Requirement F Demo 2: 1 of 3 employees on UrbanFit takes sudden leave — evaluates
   * whether remaining 2 teammates sustain the 2-agent weekday minimum cleanly.
   */
  async function handleSimulateMultiAgentLeave() {
    if (!workspace) return;
    const shruti = workspace.employees.find((e) => e.emp_code === 'EMP29');
    if (!shruti) return;
    const targetDate = `${monthKey}-12`; // Tuesday

    // Ensure teammate status check
    const urbanFitCs = workspace.brandProcesses.find((bp) => {
      const b = workspace.brands.find((x) => x.id === bp.brand_id);
      const p = workspace.processes.find((x) => x.id === bp.process_id);
      return b?.brand_code === 'URBANFIT' && p?.process_code === 'CS';
    });

    await applyEntryUpdate(
      {
        roster_id: workspace.roster.id,
        work_date: targetDate,
        employee_id: shruti.id,
        status: 'planned_leave',
        backup_for_brand_process_id: null,
        is_manual_override: true,
        override_note: 'Simulated 1-of-3 team leave',
      },
      `Simulated Change: Shruti Mishra (1 of 3 UrbanFit CS agents) marked Leave on ${targetDate}. Check Brand View — remaining teammates' active count was re-evaluated automatically.`
    );

    setActiveView('brand');
    if (urbanFitCs) {
      setFocusedGap({ dateStr: targetDate, brandProcessId: urbanFitCs.id });
    }
  }

  async function handleTogglePublish() {
    if (!workspace || !summary) return;
    const nextStatus = workspace.roster.status === 'published' ? 'draft' : 'published';
    if (nextStatus === 'published' && summary.criticalConflictCount > 0) {
      setBannerMsg(
        `Cannot publish yet: ${summary.criticalConflictCount} critical coverage conflict(s) remain unresolved. Assign backups or resolve gaps first.`
      );
      return;
    }

    try {
      setBusy(true);
      await updateRosterStatus(workspace.roster.id, nextStatus);
      setWorkspace({
        ...workspace,
        roster: { ...workspace.roster, status: nextStatus },
      });
      setBannerMsg(
        nextStatus === 'published'
          ? `Roster for ${monthKey} published successfully!`
          : `Roster reverted to Draft for edits.`
      );
    } finally {
      setBusy(false);
    }
  }

  if (loading && !workspace) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center">
        <div className="text-center space-y-2">
          <RefreshCw className="w-6 h-6 animate-spin text-indigo-400 mx-auto" />
          <p className="text-sm text-slate-400">Loading Operations Roster Workspace...</p>
        </div>
      </div>
    );
  }

  if (error || !workspace || !summary) {
    return (
      <div className="min-h-screen bg-slate-950 text-rose-300 flex items-center justify-center p-6">
        <div className="max-w-lg rounded-xl border border-rose-800 bg-rose-950/40 p-6 space-y-2">
          <h2 className="font-semibold text-lg">Workspace Error</h2>
          <p className="text-sm">{error ?? 'Failed to initialize roster.'}</p>
        </div>
      </div>
    );
  }

  const navTabs: { id: ActiveView; label: string; icon: React.ReactNode }[] = [
    { id: 'company', label: 'Company-Wide', icon: <Building2 className="w-4 h-4" /> },
    { id: 'pod', label: 'Pod-Wise', icon: <Users className="w-4 h-4" /> },
    { id: 'brand', label: 'Brand-Wise SLA', icon: <Briefcase className="w-4 h-4" /> },
    { id: 'process', label: 'Process-Wise', icon: <Layers className="w-4 h-4" /> },
    { id: 'employee', label: 'Employee-Wise', icon: <User className="w-4 h-4" /> },
  ];

  // Count total active backup shifts
  const backupCount = workspace.entries.filter((e) => e.status === 'backup_cover').length;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                OpsPulse — Smart Roster Management
              </h1>
              <span
                className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold uppercase border ${
                  workspace.roster.status === 'published'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                }`}
              >
                {workspace.roster.status}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              {workspace.employees.length} Staff • {workspace.brands.length} D2C Brands •{' '}
              {workspace.pods.length} Pods • {workspace.processes.length} Core Processes
              {demoMode && " • Demo — changes saved in this browser only"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={monthKey}
              onChange={(e) => setMonthKey(e.target.value)}
              className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs sm:text-sm"
            />
            <button
              onClick={() => setShowAdmin(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs font-medium"
            >
              <Sliders className="w-3.5 h-3.5 text-indigo-400" />
              Manage Ops Data
            </button>
            <button
              onClick={() => exportRosterToCsv(workspace, monthKey)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 px-3 py-1.5 text-xs font-medium"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              Export CSV
            </button>
            <button
              onClick={() => void hydrateWorkspace(monthKey, true)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
              Auto-Generate
            </button>
            <button
              onClick={() => void handleTogglePublish()}
              disabled={busy}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold border transition ${
                summary.criticalConflictCount === 0
                  ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-500 text-white'
                  : 'bg-slate-900 border-rose-500/40 text-rose-300 hover:bg-rose-950/30'
              }`}
            >
              <Check className="w-3.5 h-3.5" />
              {workspace.roster.status === 'published' ? 'Unpublish' : 'Publish Roster'}
            </button>
          </div>
        </header>

        {/* Live Change-Handling Demo Strip (Requirement F) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-indigo-950/30 border border-indigo-500/30 px-4 py-2.5">
          <div className="flex items-center gap-2 text-xs text-indigo-200">
            <Zap className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>Test Live Change Handling:</strong> Simulate sudden availability changes
              post-generation and watch instant re-validation.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => void handleSimulateSoleOwnerSick()}
              disabled={busy}
              className="px-3 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-medium"
            >
              Scenario 1: Sole Brand Owner Sick (Jan 14)
            </button>
            <button
              onClick={() => void handleSimulateMultiAgentLeave()}
              disabled={busy}
              className="px-3 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-medium"
            >
              Scenario 2: 1 of 3 Team Agents Leave (Jan 12)
            </button>
          </div>
        </div>

        {/* Feedback Toast Banner */}
        {bannerMsg && (
          <div className="flex items-center justify-between rounded-xl bg-slate-900 border border-indigo-500/40 px-4 py-2.5 text-xs text-slate-100">
            <span>{bannerMsg}</span>
            <button
              onClick={() => setBannerMsg(null)}
              className="text-slate-400 hover:text-white ml-4"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 uppercase font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> Brand SLA Coverage
            </div>
            <div className="text-2xl font-bold text-emerald-400 mt-1">
              {summary.coverageRatePercent}%
            </div>
            <div className="text-[11px] text-slate-500">
              {summary.coveredBrandProcessDays} / {summary.totalRequiredBrandProcessDays} required
              process-days
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 uppercase font-medium">
              <ShieldAlert className="w-3.5 h-3.5 text-rose-400" /> Hard Blockers
            </div>
            <div className="text-2xl font-bold text-rose-400 mt-1">
              {summary.criticalConflictCount}
            </div>
            <div className="text-[11px] text-slate-500">
              Zero-coverage, understaffing & cascades
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 uppercase font-medium">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400" /> Soft Warnings
            </div>
            <div className="text-2xl font-bold text-amber-400 mt-1">{summary.warningCount}</div>
            <div className="text-[11px] text-slate-500">
              Weekly-off preference overrides / fatigue
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/80 border border-slate-800 p-3.5">
            <div className="flex items-center gap-1.5 text-[11px] text-slate-400 uppercase font-medium">
              <Users className="w-3.5 h-3.5 text-indigo-400" /> Backup Shifts Active
            </div>
            <div className="text-2xl font-bold text-indigo-300 mt-1">{backupCount}</div>
            <div className="text-[11px] text-slate-500">
              Floaters & Pod Leads covering SLA gaps
            </div>
          </div>
        </div>

        {/* 5-View Switcher */}
        <nav className="flex flex-wrap items-center gap-2 border-b border-slate-800 pb-3">
          {navTabs.map((t) => (
            <button
              key={t.id}
              onClick={() => setActiveView(t.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition ${
                activeView === t.id
                  ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-950/50'
                  : 'bg-slate-900 text-slate-400 hover:text-slate-100 border border-slate-800'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </nav>

        {/* Active View Content */}
        <main>
          {(activeView === 'company' || activeView === 'pod' || activeView === 'process') && (
            <RosterGridView
              mode={activeView}
              workspace={workspace}
              monthKey={monthKey}
              onSelectCell={(employee, dateStr, entry) =>
                setEditingCell({ employee, dateStr, entry })
              }
            />
          )}

          {activeView === 'brand' && (
            <BrandCoverageView
              workspace={workspace}
              monthKey={monthKey}
              onSelectGap={(dateStr, brandProcessId) =>
                setFocusedGap({ dateStr, brandProcessId })
              }
            />
          )}

          {activeView === 'employee' && (
            <EmployeeCalendarView
              workspace={workspace}
              monthKey={monthKey}
              onSelectCell={(employee, dateStr, entry) =>
                setEditingCell({ employee, dateStr, entry })
              }
            />
          )}
        </main>

        {/* Always-Accessible Live Conflict & Backup Resolution Panel */}
        <section className="pt-2">
          <ConflictPanel
            workspace={workspace}
            focusedTarget={focusedGap}
            onAssignBackup={handleAssignBackup}
          />
        </section>
      </div>

      {/* Click-to-Edit Cell Modal */}
      {editingCell && (
        <CellEditModal
          workspace={workspace}
          employee={editingCell.employee}
          dateStr={editingCell.dateStr}
          existingEntry={
            editingCell.entry ??
            workspace.entries.find(
              (e) =>
                entryKey(e.work_date, e.employee_id) ===
                entryKey(editingCell.dateStr, editingCell.employee.id)
            )
          }
          onClose={() => setEditingCell(null)}
          onSave={(updated) =>
            applyEntryUpdate(
              updated,
              `Updated ${editingCell.employee.full_name} on ${editingCell.dateStr} → ${updated.status.replace('_', ' ')}. Conflicts re-validated.`
            )
          }
        />
      )}

      {/* Zero-Code Ops Config Modal */}
      {showAdmin && (
        <AdminConfigModal
          workspace={workspace}
          onClose={() => setShowAdmin(false)}
          onDataChanged={async (autoRegen) => {
            await hydrateWorkspace(monthKey, Boolean(autoRegen));
          }}
        />
      )}
    </div>
  );
}