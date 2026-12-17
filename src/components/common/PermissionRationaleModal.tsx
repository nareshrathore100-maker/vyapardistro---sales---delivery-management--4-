import React, { useState } from 'react';
import {
  Camera,
  MapPin,
  Bell,
  ShieldCheck,
  Settings,
  AlertTriangle,
  X,
  RefreshCw,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  NativePermissionStatus,
  isNativeAndroidApp,
  openDeviceAppSettings,
  requestRuntimePermission,
  getPermissionSnapshot,
} from '../../services/androidPermissions';

export type ContextualPermissionKind = 'camera' | 'location' | 'notifications';

interface PermissionRationaleModalProps {
  isOpen: boolean;
  permission: ContextualPermissionKind | null;
  status: NativePermissionStatus;
  featureTitleEn?: string;
  featureTitleHi?: string;
  reasonEn?: string;
  reasonHi?: string;
  onGranted: () => void;
  onDismiss: (finalStatus?: NativePermissionStatus) => void;
}

const DEFAULT_META: Record<
  ContextualPermissionKind,
  {
    icon: React.ComponentType<{ className?: string }>;
    titleEn: string;
    titleHi: string;
    reasonEn: string;
    reasonHi: string;
    privacyEn: string;
    privacyHi: string;
  }
> = {
  camera: {
    icon: Camera,
    titleEn: 'Camera Permission Needed',
    titleHi: 'कैमरा अनुमति आवश्यक है',
    reasonEn:
      'Monika Industries needs Camera access only to capture the photo you requested (shop photo, handwritten order, delivery proof, or KYC document).',
    reasonHi:
      'मोनिका इंडस्ट्रीज को केवल आपके द्वारा चुनी गई फोटो (दुकान फोटो, पर्चा ऑर्डर, डिलीवरी प्रूफ या KYC) खींचने के लिए कैमरा अनुमति चाहिए।',
    privacyEn: 'Camera is never used in the background. You can revoke this anytime in Phone Settings.',
    privacyHi: 'कैमरा कभी बैकग्राउंड में उपयोग नहीं होता। आप इसे कभी भी फोन सेटिंग्स से बंद कर सकते हैं।',
  },
  location: {
    icon: MapPin,
    titleEn: 'Location Permission Needed',
    titleHi: 'लोकेशन (GPS) अनुमति आवश्यक है',
    reasonEn:
      'Location is used only while you actively verify a shop visit, capture shop GPS, open Maps route, or turn Duty ON with your explicit consent.',
    reasonHi:
      'लोकेशन केवल दुकान विज़िट, GPS पिन, मैप्स रूट या आपकी स्पष्ट सहमति के साथ ड्यूटी ON रहने पर ही उपयोग होती है।',
    privacyEn: 'No secret or off-duty tracking. Foreground location stops immediately when Duty is turned OFF.',
    privacyHi: 'कोई गुप्त या ऑफ-ड्यूटी ट्रैकिंग नहीं होती। ड्यूटी बंद होते ही GPS साझा करना बंद हो जाता है।',
  },
  notifications: {
    icon: Bell,
    titleEn: 'Notification Permission Needed',
    titleHi: 'सूचना (Notification) अनुमति आवश्यक है',
    reasonEn:
      'Enable Android notifications to receive instant alerts for new orders, packing updates, delivery assignments, payment approvals, and Admin notices.',
    reasonHi:
      'नए ऑर्डर, पैकिंग अपडेट, डिलीवरी कार्य, भुगतान सत्यापन और एडमिन सूचनाएँ तुरंत पाने के लिए नोटिफिकेशन अनुमति चालू करें।',
    privacyEn: 'You can disable or customize notifications anytime in Android Notification Settings.',
    privacyHi: 'आप इसे कभी भी फोन की Notification Settings से बंद या नियंत्रित कर सकते हैं।',
  },
};

export const PermissionRationaleModal: React.FC<PermissionRationaleModalProps> = ({
  isOpen,
  permission,
  status,
  featureTitleEn,
  featureTitleHi,
  reasonEn,
  reasonHi,
  onGranted,
  onDismiss,
}) => {
  const { language } = useApp();
  const isHindi = language === 'hi';
  const [busy, setBusy] = useState(false);
  const [liveStatus, setLiveStatus] = useState<NativePermissionStatus | null>(null);
  const [settingsHint, setSettingsHint] = useState<string | null>(null);

  if (!isOpen || !permission) return null;

  const meta = DEFAULT_META[permission];
  const Icon = meta.icon;
  const effectiveStatus = liveStatus ?? status;
  const isPermanentlyDenied = effectiveStatus === 'permanently_denied';
  const isAndroidApk = isNativeAndroidApp();

  const handleRequestOfficial = async () => {
    setBusy(true);
    setSettingsHint(null);
    try {
      const result = await requestRuntimePermission(permission);
      setLiveStatus(result.status);
      if (result.status === 'granted') {
        setLiveStatus(null);
        onGranted();
      } else if (result.status === 'permanently_denied') {
        setSettingsHint(
          isAndroidApk
            ? isHindi
              ? 'यह अनुमति Android में ब्लॉक है। नीचे "फोन सेटिंग्स खोलें" दबाकर इसे चालू करें।'
              : 'This permission is blocked in Android Settings. Tap "Open Phone Settings" below to enable it.'
            : isHindi
            ? 'ब्राउज़र ने यह अनुमति ब्लॉक कर रखी है। एड्रेस बार के लॉक (Site Settings) आइकन से अनुमति दें।'
            : 'Your browser has blocked this permission. Please enable it from the browser address bar Lock / Site Settings icon.'
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleOpenSettings = async () => {
    const res = await openDeviceAppSettings(permission === 'notifications' ? 'notifications' : 'app');
    if (!res.openedNative) {
      setSettingsHint(
        isHindi
          ? 'ब्राउज़र सेटिंग्स: एड्रेस बार में लॉक/ट्यून आइकन दबाएँ → Permissions → इस अनुमति को Allow करें और फिर "स्थिति जांचें" दबाएँ।'
          : 'Browser Settings: Tap the lock/tune icon in your browser address bar → Permissions → set to Allow, then tap "Recheck Status".'
      );
    } else {
      setSettingsHint(
        isHindi
          ? 'Android सेटिंग्स में Permissions चुनें, अनुमति चालू करें और ऐप पर वापस आएँ।'
          : 'In Android App Info, tap Permissions, allow access, then return to Monika Industries.'
      );
    }
  };

  const handleRecheck = async () => {
    setBusy(true);
    try {
      const snap = await getPermissionSnapshot();
      const next = snap[permission];
      setLiveStatus(next);
      if (next === 'granted') {
        setLiveStatus(null);
        onGranted();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isHindi ? meta.titleHi : meta.titleEn}
    >
      <div className="w-full max-w-md rounded-2xl bg-[var(--erp-surface)] border border-[var(--erp-border)] shadow-2xl overflow-hidden text-xs mi-animate-in">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--erp-role-soft)] text-[var(--erp-role-accent)] flex items-center justify-center shrink-0">
              <Icon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--erp-text)] truncate">
                {isHindi ? featureTitleHi || meta.titleHi : featureTitleEn || meta.titleEn}
              </h3>
              <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
                {isAndroidApk
                  ? isHindi
                    ? 'आधिकारिक Android सिस्टम अनुमति'
                    : 'Official Android System Permission'
                  : isHindi
                  ? 'डिवाइस / ब्राउज़र अनुमति'
                  : 'Official Device / Browser Permission'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setLiveStatus(null);
              onDismiss(effectiveStatus);
            }}
            className="w-9 h-9 rounded-lg hover:bg-[var(--erp-border)]/40 text-[var(--erp-muted)] flex items-center justify-center cursor-pointer shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-3.5">
          <p className="text-[var(--erp-text)] leading-relaxed">
            {isHindi ? reasonHi || meta.reasonHi : reasonEn || meta.reasonEn}
          </p>

          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span className="leading-snug">{isHindi ? meta.privacyHi : meta.privacyEn}</span>
          </div>

          {isPermanentlyDenied && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-900 dark:text-amber-200 space-y-1.5">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  {isHindi
                    ? 'अनुमति स्थायी रूप से अस्वीकृत (Permanently Denied)'
                    : 'Permission Blocked in Device Settings'}
                </span>
              </div>
              <p className="leading-snug">
                {isAndroidApk
                  ? isHindi
                    ? 'Android नियम के अनुसार अब ऐप दोबारा पॉपअप नहीं दिखा सकता। कृपया नीचे "फोन सेटिंग्स खोलें" → Permissions → Allow चुनें।'
                    : 'Android does not allow re-prompting after permanent denial. Tap "Open Phone Settings" → Permissions → Allow, then return here.'
                  : isHindi
                  ? 'कृपया ब्राउज़र एड्रेस बार के लॉक (Site Settings) आइकन में जाकर अनुमति Allow करें और फिर "स्थिति जांचें" दबाएँ।'
                  : 'Open your browser Site Settings (lock icon in address bar), allow this permission, then tap "Recheck Status".'}
              </p>
            </div>
          )}

          {settingsHint && (
            <div className="p-3 rounded-xl bg-[var(--erp-surface-2)] border border-[var(--erp-border)] text-[var(--erp-text)] leading-snug">
              {settingsHint}
            </div>
          )}

          <p className="text-[11px] text-[var(--erp-muted)]">
            {isHindi
              ? 'यदि आप अनुमति नहीं देते हैं, तो भी ऐप के बाकी सभी कार्य सामान्य रूप से चलते रहेंगे।'
              : 'If you choose Not Now, the rest of Monika Industries will continue working normally.'}
          </p>
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              setLiveStatus(null);
              onDismiss(effectiveStatus);
            }}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text)] font-semibold hover:border-[var(--erp-role-accent)] cursor-pointer"
          >
            {isHindi ? 'अभी नहीं' : 'Not Now'}
          </button>

          {isPermanentlyDenied ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleRecheck()}
                className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] text-[var(--erp-text)] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                {isHindi ? 'स्थिति जांचें' : 'Recheck Status'}
              </button>
              <button
                type="button"
                onClick={() => void handleOpenSettings()}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--erp-role-accent)] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
              >
                <Settings className="w-3.5 h-3.5" />
                {isAndroidApk
                  ? isHindi
                    ? 'फोन सेटिंग्स खोलें'
                    : 'Open Phone Settings'
                  : isHindi
                  ? 'सेटिंग्स गाइड देखें'
                  : 'How to Enable'}
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRequestOfficial()}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[var(--erp-role-accent)] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 disabled:opacity-50"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              {busy
                ? isHindi
                  ? 'सिस्टम डायलॉग खुल रहा है...'
                  : 'Requesting...'
                : isHindi
                ? 'आगे बढ़ें (अनुमति दें)'
                : 'Continue & Allow'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
