import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cloud,
  Copy,
  History,
  Loader2,
  RotateCcw,
  Smartphone,
  X,
} from 'lucide-react';
import type { DocumentRevision, SyncConflict } from '../types';
import { getRevisionsForDocument } from '../lib/localDb';
import { computeExcerpt, formatRelativeDate } from '../lib/sanitize';

interface ConflictResolutionModalProps {
  conflicts: SyncConflict[];
  initialTab?: 'conflicts' | 'history';
  activeDocId?: string | null;
  activeDocTitle?: string;
  onResolveConflict: (
    conflict: SyncConflict,
    choice: 'local' | 'remote' | 'both',
  ) => Promise<void>;
  onRestoreRevision: (revision: DocumentRevision) => Promise<void>;
  onClose: () => void;
}

function sourceLabel(source: DocumentRevision['source']): string {
  switch (source) {
    case 'conflict-local':
      return 'Conflict · This Device';
    case 'conflict-drive':
      return 'Conflict · Google Drive';
    case 'drive':
      return 'Downloaded from Drive';
    default:
      return 'Saved on Device';
  }
}

export function ConflictResolutionModal({
  conflicts,
  initialTab = 'conflicts',
  activeDocId,
  activeDocTitle,
  onResolveConflict,
  onRestoreRevision,
  onClose,
}: ConflictResolutionModalProps) {
  const [tab, setTab] = useState<'conflicts' | 'history'>(
    initialTab === 'history' || conflicts.length === 0 ? 'history' : 'conflicts',
  );
  const [revisions, setRevisions] = useState<DocumentRevision[]>([]);
  const [loadingRevs, setLoadingRevs] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!activeDocId) {
      setRevisions([]);
      return;
    }
    let cancelled = false;
    setLoadingRevs(true);
    void getRevisionsForDocument(activeDocId)
      .then((list) => {
        if (!cancelled) setRevisions(list);
      })
      .finally(() => {
        if (!cancelled) setLoadingRevs(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeDocId]);

  const handleResolve = async (
    conflict: SyncConflict,
    choice: 'local' | 'remote' | 'both',
  ) => {
    setBusyId(conflict.id);
    setFeedback(null);
    try {
      await onResolveConflict(conflict, choice);
      setFeedback(
        choice === 'both'
          ? 'Saved both copies safely.'
          : choice === 'local'
            ? 'Kept this device version (queued to sync).'
            : 'Applied Google Drive version (local copy saved in History).',
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not resolve conflict.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (rev: DocumentRevision) => {
    setBusyId(rev.id);
    setFeedback(null);
    try {
      await onRestoreRevision(rev);
      setFeedback('Restored version into your document.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not restore version.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Sync Conflicts and Version History"
        className="w-full max-w-2xl max-h-[90vh] bg-white rounded-2xl shadow-xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle className="w-4.5 h-4.5 text-[#C28A20] shrink-0" />
            <h2 className="text-base font-bold text-[#131C2B] truncate">
              {tab === 'conflicts' ? 'Sync Conflicts' : 'Version History'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 flex items-center gap-2 border-b border-slate-100">
          <button
            type="button"
            onClick={() => setTab('conflicts')}
            className={`pb-2.5 px-1 text-xs font-semibold border-b-2 transition-colors ${
              tab === 'conflicts'
                ? 'border-[#1A2538] text-[#131C2B]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            Conflicts ({conflicts.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('history')}
            className={`pb-2.5 px-1 text-xs font-semibold border-b-2 transition-colors inline-flex items-center gap-1.5 ${
              tab === 'history'
                ? 'border-[#1A2538] text-[#131C2B]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>History {activeDocTitle ? `· ${activeDocTitle.slice(0, 20)}` : ''}</span>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto thin-scroll p-5 space-y-4">
          {feedback && (
            <div className="text-xs font-medium text-[#131C2B] bg-[#FBF3DF] border border-[#E8B85A]/50 rounded-xl px-3.5 py-2.5">
              {feedback}
            </div>
          )}

          {tab === 'conflicts' ? (
            conflicts.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Check className="w-7 h-7 text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold text-[#131C2B]">No conflicts</p>
                <p className="text-xs text-slate-500">
                  All your documents are clean and synced without conflicting edits.
                </p>
              </div>
            ) : (
              conflicts.map((conflict) => {
                const isBusy = busyId === conflict.id;
                return (
                  <div
                    key={conflict.id}
                    className="rounded-xl border border-amber-200 bg-amber-50/35 p-4 space-y-3"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#131C2B]">{conflict.title}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Modified on both this device and Google Drive. Choose which version to keep.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#131C2B] inline-flex items-center gap-1">
                            <Smartphone className="w-3.5 h-3.5 text-[#C28A20]" />
                            This Device
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatRelativeDate(new Date(conflict.localVersion.updatedAtMs))}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-800 truncate">
                          {conflict.localVersion.title}
                        </p>
                        <p className="text-[11px] text-slate-500 line-clamp-3 leading-relaxed">
                          {computeExcerpt(conflict.localVersion.contentHtml) || '(Empty document)'}
                        </p>
                      </div>

                      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#131C2B] inline-flex items-center gap-1">
                            <Cloud className="w-3.5 h-3.5 text-[#1D5FA7]" />
                            Google Drive
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {formatRelativeDate(new Date(conflict.remoteVersion.updatedAtMs))}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-800 truncate">
                          {conflict.remoteVersion.title}
                        </p>
                        <p className="text-[11px] text-slate-500 line-clamp-3 leading-relaxed">
                          {computeExcerpt(conflict.remoteVersion.contentHtml) || '(Empty document)'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResolve(conflict, 'local')}
                        className="h-8.5 px-3 rounded-lg bg-[#1A2538] hover:bg-[#23324A] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        {isBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>Keep This Device</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResolve(conflict, 'remote')}
                        className="h-8.5 px-3 rounded-lg border border-[#1D5FA7]/35 bg-[#EBF2FA] hover:bg-[#DCE8F6] text-[#1D5FA7] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <span>Keep Google Drive</span>
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleResolve(conflict, 'both')}
                        className="h-8.5 px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Keep Both Copies</span>
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : !activeDocId ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Open a document first to inspect or restore its saved version history.
            </div>
          ) : loadingRevs ? (
            <div className="py-10 flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-slate-400" />
            </div>
          ) : revisions.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No previous versions saved yet for this document.
            </div>
          ) : (
            <div className="space-y-2.5">
              {revisions.map((rev) => (
                <div
                  key={rev.id}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-semibold text-[#131C2B]">
                        {sourceLabel(rev.source)}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {new Date(rev.savedAtMs).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-slate-800 truncate">{rev.title}</p>
                    <p className="text-[11px] text-slate-500 line-clamp-2">
                      {computeExcerpt(rev.contentHtml) || '(Empty document)'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === rev.id}
                    onClick={() => void handleRestore(rev)}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-[#131C2B] inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                  >
                    {busyId === rev.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RotateCcw className="w-3.5 h-3.5" />
                    )}
                    <span>Restore</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-100 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-lg bg-[#1A2538] hover:bg-[#23324A] text-white text-xs font-semibold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
