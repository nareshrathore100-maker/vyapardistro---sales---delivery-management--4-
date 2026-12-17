import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  FolderOpen,
  MapPin,
  Bell,
  Phone,
  Mic,
  ShieldCheck,
  RefreshCw,
  Settings,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  HelpCircle,
  Lock,
  Smartphone,
  BellRing,
  X,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  ANDROID_MANIFEST_DECLARATIONS,
  EXPLICITLY_EXCLUDED_PERMISSIONS,
  NativePermissionStatus,
  PermissionSnapshot,
  RolePermissionDescriptor,
  RuntimePermissionKey,
  deliverDeviceNotification,
  getPermissionSnapshot,
  getRolePermissionDescriptors,
  openDeviceAppSettings,
  requestRuntimePermission,
  subscribePermissionResumeSync,
} from '../../services/androidPermissions';

interface AppPermissionsPrivacyPanelProps {
  /** When true, renders inside a responsive modal dialog accessible from any role's Settings menu */
  asModal?: boolean;
  isOpen?: boolean;
  onClose?: () => void;
}

const PERMISSION_ICONS: Record<RuntimePermissionKey, React.ComponentType<{ className?: string }>> = {
  camera: Camera,
  photosAndFiles: FolderOpen,
  location: MapPin,
  notifications: Bell,
  dialer: Phone,
  microphone: Mic,
};

function renderStatusBadge(
  status: NativePermissionStatus,
  necessity: RolePermissionDescriptor['necessity'],
  isHindi: boolean
) {
  if (necessity === 'PICKER_NO_PERMISSION') {
    return {
      label: isHindi ? 'आवश्यक नहीं (Photo Picker / SAF)' : 'Not Required (Photo Picker / SAF)',
      tone: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/30',
      Icon: ShieldCheck,
    };
  }
  if (necessity === 'SYSTEM_INTENT') {
    return {
      label: isHindi ? 'आवश्यक नहीं (ACTION_DIAL)' : 'Not Required (Normal Dialer)',
      tone: 'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/30',
      Icon: ShieldCheck,
    };
  }
  if (status === 'not_required' || necessity === 'NOT_REQUIRED') {
    return {
      label: isHindi ? 'आवश्यक नहीं (Not Required)' : 'Not Required',
      tone: 'bg-slate-500/12 text-[var(--erp-muted)] border-[var(--erp-border)]',
      Icon: Lock,
    };
  }
  if (status === 'granted') {
    return {
      label: isHindi ? 'अनुमति प्राप्त (Allowed)' : 'Allowed',
      tone: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35',
      Icon: CheckCircle2,
    };
  }
  if (status === 'permanently_denied') {
    return {
      label: isHindi ? 'ब्लॉक (Denied in Settings)' : 'Denied (Enable in Settings)',
      tone: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35',
      Icon: XCircle,
    };
  }
  if (status === 'denied') {
    return {
      label: isHindi ? 'अस्वीकृत (Denied)' : 'Denied',
      tone: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35',
      Icon: AlertTriangle,
    };
  }
  if (status === 'unsupported') {
    return {
      label: isHindi ? 'इस डिवाइस पर उपलब्ध नहीं' : 'Unavailable on Device',
      tone: 'bg-slate-500/12 text-[var(--erp-muted)] border-[var(--erp-border)]',
      Icon: HelpCircle,
    };
  }
  return {
    label: isHindi ? 'चालू नहीं (Not Yet Requested)' : 'Not Allowed Yet',
    tone: 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/30',
    Icon: HelpCircle,
  };
}

export const AppPermissionsPrivacyPanel: React.FC<AppPermissionsPrivacyPanelProps> = ({
  asModal = false,
  isOpen = true,
  onClose,
}) => {
  const { currentUser, language } = useApp();
  const isHindi = language === 'hi';

  const [snapshot, setSnapshot] = useState<PermissionSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<RuntimePermissionKey | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn' | 'info'; text: string } | null>(null);
  const [showManifestDetails, setShowManifestDetails] = useState(false);

  const refreshPermissions = useCallback(async () => {
    setLoading(true);
    try {
      const snap = await getPermissionSnapshot();
      setSnapshot(snap);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (asModal && !isOpen) return;
    void refreshPermissions();
    const unsub = subscribePermissionResumeSync(() => {
      void refreshPermissions();
    });
    return unsub;
  }, [asModal, isOpen, refreshPermissions]);

  if (asModal && !isOpen) return null;

  const descriptors = getRolePermissionDescriptors(currentUser?.role);

  const handleRequestPermission = async (key: 'camera' | 'location' | 'notifications') => {
    setBusyKey(key);
    setFeedback(null);
    try {
      const res = await requestRuntimePermission(key);
      setSnapshot(res.snapshot);
      if (res.status === 'granted') {
        setFeedback({
          tone: 'ok',
          text: isHindi
            ? 'अनुमति आधिकारिक सिस्टम डायलॉग से सफलतापूर्वक प्राप्त हो गई।'
            : 'Permission granted via the official device permission dialog.',
        });
      } else if (res.status === 'permanently_denied') {
        setFeedback({
          tone: 'warn',
          text: res.snapshot.isNativeAndroid
            ? isHindi
              ? 'अनुमति स्थायी रूप से अस्वीकृत है। कृपया "फोन सेटिंग्स खोलें" → Permissions → Allow चुनें।'
              : 'Permission is permanently denied on Android. Tap "Open Phone Settings" → Permissions → Allow.'
            : isHindi
            ? 'ब्राउज़र ने इस अनुमति को ब्लॉक किया है। एड्रेस बार के लॉक (Site Settings) आइकन से Allow चुनें और Refresh दबाएँ।'
            : 'This permission is blocked in your browser. Allow it from the address bar Lock / Site Settings icon, then tap Refresh.',
        });
      } else {
        setFeedback({
          tone: 'info',
          text: isHindi
            ? 'अनुमति नहीं दी गई। ऐप के अन्य सभी कार्य सामान्य रूप से जारी रहेंगे — आप बाद में पुनः प्रयास कर सकते हैं।'
            : 'Permission was not granted. The rest of the app continues working normally — you can retry anytime.',
        });
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenSettings = async (kind: 'app' | 'notifications' = 'app') => {
    const res = await openDeviceAppSettings(kind);
    if (res.openedNative) {
      setFeedback({
        tone: 'info',
        text: isHindi
          ? 'Android App Settings खोली गई। बदलाव के बाद ऐप पर लौटें — स्थिति स्वतः अपडेट होगी।'
          : 'Opened Android App Settings. After updating permissions, return here to see the refreshed live status.',
      });
    } else {
      setFeedback({
        tone: 'info',
        text: isHindi
          ? 'वेब ब्राउज़र में: एड्रेस बार के बाईं ओर लॉक/सेटिंग्स आइकन दबाएँ → Permissions बदलें → पेज रिफ्रेश या "स्थिति जांचें" दबाएँ। Android APK में यह बटन सीधे Android App Settings खोलता है।'
          : 'In web browsers, tap the Lock / Site Settings icon next to the URL bar to allow or revoke permissions, then tap Refresh Status. Inside the Android APK, this opens Android System App Settings directly.',
      });
    }
  };

  const handleSendTestNotification = async () => {
    const sent = await deliverDeviceNotification({
      title: isHindi ? 'मोनिका इंडस्ट्रीज — अलर्ट सक्रिय' : 'Monika Industries — Alerts Active',
      body: isHindi
        ? 'ऑर्डर, पैकिंग, डिलीवरी और पेमेंट सूचनाएँ अब इस डिवाइस पर सक्रिय हैं।'
        : 'Order, packing, delivery & payment notifications are active on this device.',
    });
    setFeedback({
      tone: sent ? 'ok' : 'warn',
      text: sent
        ? isHindi
          ? 'टेस्ट नोटिफिकेशन डिवाइस पर भेजा गया!'
          : 'Test notification delivered to your device!'
        : isHindi
        ? 'नोटिफिकेशन अनुमति सक्रिय नहीं है। कृपया पहले Allow चुनें।'
        : 'Notification permission is not granted yet. Please allow Notifications first.',
    });
  };

  const anyPermanentlyDenied =
    snapshot !== null &&
    (snapshot.camera === 'permanently_denied' ||
      snapshot.location === 'permanently_denied' ||
      snapshot.notifications === 'permanently_denied');

  const content = (
    <div className="space-y-4 text-xs">
      {/* Header Banner */}
      <div className="mi-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--erp-role-soft)] text-[var(--erp-role-accent)] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--erp-text)]">
              {isHindi ? 'ऐप अनुमतियाँ और गोपनीयता (App Permissions & Privacy)' : 'App Permissions & Privacy'}
            </h2>
            <p className="text-[11px] text-[var(--erp-muted)] mt-0.5 leading-snug">
              {isHindi
                ? 'यहाँ आपके फोन/डिवाइस की वास्तविक अनुमति स्थिति दिखाई जाती है। कोई भी अनुमति बिना आपकी सहमति या फीचर खोले नहीं माँगी जाती।'
                : 'Displays real device OS permission status. Permissions are requested contextually via official system dialogs only when you use a feature.'}
            </p>
            {snapshot && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[var(--erp-surface-2)] border border-[var(--erp-border)] font-semibold text-[var(--erp-text)]">
                  <Smartphone className="w-3 h-3 text-[var(--erp-role-accent)]" />
                  {snapshot.isNativeAndroid
                    ? `Android APK · Android ${snapshot.androidRelease || '?'} (API ${snapshot.sdkInt || '?'})`
                    : `${snapshot.deviceLabel || 'Web Browser'} (Web Runtime)`}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[var(--erp-muted)]">
                  {isHindi ? 'रोल:' : 'Role:'}{' '}
                  <strong className="text-[var(--erp-text)]">{currentUser?.role || 'GUEST'}</strong>
                </span>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={() => void refreshPermissions()}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-semibold inline-flex items-center gap-1.5 hover:border-[var(--erp-role-accent)] cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isHindi ? 'स्थिति जांचें' : 'Refresh Status'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleOpenSettings('app')}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--erp-role-accent)] text-white font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>{isHindi ? 'फोन सेटिंग्स खोलें' : 'Open Phone Settings'}</span>
          </button>
        </div>
      </div>

      {/* Live Feedback Banner */}
      {feedback && (
        <div
          className={`p-3 rounded-xl border flex items-start justify-between gap-2 ${
            feedback.tone === 'ok'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-900 dark:text-emerald-200'
              : feedback.tone === 'warn'
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-900 dark:text-amber-200'
              : 'bg-sky-500/10 border-sky-500/30 text-sky-900 dark:text-sky-200'
          }`}
        >
          <span className="leading-snug font-medium">{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 rounded hover:bg-black/10 cursor-pointer shrink-0"
            aria-label="Dismiss message"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Permanent Denial Instructions Banner */}
      {anyPermanentlyDenied && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-900 dark:text-rose-200 space-y-2">
          <div className="font-bold flex items-center gap-2 text-xs sm:text-sm">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>
              {isHindi
                ? 'कुछ अनुमतियाँ डिवाइस सेटिंग्स से ब्लॉक हैं — चालू करने की विधि'
                : 'How to Re-enable Blocked / Permanently Denied Permissions'}
            </span>
          </div>
          <ol className="list-decimal list-inside space-y-1 text-[11px] leading-relaxed">
            {snapshot?.isNativeAndroid ? (
              <>
                <li>
                  {isHindi
                    ? 'ऊपर "फोन सेटिंग्स खोलें" बटन दबाएँ (या Android Settings → Apps → Monika Industries खोलें)।'
                    : 'Tap "Open Phone Settings" above (or open Android Settings → Apps → Monika Industries).'}
                </li>
                <li>
                  {isHindi
                    ? '"Permissions" (अनुमतियाँ) पर टैप करें और आवश्यक अनुमति को "Allow" / "While using the app" पर सेट करें।'
                    : 'Tap "Permissions", select the blocked item, and choose "Allow" or "While using the app".'}
                </li>
                <li>
                  {isHindi
                    ? 'वापस ऐप में लौटें — अनुमति स्थिति अपने-आप अपडेट हो जाएगी।'
                    : 'Return to Monika Industries — status refreshes automatically.'}
                </li>
              </>
            ) : (
              <>
                <li>
                  {isHindi
                    ? 'ब्राउज़र के एड्रेस बार में लॉक / साइट सेटिंग्स आइकन दबाएँ।'
                    : 'Tap the Lock / Site Settings icon in your browser address bar.'}
                </li>
                <li>
                  {isHindi
                    ? 'Permissions चुनें और Blocked अनुमति को Allow करें।'
                    : 'Open Permissions and change the blocked permission to Allow.'}
                </li>
                <li>
                  {isHindi
                    ? 'ऊपर "स्थिति जांचें" (Refresh Status) दबाएँ।'
                    : 'Tap "Refresh Status" above to verify live status.'}
                </li>
              </>
            )}
          </ol>
        </div>
      )}

      {/* Permission Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {descriptors.map((desc) => {
          const Icon = PERMISSION_ICONS[desc.key];
          const rawStatus: NativePermissionStatus = snapshot ? snapshot[desc.key] : 'prompt';
          const badge = renderStatusBadge(rawStatus, desc.necessity, isHindi);
          const BadgeIcon = badge.Icon;
          const isRuntimeGrantable =
            desc.canRequestRuntime &&
            (desc.key === 'camera' || desc.key === 'location' || desc.key === 'notifications');
          const isGranted = rawStatus === 'granted';
          const isPermanentlyDenied = rawStatus === 'permanently_denied';
          const isDenied = rawStatus === 'denied';
          const isUnsupported = rawStatus === 'unsupported';

          return (
            <div
              key={desc.key}
              className="mi-card p-4 flex flex-col justify-between gap-3 border border-[var(--erp-border)]"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[var(--erp-role-accent)] flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-xs sm:text-sm text-[var(--erp-text)] truncate">
                        {isHindi ? desc.titleHi : desc.titleEn}
                      </h3>
                      {desc.key === 'location' && snapshot?.location === 'granted' && snapshot.locationAccuracy !== 'none' && (
                        <p className="text-[10px] text-[var(--erp-muted)]">
                          {isHindi ? 'सटीकता:' : 'Accuracy:'} {snapshot.locationAccuracy}
                        </p>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold ${badge.tone}`}
                  >
                    <BadgeIcon className="w-3 h-3 shrink-0" />
                    <span>{badge.label}</span>
                  </span>
                </div>

                <p className="text-[11px] text-[var(--erp-text)] leading-relaxed">
                  {isHindi ? desc.purposeHi : desc.purposeEn}
                </p>
                <p className="text-[10px] text-[var(--erp-muted)] leading-snug">
                  <strong>{isHindi ? 'कब माँगी जाती है:' : 'When requested:'}</strong>{' '}
                  {isHindi ? desc.whenAskedHi : desc.whenAskedEn}
                </p>
              </div>

              {/* Action Bar */}
              <div className="pt-2 border-t border-[var(--erp-border)] flex flex-wrap items-center justify-between gap-2">
                {isRuntimeGrantable ? (
                  <>
                    {isGranted ? (
                      <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                        {desc.key === 'notifications' && (
                          <button
                            type="button"
                            onClick={() => void handleSendTestNotification()}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer hover:bg-emerald-500/20"
                          >
                            <BellRing className="w-3.5 h-3.5" />
                            <span>{isHindi ? 'टेस्ट अलर्ट भेजें' : 'Send Test Alert'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void handleOpenSettings(desc.key === 'notifications' ? 'notifications' : 'app')
                          }
                          className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-muted)] hover:text-[var(--erp-text)] font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer ml-auto"
                        >
                          <Settings className="w-3 h-3" />
                          <span>{isHindi ? 'सेटिंग्स में प्रबंधित/बंद करें' : 'Manage / Revoke in Settings'}</span>
                        </button>
                      </div>
                    ) : isPermanentlyDenied ? (
                      <div className="flex flex-wrap items-center gap-2 w-full justify-between">
                        <button
                          type="button"
                          onClick={() =>
                            void handleOpenSettings(desc.key === 'notifications' ? 'notifications' : 'app')
                          }
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--erp-role-accent)] text-white font-semibold text-[11px] inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
                        >
                          <Settings className="w-3.5 h-3.5" />
                          <span>{isHindi ? 'फोन सेटिंग्स खोलें' : 'Open Phone Settings'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={loading}
                          onClick={() => void refreshPermissions()}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-[var(--erp-border)] text-[var(--erp-text)] font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{isHindi ? 'पुनः जांचें' : 'Recheck'}</span>
                        </button>
                      </div>
                    ) : isUnsupported ? (
                      <span className="text-[11px] text-[var(--erp-muted)]">
                        {isHindi ? 'इस ब्राउज़र/डिवाइस में समर्थित नहीं' : 'Not supported in this browser/device'}
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyKey === desc.key}
                        onClick={() =>
                          void handleRequestPermission(desc.key as 'camera' | 'location' | 'notifications')
                        }
                        className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[var(--erp-role-accent)] text-white font-semibold text-[11px] inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>
                          {busyKey === desc.key
                            ? isHindi
                              ? 'अनुमति माँगी जा रही है...'
                              : 'Requesting...'
                            : isDenied
                            ? isHindi
                              ? 'पुनः अनुमति दें (Retry)'
                              : 'Retry Permission'
                            : isHindi
                            ? 'अनुमति चालू करें (Enable)'
                            : 'Enable Permission'}
                        </span>
                      </button>
                    )}
                  </>
                ) : (
                  <span className="text-[11px] text-[var(--erp-muted)] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                    <span>
                      {desc.necessity === 'PICKER_NO_PERMISSION'
                        ? isHindi
                          ? 'Android Photo Picker / SAF द्वारा सुरक्षित'
                          : 'Secured via Android Photo Picker / SAF'
                        : desc.necessity === 'SYSTEM_INTENT'
                        ? isHindi
                          ? 'सिस्टम डायलर (ACTION_DIAL) — कोई गुप्त कॉल नहीं'
                          : 'System Dialer (ACTION_DIAL) — no silent calling'
                        : isHindi
                        ? 'इस भूमिका के लिए आवश्यक नहीं'
                        : 'Least-privilege: not requested for this role'}
                    </span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Privacy & Android Manifest Least-Privilege Transparency Box */}
      <div className="mi-card overflow-hidden border border-[var(--erp-border)]">
        <button
          type="button"
          onClick={() => setShowManifestDetails((prev) => !prev)}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-[var(--erp-surface-2)] cursor-pointer transition"
        >
          <div className="flex items-center gap-2 min-w-0">
            <Lock className="w-4 h-4 text-[var(--erp-role-accent)] shrink-0" />
            <span className="font-bold text-xs text-[var(--erp-text)] truncate">
              {isHindi
                ? 'गोपनीयता नीति और Android Manifest अनुमति पारदर्शिता'
                : 'Privacy Guarantees & Android Manifest Transparency (Target SDK 35)'}
            </span>
          </div>
          {showManifestDetails ? (
            <ChevronUp className="w-4 h-4 text-[var(--erp-muted)] shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[var(--erp-muted)] shrink-0" />
          )}
        </button>

        {showManifestDetails && (
          <div className="px-4 pb-4 pt-2 border-t border-[var(--erp-border)] space-y-3 text-[11px]">
            <div>
              <h4 className="font-bold text-[var(--erp-text)] mb-1.5">
                {isHindi ? '1. Android APK में घोषित अनुमतियाँ (केवल आवश्यक):' : '1. Declared AndroidManifest.xml Permissions (Least-Privilege Only):'}
              </h4>
              <div className="space-y-1.5">
                {ANDROID_MANIFEST_DECLARATIONS.map((item) => (
                  <div
                    key={item.permission}
                    className="p-2.5 rounded-lg bg-[var(--erp-surface-2)] border border-[var(--erp-border)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1"
                  >
                    <div>
                      <span className="font-mono font-bold text-[var(--erp-text)]">{item.permission}</span>
                      <p className="text-[var(--erp-muted)] mt-0.5">{isHindi ? item.purposeHi : item.purposeEn}</p>
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-[var(--erp-surface)] border border-[var(--erp-border)] text-[var(--erp-muted)] shrink-0 self-start sm:self-center">
                      {item.type}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h4 className="font-bold text-[var(--erp-text)] mb-1.5">
                {isHindi
                  ? '2. स्पष्ट रूप से प्रतिबंधित (ऐप द्वारा कभी नहीं माँगी जातीं):'
                  : '2. Explicitly Excluded Sensitive Permissions (Never Requested):'}
              </h4>
              <ul className="space-y-1 text-[var(--erp-muted)] list-disc list-inside">
                {EXPLICITLY_EXCLUDED_PERMISSIONS.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>

            <p className="text-[var(--erp-muted)] leading-relaxed">
              {isHindi
                ? 'OTP सत्यापन: ईमेल/डिलीवरी OTP सुरक्षित बैकएंड द्वारा सत्यापित होते हैं और मैन्युअल एंट्री हमेशा उपलब्ध रहती है (SMS इनबॉक्स कभी नहीं पढ़ा जाता)।'
                : 'OTP & Calling Privacy: OTP verification uses the secure backend with full manual entry (SMS inbox is never read). Phone calls always open the normal phone dialer (ACTION_DIAL).'}
            </p>
          </div>
        )}
      </div>
    </div>
  );

  if (!asModal) {
    return content;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-2.5 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="App Permissions & Privacy"
    >
      <div className="w-full max-w-4xl max-h-[92vh] rounded-2xl bg-[var(--erp-bg)] border border-[var(--erp-border)] shadow-2xl flex flex-col overflow-hidden mi-animate-in">
        <div className="px-4 sm:px-5 py-3 border-b border-[var(--erp-border)] bg-[var(--erp-surface)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-4 h-4 text-[var(--erp-role-accent)] shrink-0" />
            <span className="font-bold text-sm text-[var(--erp-text)] truncate">
              {isHindi ? 'सेटिंग्स → ऐप अनुमतियाँ और गोपनीयता' : 'Settings → App Permissions & Privacy'}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[var(--erp-surface-2)] text-[var(--erp-muted)] hover:text-[var(--erp-text)] flex items-center justify-center cursor-pointer"
            aria-label="Close App Permissions & Privacy"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5">{content}</div>
      </div>
    </div>
  );
};
