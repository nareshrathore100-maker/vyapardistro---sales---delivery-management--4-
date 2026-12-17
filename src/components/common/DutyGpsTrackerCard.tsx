import React, { useEffect, useRef, useState } from 'react';
import { MapPin, Navigation, ShieldCheck, AlertTriangle, Power, RefreshCw, Activity, Settings } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { EmployeeActivityType } from '../../types';
import {
  NativePermissionStatus,
  UnifiedGeoPosition,
  captureForegroundLocation,
  getPermissionSnapshot,
  isNativeAndroidApp,
  openDeviceAppSettings,
  startForegroundLocationWatch,
} from '../../services/androidPermissions';
import { PermissionRationaleModal } from './PermissionRationaleModal';

interface DutyGpsTrackerCardProps {
  onLocationUpdate?: (loc: { lat: number; lng: number; address: string } | null) => void;
  compact?: boolean;
}

export const DutyGpsTrackerCard: React.FC<DutyGpsTrackerCardProps> = ({
  onLocationUpdate,
  compact = false,
}) => {
  const { currentUser, companySettings, toggleDutyTracking, sendLocationPing, postEmployeeActivity, language } = useApp();
  const isHindi = language === 'hi';
  const [consentChecked, setConsentChecked] = useState<boolean>(Boolean(currentUser?.gpsConsentGiven));
  const [showConsentModal, setShowConsentModal] = useState(false);
  const [dutyBusy, setDutyBusy] = useState(false);
  const [pingBusy, setPingBusy] = useState(false);
  const [activityBusy, setActivityBusy] = useState<string | null>(null);
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsPermBlocked, setGpsPermBlocked] = useState(false);
  const [rationaleOpen, setRationaleOpen] = useState(false);
  const [rationaleStatus, setRationaleStatus] = useState<NativePermissionStatus>('prompt');
  const [pendingAction, setPendingAction] = useState<'MANUAL_PING' | 'TURN_DUTY_ON' | null>(null);
  const lastPingAtRef = useRef<number>(0);

  const dSet = companySettings.deliverySettings;
  const trackingAllowedByAdmin = dSet?.liveTrackingEnabled !== false;
  const startH = Number.isFinite(Number(dSet?.dutyStartHour)) ? Number(dSet?.dutyStartHour) : 7;
  const endH = Number.isFinite(Number(dSet?.dutyEndHour)) ? Number(dSet?.dutyEndHour) : 21;
  const isDutyOn = currentUser?.dutyStatus === 'ON';
  const hasConsent = Boolean(currentUser?.gpsConsentGiven || consentChecked);

  useEffect(() => {
    setConsentChecked(Boolean(currentUser?.gpsConsentGiven));
  }, [currentUser?.gpsConsentGiven]);

  const dispatchRealPing = (pos: UnifiedGeoPosition, force = false) => {
    const nowMs = Date.now();
    if (!force && nowMs - lastPingAtRef.current < 15000) return;
    const lat = pos.lat;
    const lng = pos.lng;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) return;
    lastPingAtRef.current = nowMs;
    const addr = `Live GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
    onLocationUpdate?.({ lat, lng, address: addr });
    void sendLocationPing({
      lat,
      lng,
      accuracy: Math.round(pos.accuracy || 0),
      address: addr,
    }).then((res) => {
      if (res.success) {
        setGpsError(null);
        setGpsPermBlocked(false);
        setGpsStatusMsg(
          `GPS synced at ${new Date().toLocaleTimeString('en-IN', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}`
        );
      } else {
        setGpsError(res.error || 'Could not sync GPS');
      }
    });
  };

  useEffect(() => {
    if (!trackingAllowedByAdmin || !isDutyOn || !currentUser?.gpsConsentGiven) return;

    const stopWatch = startForegroundLocationWatch(
      (pos) => dispatchRealPing(pos, false),
      (errMsg, permStatus) => {
        setGpsError(errMsg);
        setGpsPermBlocked(permStatus === 'permanently_denied');
      }
    );

    return () => {
      stopWatch();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackingAllowedByAdmin, isDutyOn, currentUser?.gpsConsentGiven]);

  const executeManualPing = async () => {
    setPingBusy(true);
    setGpsError(null);
    const res = await captureForegroundLocation({ timeoutMs: 10000, enableHighAccuracy: true });
    setPingBusy(false);
    if (res.ok && res.position) {
      setGpsPermBlocked(false);
      dispatchRealPing(res.position, true);
    } else {
      setGpsError(res.error || 'Location permission denied.');
      setGpsPermBlocked(res.permissionStatus === 'permanently_denied');
    }
  };

  const handleManualPing = async () => {
    const snap = await getPermissionSnapshot();
    if (snap.location !== 'granted') {
      setRationaleStatus(snap.location);
      setPendingAction('MANUAL_PING');
      setRationaleOpen(true);
      return;
    }
    await executeManualPing();
  };

  const executeToggleDuty = async (nextStatus: 'ON' | 'OFF', explicitConsent?: boolean) => {
    setDutyBusy(true);
    setGpsError(null);
    const res = await toggleDutyTracking({
      dutyStatus: nextStatus,
      consentGiven: explicitConsent ?? hasConsent,
    });
    setDutyBusy(false);
    if (!res.success) {
      setGpsError(res.error || 'Failed to update duty status');
      return;
    }
    setShowConsentModal(false);
    if (nextStatus === 'ON') {
      await executeManualPing();
    } else {
      setGpsPermBlocked(false);
      setGpsStatusMsg('Duty turned OFF. Live GPS sharing paused.');
    }
  };

  const handleToggleDuty = async (nextStatus: 'ON' | 'OFF', explicitConsent?: boolean) => {
    if (nextStatus === 'ON' && !(explicitConsent ?? hasConsent)) {
      setShowConsentModal(true);
      return;
    }
    if (nextStatus === 'ON') {
      const snap = await getPermissionSnapshot();
      if (snap.location !== 'granted') {
        setShowConsentModal(false);
        setRationaleStatus(snap.location);
        setPendingAction('TURN_DUTY_ON');
        setRationaleOpen(true);
        return;
      }
    }
    await executeToggleDuty(nextStatus, explicitConsent);
  };

  const handleQuickActivity = async (activityType: EmployeeActivityType, label: string) => {
    setActivityBusy(activityType);
    setGpsError(null);
    const res = await postEmployeeActivity({
      activityType,
      lat: currentUser?.currentLocation?.lat,
      lng: currentUser?.currentLocation?.lng,
      address: currentUser?.currentLocation?.address,
      remarks: `${label} logged via Field Duty Bar`,
    });
    setActivityBusy(null);
    if (res.success) {
      setGpsStatusMsg(`Activity recorded: ${label}`);
    } else {
      setGpsError(res.error || 'Could not log activity');
    }
  };

  const quickButtons: Array<{ type: EmployeeActivityType; label: string }> =
    currentUser?.role === 'DELIVERY_BOY'
      ? [
          { type: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
          { type: 'REACHED_SHOP', label: 'Reached Shop' },
          { type: 'RETURN_TO_WAREHOUSE', label: 'Return to Warehouse' },
        ]
      : [
          { type: 'ON_THE_WAY', label: 'On the Way' },
          { type: 'REACHED_SHOP', label: 'Reached Shop' },
          { type: 'BREAK_STARTED', label: 'Break Started' },
        ];

  if (!trackingAllowedByAdmin) {
    return (
      <div className="mi-card p-3 flex items-center justify-between gap-2 text-xs text-[var(--erp-muted)]">
        <span className="flex items-center gap-1.5">
          <MapPin className="w-4 h-4" />
          Live GPS Tracking is disabled by Admin Settings.
        </span>
      </div>
    );
  }

  return (
    <>
      <div className={`mi-card ${compact ? 'p-3' : 'p-4'} flex flex-wrap items-center justify-between gap-3 text-xs`}>
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg font-bold ${
                isDutyOn
                  ? 'bg-emerald-500/15 text-[#21966F] dark:text-[#28B184] border border-emerald-500/30'
                  : 'bg-slate-500/15 text-[var(--erp-muted)] border border-[var(--erp-border)]'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              Duty: {isDutyOn ? 'ON' : 'OFF'}
            </span>
            {currentUser?.gpsConsentGiven ? (
              <span className="text-[11px] font-semibold text-[#13A89E] inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" /> GPS Consent Active
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-[#C89B4D]">GPS Consent Pending</span>
            )}
            <span className="text-[11px] text-[var(--erp-muted)] font-mono">
              Hours: {startH}:00 - {endH}:00 IST
            </span>
            {currentUser?.lastActivityType && (
              <span className="px-2 py-0.5 rounded-lg bg-[#13A89E]/12 text-[#13A89E] font-bold inline-flex items-center gap-1">
                <Activity className="w-3 h-3" />
                {currentUser.lastActivityType.replace(/_/g, ' ')}
              </span>
            )}
          </div>
          {currentUser?.currentLocation && (
            <div className="text-[11px] font-mono text-[var(--erp-muted)] truncate">
              Last GPS: {currentUser.currentLocation.lat.toFixed(5)}, {currentUser.currentLocation.lng.toFixed(5)} ·{' '}
              {new Date(currentUser.currentLocation.updatedAt).toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </div>
          )}
          {gpsStatusMsg && <div className="text-[11px] text-[#21966F] font-semibold">{gpsStatusMsg}</div>}
          {gpsError && (
            <div className="text-[11px] text-[#D95757] font-semibold flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{gpsError}</span>
              </span>
              {gpsPermBlocked && isNativeAndroidApp() && (
                <button
                  type="button"
                  onClick={() => void openDeviceAppSettings('app')}
                  className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Settings className="w-3 h-3" />
                  {isHindi ? 'फोन सेटिंग्स खोलें' : 'Open Phone Settings'}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDutyOn &&
            quickButtons.map((btn) => (
              <button
                key={btn.type}
                type="button"
                disabled={activityBusy !== null}
                onClick={() => void handleQuickActivity(btn.type, btn.label)}
                className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition disabled:opacity-50 ${
                  currentUser?.lastActivityType === btn.type
                    ? 'bg-[#142B3B] text-white border-[#142B3B]'
                    : 'bg-[var(--erp-surface-2)] text-[var(--erp-text)] border-[var(--erp-border)] hover:border-[#13A89E]'
                }`}
              >
                {activityBusy === btn.type ? 'Saving...' : btn.label}
              </button>
            ))}
          {isDutyOn && (
            <button
              type="button"
              disabled={pingBusy}
              onClick={() => void handleManualPing()}
              className="mi-btn-outline px-3 py-2 text-xs inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${pingBusy ? 'animate-spin' : ''}`} />
              <span>{pingBusy ? 'Locating...' : 'Sync GPS'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={dutyBusy}
            onClick={() => void handleToggleDuty(isDutyOn ? 'OFF' : 'ON')}
            className={`px-4 py-2 rounded-xl font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${
              isDutyOn
                ? 'bg-rose-500/15 text-[#D95757] border border-rose-500/35 hover:bg-rose-500/25'
                : 'bg-[#13A89E] hover:bg-[#0F9188] text-white'
            }`}
          >
            <Navigation className="w-3.5 h-3.5" />
            <span>{dutyBusy ? 'Updating...' : isDutyOn ? 'Turn Duty OFF' : 'Turn Duty ON & Share GPS'}</span>
          </button>
        </div>
      </div>

      {showConsentModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0C1B26]/80 backdrop-blur-[2px] p-4">
          <div className="w-full max-w-md mi-card p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2 text-sm font-black text-[var(--erp-text)]">
              <ShieldCheck className="w-5 h-5 text-[#13A89E]" />
              <span>Live Field Location Consent</span>
            </div>
            <p className="text-[var(--erp-muted)] leading-relaxed">
              Your live foreground GPS coordinates are recorded <strong>ONLY while your Duty is ON</strong> during permitted working hours (
              <span className="font-mono font-bold">{startH}:00 – {endH}:00 IST</span>) for field visit verification, delivery tracking, and route optimization. Tracking stops automatically whenever you turn Duty OFF.
            </p>
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] cursor-pointer font-semibold text-[var(--erp-text)]">
              <input
                type="checkbox"
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5"
              />
              <span>I consent to share my real device foreground GPS location while Duty is ON during working hours.</span>
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowConsentModal(false)}
                className="mi-btn-outline px-4 py-2 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!consentChecked || dutyBusy}
                onClick={() => void handleToggleDuty('ON', true)}
                className="mi-btn-primary px-4 py-2 text-xs disabled:opacity-45"
              >
                Agree &amp; Turn Duty ON
              </button>
            </div>
          </div>
        </div>
      )}

      <PermissionRationaleModal
        isOpen={rationaleOpen}
        permission="location"
        status={rationaleStatus}
        featureTitleEn="Allow Foreground Location for On-Duty Tracking"
        featureTitleHi="ऑन-ड्यूटी GPS के लिए लोकेशन अनुमति दें"
        reasonEn={`Your GPS is shared strictly while Duty is ON (${startH}:00–${endH}:00 IST) for shop visit and delivery verification. Turning Duty OFF stops location sharing immediately.`}
        reasonHi={`आपका GPS केवल ड्यूटी ON रहने (${startH}:00–${endH}:00 IST) पर दुकान विज़िट और डिलीवरी सत्यापन के लिए साझा होता है। ड्यूटी बंद करते ही यह रुक जाता है।`}
        onGranted={() => {
          const act = pendingAction;
          setRationaleOpen(false);
          setPendingAction(null);
          if (act === 'TURN_DUTY_ON') {
            void executeToggleDuty('ON', true);
          } else {
            void executeManualPing();
          }
        }}
        onDismiss={() => {
          setRationaleOpen(false);
          setPendingAction(null);
        }}
      />
    </>
  );
};
