import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Search,
  Send,
  X,
} from 'lucide-react';
import { erpApiFetch } from '../../utils/erpApi';
import type { SalesmanPortalBeatPayload } from '../common/beatSystemTypes';

interface SalesmanBeatChangeRequestModalProps {
  portal: SalesmanPortalBeatPayload;
  isHi?: boolean;
  onClose: () => void;
  onSubmitted: () => Promise<void> | void;
  onNotify: (text: string, type?: 'ok' | 'err') => void;
}

type ChangeRequestType = 'NEW_BEAT' | 'ADD_VILLAGES' | 'REMOVE_VILLAGES' | 'CHANGE_BEAT';

export const SalesmanBeatChangeRequestModal: React.FC<SalesmanBeatChangeRequestModalProps> = ({
  portal,
  isHi = false,
  onClose,
  onSubmitted,
  onNotify,
}) => {
  const [requestType, setRequestType] = useState<ChangeRequestType>('NEW_BEAT');
  const [selectedBeatIds, setSelectedBeatIds] = useState<string[]>([]);
  const [selectedVillageIds, setSelectedVillageIds] = useState<string[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentBeatIdSet = useMemo(
    () => new Set(portal.assignedBeats.map((b) => b.id)),
    [portal.assignedBeats]
  );
  const currentVillageIdSet = useMemo(
    () => new Set(portal.assignedVillages.map((v) => v.id)),
    [portal.assignedVillages]
  );

  const selectableBeats = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return portal.availableBeats.filter((b) => {
      if (requestType === 'NEW_BEAT' && currentBeatIdSet.has(b.id)) return false;
      if (!q) return true;
      return `${b.name} ${b.beatCode} ${b.villageNames.join(' ')}`.toLowerCase().includes(q);
    });
  }, [portal.availableBeats, currentBeatIdSet, requestType, searchTerm]);

  const selectableVillages = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const source =
      requestType === 'REMOVE_VILLAGES'
        ? portal.assignedVillages.map((v) => ({
            id: v.id,
            name: v.name,
            pincode: v.pincode,
            district: v.district,
          }))
        : portal.availableVillages.filter((v) => !currentVillageIdSet.has(v.id));
    if (!q) return source;
    return source.filter((v) => `${v.name} ${v.pincode} ${v.district}`.toLowerCase().includes(q));
  }, [portal.assignedVillages, portal.availableVillages, currentVillageIdSet, requestType, searchTerm]);

  const toggleBeat = (id: string) => {
    setSelectedBeatIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleVillage = (id: string) => {
    setSelectedVillageIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if ((requestType === 'NEW_BEAT' || requestType === 'CHANGE_BEAT') && selectedBeatIds.length === 0) {
      setErrorMsg(
        isHi
          ? 'कृपया कम से कम एक बीट चुनें।'
          : 'Please select at least one Beat for this request.'
      );
      return;
    }
    if (
      (requestType === 'ADD_VILLAGES' || requestType === 'REMOVE_VILLAGES') &&
      selectedVillageIds.length === 0
    ) {
      setErrorMsg(
        isHi
          ? 'कृपया कम से कम एक गाँव चुनें।'
          : 'Please select at least one Village from Village Master.'
      );
      return;
    }
    if (reason.trim().length < 5) {
      setErrorMsg(
        isHi
          ? 'कृपया कम से कम 5 अक्षरों का स्पष्ट कारण लिखें।'
          : 'Please enter a clear reason (at least 5 characters).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        requestType,
        requestedBeatIds:
          requestType === 'NEW_BEAT' || requestType === 'CHANGE_BEAT' ? selectedBeatIds : [],
        newVillageIds:
          requestType === 'ADD_VILLAGES' || requestType === 'REMOVE_VILLAGES'
            ? selectedVillageIds
            : [],
        reason: reason.trim(),
      };
      await erpApiFetch('/api/beat-system/change-requests', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setSubmitting(false);
      setSelectedBeatIds([]);
      setSelectedVillageIds([]);
      setReason('');
      await onSubmitted();
      onNotify(
        isHi
          ? 'बीट परिवर्तन अनुरोध भेज दिया गया है। बिलर की स्वीकृति के बाद ही लागू होगा।'
          : 'Beat change request submitted (Pending Biller approval — not active until approved).',
        'ok'
      );
    } catch (err) {
      setSubmitting(false);
      setErrorMsg(err instanceof Error ? err.message : 'Network error submitting request.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-[#0B1F3A] text-white">
          <div>
            <h3 className="text-base font-bold">
              {isHi ? 'बीट / गाँव परिवर्तन अनुरोध' : 'Beat / Village Change Request'}
            </h3>
            <p className="text-xs text-slate-300 mt-0.5">
              {isHi
                ? 'अनुरोध बिलर या एडमिन द्वारा स्वीकृत होने के बाद ही सक्रिय होगा।'
                : 'Requests remain Pending until explicitly approved by Biller or Admin.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/10 text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {/* Current Assigned Beats & Villages Snapshot */}
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 space-y-2">
            <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
              {isHi ? 'वर्तमान आवंटित बीट व गाँव' : 'Your Currently Assigned Beats & Villages'}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <strong>{isHi ? 'बीट' : 'Beats'}:</strong>{' '}
              {portal.assignedBeats.length > 0
                ? portal.assignedBeats.map((b) => `${b.name} (${b.beatCode})`).join(', ')
                : isHi
                ? 'कोई बीट आवंटित नहीं'
                : 'No active beat assigned'}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <strong>
                {isHi ? 'गाँव' : 'Villages'} ({portal.assignedVillages.length}):
              </strong>{' '}
              {portal.assignedVillages.length > 0
                ? portal.assignedVillages.map((v) => v.name).join(', ')
                : '—'}
            </div>
          </div>

          {/* Request Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
                {isHi ? 'अनुरोध का प्रकार चुनें' : 'Select Request Type'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    ['NEW_BEAT', isHi ? 'नई बीट जोड़ें' : 'Request New Beat'],
                    ['ADD_VILLAGES', isHi ? 'गाँव जोड़ें' : 'Add Villages'],
                    ['REMOVE_VILLAGES', isHi ? 'गाँव हटाएं' : 'Remove Villages'],
                    ['CHANGE_BEAT', isHi ? 'बीट बदलें' : 'Change Beat'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setRequestType(key);
                      setSelectedBeatIds([]);
                      setSelectedVillageIds([]);
                      setSearchTerm('');
                      setErrorMsg(null);
                    }}
                    className={`min-h-[40px] px-2.5 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                      requestType === key
                        ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                        : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Searchable Selector */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {requestType === 'NEW_BEAT' || requestType === 'CHANGE_BEAT'
                    ? isHi
                      ? `बीट चुनें (${selectedBeatIds.length} चयनित)`
                      : `Select Beats (${selectedBeatIds.length} selected)`
                    : isHi
                    ? `गाँव चुनें (${selectedVillageIds.length} चयनित)`
                    : `Select Villages from Village Master (${selectedVillageIds.length} selected)`}
                </label>
              </div>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={
                    requestType === 'NEW_BEAT' || requestType === 'CHANGE_BEAT'
                      ? isHi
                        ? 'बीट का नाम या कोड खोजें...'
                        : 'Search beat name, code, or village...'
                      : isHi
                      ? 'गाँव का नाम, पिनकोड या जिला खोजें...'
                      : 'Search village name, PIN code, or district...'
                  }
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>

              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800">
                {(requestType === 'NEW_BEAT' || requestType === 'CHANGE_BEAT') ? (
                  selectableBeats.length === 0 ? (
                    <div className="p-4 text-xs text-slate-500 text-center">
                      {isHi ? 'कोई उपलब्ध बीट नहीं मिली।' : 'No matching available beats.'}
                    </div>
                  ) : (
                    selectableBeats.map((b) => {
                      const checked = selectedBeatIds.includes(b.id);
                      return (
                        <label
                          key={b.id}
                          className={`flex items-start gap-2.5 p-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                            checked ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleBeat(b.id)}
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-slate-900 dark:text-white">
                              {b.name}{' '}
                              <span className="font-mono text-[11px] text-slate-500">
                                ({b.beatCode})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {b.villageCount} villages · {b.scheduleSummary}
                            </div>
                          </div>
                        </label>
                      );
                    })
                  )
                ) : selectableVillages.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    {isHi ? 'कोई गाँव उपलब्ध नहीं है।' : 'No matching villages available.'}
                  </div>
                ) : (
                  selectableVillages.map((v) => {
                    const checked = selectedVillageIds.includes(v.id);
                    return (
                      <label
                        key={v.id}
                        className={`flex items-center gap-2.5 p-2.5 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                          checked ? 'bg-blue-50/70 dark:bg-blue-950/30' : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleVillage(v.id)}
                          className="rounded border-slate-300"
                        />
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-semibold text-slate-900 dark:text-white">{v.name}</span>
                        <span className="text-[11px] text-slate-500">
                          {v.pincode ? `PIN ${v.pincode}` : ''} {v.district ? `· ${v.district}` : ''}
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>

            {/* Mandatory Reason */}
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
                {isHi ? 'अनुरोध का कारण (अनिवार्य) *' : 'Reason for Change Request (Required) *'}
              </label>
              <textarea
                rows={3}
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  isHi
                    ? 'उदाहरण: इस रूट के नजदीक नए दुकानदार जुड़े हैं, कृपया यह बीट/गाँव आवंटित करें।'
                    : 'Explain why this beat or village change is needed...'
                }
                className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
              >
                {isHi ? 'बंद करें' : 'Close'}
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[40px] px-4 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>
                  {submitting
                    ? isHi
                      ? 'भेजा जा रहा है...'
                      : 'Submitting...'
                    : isHi
                    ? 'अनुरोध भेजें'
                    : 'Submit for Biller Approval'}
                </span>
              </button>
            </div>
          </form>

          {/* Past / Pending Requests Status Tracker */}
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {isHi
                ? `मेरे बीट परिवर्तन अनुरोध (${portal.changeRequests.length})`
                : `My Beat Change Requests (${portal.changeRequests.length})`}
            </h4>
            {portal.changeRequests.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isHi ? 'अभी तक कोई अनुरोध नहीं भेजा गया है।' : 'No beat change requests submitted yet.'}
              </p>
            ) : (
              <div className="space-y-2">
                {portal.changeRequests.map((req) => (
                  <div
                    key={req.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 text-xs space-y-1 bg-white dark:bg-slate-800/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                        {req.requestNumber} · {req.requestType.replace(/_/g, ' ')}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          req.status === 'APPROVED'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : req.status === 'REJECTED'
                            ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                            : req.status === 'CLARIFICATION_REQUIRED'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                        }`}
                      >
                        {req.status === 'PENDING' && <Clock className="w-3 h-3 inline mr-1" />}
                        {req.status === 'APPROVED' && <CheckCircle2 className="w-3 h-3 inline mr-1" />}
                        {req.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    {req.requestedBeatNames.length > 0 && (
                      <div className="text-slate-600 dark:text-slate-300">
                        <strong>Requested Beats:</strong> {req.requestedBeatNames.join(', ')}
                      </div>
                    )}
                    {req.newVillageNames.length > 0 && (
                      <div className="text-slate-600 dark:text-slate-300">
                        <strong>Villages:</strong> {req.newVillageNames.join(', ')}
                      </div>
                    )}
                    <div className="text-slate-500 dark:text-slate-400">Reason: {req.reason}</div>
                    {req.reviewNote && (
                      <div className="text-slate-700 dark:text-slate-200 font-medium pt-1 border-t border-slate-100 dark:border-slate-700">
                        Biller Note ({req.reviewedByName || 'Reviewer'}): {req.reviewNote}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
