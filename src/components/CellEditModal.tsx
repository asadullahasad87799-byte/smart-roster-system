import { useState } from 'react';
import { X } from 'lucide-react';
import type { Employee, EntryStatus, RosterEntry, WorkspaceData } from '../types/roster';
import { STATUS_META } from './statusConfig';

interface CellEditModalProps {
  workspace: WorkspaceData;
  employee: Employee;
  dateStr: string;
  existingEntry: RosterEntry | undefined;
  onClose: () => void;
  onSave: (updated: RosterEntry) => Promise<void>;
}

export function CellEditModal({
  workspace,
  employee,
  dateStr,
  existingEntry,
  onClose,
  onSave,
}: CellEditModalProps) {
  const [status, setStatus] = useState<EntryStatus>(existingEntry?.status ?? 'working');
  const [backupBpId, setBackupBpId] = useState<string>(
    existingEntry?.backup_for_brand_process_id ?? workspace.brandProcesses[0]?.id ?? ''
  );
  const [note, setNote] = useState<string>(existingEntry?.override_note ?? '');
  const [saving, setSaving] = useState(false);

  const brandMap = new Map(workspace.brands.map((b) => [b.id, b.name]));
  const procMap = new Map(workspace.processes.map((p) => [p.id, p.process_code]));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      setSaving(true);
      await onSave({
        roster_id: workspace.roster.id,
        work_date: dateStr,
        employee_id: employee.id,
        status,
        backup_for_brand_process_id: status === 'backup_cover' ? backupBpId || null : null,
        is_manual_override: true,
        override_note: note.trim() || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl bg-slate-900 border border-slate-700 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h3 className="font-semibold text-slate-100">Edit Schedule Entry</h3>
            <p className="text-xs text-slate-400">
              {employee.full_name} ({employee.emp_code}) • {dateStr}
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-2">
              Day Status
            </label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(STATUS_META) as EntryStatus[]).map((st) => (
                <button
                  type="button"
                  key={st}
                  onClick={() => setStatus(st)}
                  className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition ${
                    status === st
                      ? 'border-indigo-400 bg-indigo-600/25 text-white'
                      : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                  }`}
                >
                  <span className="font-bold mr-1.5">{STATUS_META[st].short}</span>
                  {STATUS_META[st].label}
                </button>
              ))}
            </div>
          </div>

          {status === 'backup_cover' && (
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Covering Which Brand Process?
              </label>
              <select
                value={backupBpId}
                onChange={(e) => setBackupBpId(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
              >
                {workspace.brandProcesses.map((bp) => (
                  <option key={bp.id} value={bp.id}>
                    {brandMap.get(bp.brand_id) ?? 'Brand'} — {procMap.get(bp.process_id) ?? ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Manager Note (Optional)
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Approved emergency swap with Kabir"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-50"
            >
              {saving ? 'Validating & Saving...' : 'Save & Re-validate'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}