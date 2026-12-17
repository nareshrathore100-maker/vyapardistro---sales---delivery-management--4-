import { Capacitor, registerPlugin } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { UserRole } from '../types';

export type RuntimePermissionKey =
  | 'camera'
  | 'photosAndFiles'
  | 'location'
  | 'notifications'
  | 'microphone'
  | 'dialer';

export type NativePermissionStatus =
  | 'granted'
  | 'denied'
  | 'permanently_denied'
  | 'prompt'
  | 'not_required'
  | 'unsupported';

export interface PermissionSnapshot {
  platform: 'android' | 'ios' | 'web';
  isNativeAndroid: boolean;
  sdkInt: number | null;
  androidRelease: string | null;
  deviceLabel: string | null;
  checkedAt: string;
  camera: NativePermissionStatus;
  photosAndFiles: NativePermissionStatus;
  photosMechanism: 'ANDROID_PHOTO_PICKER_AND_SAF' | 'STORAGE_ACCESS_FRAMEWORK' | 'BROWSER_FILE_PICKER';
  location: NativePermissionStatus;
  locationAccuracy: 'precise' | 'approximate' | 'none' | 'unknown';
  notifications: NativePermissionStatus;
  microphone: NativePermissionStatus;
  dialer: NativePermissionStatus;
}

export interface PickedDocumentFile {
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
}

interface MonikaNativePermissionsPluginInterface {
  getRuntimePermissionSnapshot(): Promise<{
    platform: string;
    sdkInt: number;
    androidRelease: string;
    manufacturer?: string;
    model?: string;
    camera: NativePermissionStatus;
    location: NativePermissionStatus;
    locationAccuracy?: 'precise' | 'approximate' | 'none';
    notifications: NativePermissionStatus;
    photosAndFiles: NativePermissionStatus;
    photosMechanism?: 'ANDROID_PHOTO_PICKER_AND_SAF' | 'STORAGE_ACCESS_FRAMEWORK';
    microphone: NativePermissionStatus;
    dialer: NativePermissionStatus;
  }>;
  requestNativePermission(options: {
    permission: 'camera' | 'location' | 'notifications';
  }): Promise<{
    platform: string;
    sdkInt: number;
    androidRelease: string;
    camera: NativePermissionStatus;
    location: NativePermissionStatus;
    locationAccuracy?: 'precise' | 'approximate' | 'none';
    notifications: NativePermissionStatus;
    photosAndFiles: NativePermissionStatus;
    photosMechanism?: 'ANDROID_PHOTO_PICKER_AND_SAF' | 'STORAGE_ACCESS_FRAMEWORK';
    microphone: NativePermissionStatus;
    dialer: NativePermissionStatus;
  }>;
  openAppSettings(): Promise<{ opened: boolean }>;
  openNotificationSettings(): Promise<{ opened: boolean }>;
  openDialer(options: { phone: string }): Promise<{ opened: boolean; phone: string }>;
  openMapsNavigation(options: {
    lat?: number;
    lng?: number;
    query?: string;
    label?: string;
  }): Promise<{ opened: boolean }>;
  pickDocument(options: {
    mimeTypes?: string[];
    allowMultiple?: boolean;
    imagesOnly?: boolean;
  }): Promise<{ canceled: boolean; files: PickedDocumentFile[] }>;
}

const MonikaNativePermissions = registerPlugin<MonikaNativePermissionsPluginInterface>(
  'MonikaNativePermissions'
);

export const ANDROID_MANIFEST_DECLARATIONS = [
  {
    permission: 'android.permission.INTERNET',
    type: 'Normal (Install-time)',
    purposeEn: 'Connect securely to Monika Industries ERP server for orders, inventory & receipts.',
    purposeHi: 'ऑर्डर, स्टॉक और रसीद सिंक के लिए सुरक्षित इंटरनेट कनेक्शन।',
  },
  {
    permission: 'android.permission.ACCESS_NETWORK_STATE',
    type: 'Normal (Install-time)',
    purposeEn: 'Detect online/offline status for the offline order queue.',
    purposeHi: 'ऑफ़लाइन ऑर्डर क्यू के लिए नेटवर्क स्थिति जांचने हेतु।',
  },
  {
    permission: 'android.permission.CAMERA',
    type: 'Runtime (Contextual)',
    purposeEn: 'Capture shop photos, handwritten order images, delivery proof & KYC photos only when you open Camera.',
    purposeHi: 'केवल कैमरा खोलने पर दुकान फोटो, पर्चा ऑर्डर, डिलीवरी प्रूफ व KYC फोटो खींचने के लिए।',
  },
  {
    permission: 'android.permission.ACCESS_FINE_LOCATION / ACCESS_COARSE_LOCATION',
    type: 'Runtime (Foreground Only)',
    purposeEn: 'Capture shop GPS location, salesman visit proof, delivery location & explicit On-Duty GPS.',
    purposeHi: 'दुकान GPS, सेल्समैन विज़िट, डिलीवरी लोकेशन और ऑन-ड्यूटी GPS (केवल सहमति पर)।',
  },
  {
    permission: 'android.permission.POST_NOTIFICATIONS',
    type: 'Runtime (Android 13+ / API 33+)',
    purposeEn: 'Deliver order updates, packing alerts, delivery tasks, payment verification & Admin notices.',
    purposeHi: 'नए ऑर्डर, पैकिंग, डिलीवरी, भुगतान और एडमिन अलर्ट दिखाने के लिए।',
  },
  {
    permission: 'android.permission.VIBRATE',
    type: 'Normal (Install-time)',
    purposeEn: 'Haptic vibration on important ERP notifications.',
    purposeHi: 'महत्वपूर्ण सूचनाओं पर वाइब्रेशन अलर्ट के लिए।',
  },
] as const;

export const EXPLICITLY_EXCLUDED_PERMISSIONS = [
  'READ_EXTERNAL_STORAGE / WRITE_EXTERNAL_STORAGE / MANAGE_EXTERNAL_STORAGE (Uses Android Photo Picker & SAF)',
  'READ_MEDIA_IMAGES / READ_MEDIA_VIDEO (Uses Android 13+ Photo Picker without broad gallery access)',
  'CALL_PHONE / READ_CALL_LOG / PROCESS_OUTGOING_CALLS (Uses ACTION_DIAL normal phone dialer)',
  'READ_SMS / RECEIVE_SMS / SEND_SMS (Uses backend OTP + manual entry / WebOTP user consent)',
  'RECORD_AUDIO (No background or active audio recording feature)',
  'READ_CONTACTS / ACCESS_BACKGROUND_LOCATION / BLUETOOTH (Not required by active features)',
] as const;

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function isCapacitorNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export interface RolePermissionDescriptor {
  key: RuntimePermissionKey;
  titleEn: string;
  titleHi: string;
  necessity: 'REQUIRED_FOR_FEATURE' | 'OPTIONAL' | 'PICKER_NO_PERMISSION' | 'SYSTEM_INTENT' | 'NOT_REQUIRED';
  purposeEn: string;
  purposeHi: string;
  whenAskedEn: string;
  whenAskedHi: string;
  canRequestRuntime: boolean;
}

export function getRolePermissionDescriptors(role?: UserRole): RolePermissionDescriptor[] {
  const isShopkeeper = role === 'RETAILER';
  const isSalesman = role === 'SALESMAN';
  const isPacker = role === 'PACKER';
  const isBiller = role === 'BILLER';
  const isDelivery = role === 'DELIVERY_BOY';

  const cameraDesc: RolePermissionDescriptor = {
    key: 'camera',
    titleEn: 'Camera',
    titleHi: 'कैमरा (Camera)',
    necessity: isSalesman || isDelivery || isShopkeeper ? 'REQUIRED_FOR_FEATURE' : 'OPTIONAL',
    purposeEn: isShopkeeper
      ? 'Capture handwritten order photos, payment screenshots & shop KYC documents.'
      : isSalesman
      ? 'Capture shop front photos, visit proofs, handwritten orders & KYC photos.'
      : isDelivery
      ? 'Capture doorstep delivery proof photos for customer & office verification.'
      : isPacker
      ? 'Capture packing proof or clarification photos when needed.'
      : isBiller
      ? 'Capture authorized billing or dispatch documents when needed.'
      : 'Capture product, banner, or authorized KYC/document photos when needed.',
    purposeHi: isShopkeeper
      ? 'हैंडरिटन ऑर्डर फोटो, पेमेंट प्रूफ और दुकान KYC दस्तावेज़ खींचने के लिए।'
      : isSalesman
      ? 'दुकान की फोटो, विज़िट प्रूफ, हैंडरिटन ऑर्डर और KYC फोटो के लिए।'
      : isDelivery
      ? 'दुकान पर डिलीवरी प्रूफ फोटो लेने और सत्यापन के लिए।'
      : isPacker
      ? 'आवश्यकता होने पर पैकिंग या स्पष्टीकरण फोटो लेने के लिए।'
      : isBiller
      ? 'अधिकृत बिलिंग या डिस्पैच दस्तावेज़ स्कैन करने के लिए।'
      : 'उत्पाद, बैनर या अधिकृत दस्तावेज़ फोटो अपलोड करने के लिए।',
    whenAskedEn: 'Requested only the first time you tap a Camera capture button.',
    whenAskedHi: 'केवल पहली बार कैमरा बटन दबाने पर ही अनुमति माँगी जाती है।',
    canRequestRuntime: true,
  };

  const photosDesc: RolePermissionDescriptor = {
    key: 'photosAndFiles',
    titleEn: 'Photos, Images & Files',
    titleHi: 'फोटो और फाइलें (Photo Picker / SAF)',
    necessity: 'PICKER_NO_PERMISSION',
    purposeEn:
      isBiller
        ? 'Select BUSY PDF invoices, Excel sheets & supporting images using Android Storage Access Framework (SAF). Broad storage permission is NOT requested.'
        : 'Select shop photos, handwritten order images, payment proofs & PDFs using Android Photo Picker / SAF. Full phone storage access is never requested.',
    purposeHi:
      isBiller
        ? 'Android Storage Access Framework (SAF) से BUSY PDF बिल, Excel व फोटो चुनें — पूरे स्टोरेज की अनुमति नहीं माँगी जाती।'
        : 'Android Photo Picker / SAF से केवल चुनी हुई फोटो या PDF अपलोड करें — पूरे फोन स्टोरेज की अनुमति कभी नहीं माँगी जाती।',
    whenAskedEn: 'No broad storage permission needed — Android Photo Picker grants access only to the specific file you select.',
    whenAskedHi: 'अलग स्टोरेज अनुमति की आवश्यकता नहीं — आप केवल वही फोटो/फाइल साझा करते हैं जिसे चुनते हैं।',
    canRequestRuntime: false,
  };

  const locationDesc: RolePermissionDescriptor = {
    key: 'location',
    titleEn: 'Location & Maps (Foreground)',
    titleHi: 'लोकेशन और मैप्स (Location)',
    necessity:
      isSalesman || isDelivery
        ? 'REQUIRED_FOR_FEATURE'
        : isShopkeeper
        ? 'OPTIONAL'
        : 'NOT_REQUIRED',
    purposeEn: isSalesman
      ? 'Verify shop visit GPS, show Maps route, and share live GPS ONLY when Duty is ON with your explicit consent.'
      : isDelivery
      ? 'Verify delivery doorstep GPS, open Maps navigation to shops, and share live GPS ONLY when Duty is ON with your explicit consent.'
      : isShopkeeper
      ? 'Capture your authorized shop GPS pin when updating shop location (never tracked in background).'
      : 'Not required for office/warehouse workflow. Only requested if you explicitly use a GPS capture feature.',
    purposeHi: isSalesman
      ? 'दुकान विज़िट GPS सत्यापन, मैप्स रूट और केवल ड्यूटी ON व आपकी सहमति पर लाइव GPS के लिए।'
      : isDelivery
      ? 'डिलीवरी लोकेशन सत्यापन, मैप्स नेविगेशन और केवल ड्यूटी ON व आपकी सहमति पर लाइव GPS के लिए।'
      : isShopkeeper
      ? 'केवल दुकान का GPS पिन अपडेट करते समय (बैकग्राउंड ट्रैकिंग कभी नहीं होती)।'
      : 'ऑफिस/गोदाम कार्य के लिए आवश्यक नहीं। केवल GPS बटन दबाने पर ही माँगी जाती है।',
    whenAskedEn: 'Requested only when you tap Start Visit, Capture GPS, or Turn Duty ON (foreground only).',
    whenAskedHi: 'केवल विज़िट, GPS कैप्चर या Duty ON करने पर ही अनुमति माँगी जाती है।',
    canRequestRuntime: isSalesman || isDelivery || isShopkeeper,
  };

  const notificationsDesc: RolePermissionDescriptor = {
    key: 'notifications',
    titleEn: 'Notifications',
    titleHi: 'सूचनाएँ (Notifications)',
    necessity: 'REQUIRED_FOR_FEATURE',
    purposeEn: isShopkeeper
      ? 'Receive real-time order confirmation, BUSY billing, dispatch, delivery OTP & payment verification updates.'
      : isPacker
      ? 'Receive instant alerts for new orders in Packer Inbox and urgent Biller correction queries.'
      : isBiller
      ? 'Receive alerts for packed orders awaiting billing, new orders & payment verifications.'
      : isDelivery
      ? 'Receive new delivery assignments, dispatch updates & Admin notices.'
      : isSalesman
      ? 'Receive beat assignments, order updates & important Admin announcements.'
      : 'Receive order approvals, KYC alerts, payment notifications & Admin system announcements.',
    purposeHi: isShopkeeper
      ? 'ऑर्डर कन्फर्मेशन, BUSY बिल, डिलीवरी OTP और भुगतान सत्यापन अलर्ट पाने के लिए।'
      : isPacker
      ? 'पैकर इनबॉक्स में नए ऑर्डर और बिलर की करेक्शन क्वेरी के तुरंत अलर्ट के लिए।'
      : isBiller
      ? 'पैक हुए ऑर्डर, नए ऑर्डर और भुगतान सत्यापन की सूचना के लिए।'
      : isDelivery
      ? 'नई डिलीवरी असाइनमेंट और डिस्पैच सूचनाओं के लिए।'
      : isSalesman
      ? 'बीट असाइनमेंट, ऑर्डर अपडेट और एडमिन सूचनाओं के लिए।'
      : 'ऑर्डर, KYC स्वीकृति, भुगतान और सिस्टम अलर्ट पाने के लिए।',
    whenAskedEn: 'Requested on Android 13+ (and supported browsers) only when you enable Alerts.',
    whenAskedHi: 'Android 13+ और ब्राउज़र में केवल अलर्ट चालू करने पर अनुमति माँगी जाती है।',
    canRequestRuntime: true,
  };

  const dialerDesc: RolePermissionDescriptor = {
    key: 'dialer',
    titleEn: 'Phone Dialer (ACTION_DIAL)',
    titleHi: 'फोन डायलर (Calling)',
    necessity: 'SYSTEM_INTENT',
    purposeEn:
      'Opens your phone’s normal dialer with the Shopkeeper or staff number pre-filled. The app NEVER makes silent calls, never accesses call logs, and never records calls.',
    purposeHi:
      'नंबर के साथ केवल फोन का सामान्य डायलर खोलता है। ऐप कभी भी चुपचाप कॉल नहीं करता और न ही कॉल लॉग या रिकॉर्डिंग एक्सेस करता है।',
    whenAskedEn: 'No CALL_PHONE permission needed — you always confirm the call inside your phone dialer.',
    whenAskedHi: 'CALL_PHONE अनुमति की आवश्यकता नहीं — कॉल आप स्वयं फोन डायलर से करते हैं।',
    canRequestRuntime: false,
  };

  const microphoneDesc: RolePermissionDescriptor = {
    key: 'microphone',
    titleEn: 'Microphone',
    titleHi: 'माइक्रोफोन (Microphone)',
    necessity: 'NOT_REQUIRED',
    purposeEn:
      'Not required. Monika Industries does not include voice recording or background audio features, and RECORD_AUDIO is NOT declared in the Android manifest.',
    purposeHi:
      'आवश्यक नहीं। ऐप में कोई वॉइस रिकॉर्डिंग या बैकग्राउंड ऑडियो फीचर नहीं है, और Android मेनिफेस्ट में माइक्रोफोन अनुमति शामिल नहीं है।',
    whenAskedEn: 'Never requested unless a future voice feature is explicitly enabled and triggered by you.',
    whenAskedHi: 'कभी नहीं माँगी जाती।',
    canRequestRuntime: false,
  };

  return [cameraDesc, photosDesc, locationDesc, notificationsDesc, dialerDesc, microphoneDesc];
}

async function queryBrowserPermission(name: 'camera' | 'geolocation' | 'microphone'): Promise<NativePermissionStatus> {
  if (typeof navigator === 'undefined') return 'unsupported';
  if (name === 'geolocation' && !('geolocation' in navigator)) return 'unsupported';
  if (name === 'camera' && (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia)) {
    return 'unsupported';
  }
  try {
    if (navigator.permissions && typeof navigator.permissions.query === 'function') {
      const status = await navigator.permissions.query({ name: name as PermissionName });
      if (status.state === 'granted') return 'granted';
      if (status.state === 'denied') return 'permanently_denied';
      return 'prompt';
    }
  } catch {
    // Safari / some WebViews do not support Permissions API for camera — honestly report 'prompt' (never fake 'granted')
  }
  return 'prompt';
}

function queryBrowserNotificationPermission(): NativePermissionStatus {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  const perm = window.Notification.permission;
  if (perm === 'granted') return 'granted';
  if (perm === 'denied') return 'permanently_denied';
  return 'prompt';
}

export async function getPermissionSnapshot(): Promise<PermissionSnapshot> {
  const checkedAt = new Date().toISOString();

  if (isNativeAndroidApp()) {
    try {
      const snap = await MonikaNativePermissions.getRuntimePermissionSnapshot();
      const deviceLabel = [snap.manufacturer, snap.model].filter(Boolean).join(' ').trim() || 'Android Device';
      return {
        platform: 'android',
        isNativeAndroid: true,
        sdkInt: typeof snap.sdkInt === 'number' ? snap.sdkInt : null,
        androidRelease: snap.androidRelease || null,
        deviceLabel,
        checkedAt,
        camera: snap.camera || 'prompt',
        photosAndFiles: snap.photosAndFiles || 'not_required',
        photosMechanism: snap.photosMechanism || 'ANDROID_PHOTO_PICKER_AND_SAF',
        location: snap.location || 'prompt',
        locationAccuracy: snap.locationAccuracy || 'none',
        notifications: snap.notifications || 'prompt',
        microphone: snap.microphone || 'not_required',
        dialer: snap.dialer || 'not_required',
      };
    } catch {
      // Fallback to official Capacitor plugin checkPermissions() if custom bridge unavailable
      let cam: NativePermissionStatus = 'prompt';
      let loc: NativePermissionStatus = 'prompt';
      let notif: NativePermissionStatus = 'prompt';
      try {
        const c = await Camera.checkPermissions();
        cam = c.camera === 'granted' ? 'granted' : c.camera === 'denied' ? 'denied' : 'prompt';
      } catch {
        // ignore
      }
      try {
        const g = await Geolocation.checkPermissions();
        loc =
          g.location === 'granted' || g.coarseLocation === 'granted'
            ? 'granted'
            : g.location === 'denied'
            ? 'denied'
            : 'prompt';
      } catch {
        // ignore
      }
      try {
        const n = await LocalNotifications.checkPermissions();
        notif = n.display === 'granted' ? 'granted' : n.display === 'denied' ? 'denied' : 'prompt';
      } catch {
        // ignore
      }
      return {
        platform: 'android',
        isNativeAndroid: true,
        sdkInt: null,
        androidRelease: null,
        deviceLabel: 'Android APK',
        checkedAt,
        camera: cam,
        photosAndFiles: 'not_required',
        photosMechanism: 'ANDROID_PHOTO_PICKER_AND_SAF',
        location: loc,
        locationAccuracy: loc === 'granted' ? 'precise' : 'none',
        notifications: notif,
        microphone: 'not_required',
        dialer: 'not_required',
      };
    }
  }

  // Genuine Web Browser check — NEVER falsely reports granted
  const [camStatus, locStatus] = await Promise.all([
    queryBrowserPermission('camera'),
    queryBrowserPermission('geolocation'),
  ]);
  const notifStatus = queryBrowserNotificationPermission();

  return {
    platform: 'web',
    isNativeAndroid: false,
    sdkInt: null,
    androidRelease: null,
    deviceLabel: typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent) ? 'Android Mobile Browser' : 'Web Browser',
    checkedAt,
    camera: camStatus,
    photosAndFiles: 'not_required',
    photosMechanism: 'BROWSER_FILE_PICKER',
    location: locStatus,
    locationAccuracy: locStatus === 'granted' ? 'unknown' : 'none',
    notifications: notifStatus,
    microphone: 'not_required',
    dialer: 'not_required',
  };
}

export async function requestRuntimePermission(
  permission: 'camera' | 'location' | 'notifications'
): Promise<{ status: NativePermissionStatus; snapshot: PermissionSnapshot }> {
  if (isNativeAndroidApp()) {
    try {
      await MonikaNativePermissions.requestNativePermission({ permission });
      const snap = await getPermissionSnapshot();
      return { status: snap[permission], snapshot: snap };
    } catch {
      // Fallback to official Capacitor plugins
      if (permission === 'camera') {
        await Camera.requestPermissions({ permissions: ['camera'] });
      } else if (permission === 'location') {
        await Geolocation.requestPermissions({ permissions: ['location', 'coarseLocation'] });
      } else if (permission === 'notifications') {
        await LocalNotifications.requestPermissions();
      }
      const snap = await getPermissionSnapshot();
      return { status: snap[permission], snapshot: snap };
    }
  }

  // Genuine browser runtime request (user-gesture triggered)
  if (permission === 'notifications') {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        await window.Notification.requestPermission();
      } catch {
        // ignore
      }
    }
    const snap = await getPermissionSnapshot();
    return { status: snap.notifications, snapshot: snap };
  }

  if (permission === 'camera') {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        stream.getTracks().forEach((t) => t.stop());
        const snap = await getPermissionSnapshot();
        return {
          status: snap.camera === 'prompt' ? 'granted' : snap.camera,
          snapshot: { ...snap, camera: snap.camera === 'prompt' ? 'granted' : snap.camera },
        };
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        const snap = await getPermissionSnapshot();
        const failedStatus: NativePermissionStatus =
          name === 'NotAllowedError' || name === 'PermissionDeniedError' ? 'permanently_denied' : 'denied';
        return {
          status: snap.camera === 'prompt' ? failedStatus : snap.camera,
          snapshot: { ...snap, camera: snap.camera === 'prompt' ? failedStatus : snap.camera },
        };
      }
    }
    const snap = await getPermissionSnapshot();
    return { status: 'unsupported', snapshot: snap };
  }

  if (permission === 'location') {
    if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
      const outcome = await new Promise<NativePermissionStatus>((resolve) => {
        navigator.geolocation.getCurrentPosition(
          () => resolve('granted'),
          (err) => resolve(err.code === 1 ? 'permanently_denied' : 'denied'),
          { enableHighAccuracy: true, timeout: 10000 }
        );
      });
      const snap = await getPermissionSnapshot();
      return {
        status: snap.location === 'prompt' ? outcome : snap.location,
        snapshot: { ...snap, location: snap.location === 'prompt' ? outcome : snap.location },
      };
    }
    const snap = await getPermissionSnapshot();
    return { status: 'unsupported', snapshot: snap };
  }

  const snap = await getPermissionSnapshot();
  return { status: 'unsupported', snapshot: snap };
}

export async function openDeviceAppSettings(
  kind: 'app' | 'notifications' = 'app'
): Promise<{ openedNative: boolean }> {
  if (isNativeAndroidApp()) {
    try {
      if (kind === 'notifications') {
        await MonikaNativePermissions.openNotificationSettings();
      } else {
        await MonikaNativePermissions.openAppSettings();
      }
      return { openedNative: true };
    } catch {
      return { openedNative: false };
    }
  }
  return { openedNative: false };
}

/**
 * Capture photo using official Capacitor Camera plugin on Android APK
 * (triggers Android CAMERA runtime permission only for Camera, or Android Photo Picker for Photos).
 */
export async function capturePhotoViaNativeCamera(
  source: 'CAMERA' | 'PHOTOS'
): Promise<{ dataUrl?: string; canceled?: boolean; permissionStatus?: NativePermissionStatus; error?: string }> {
  if (!isNativeAndroidApp()) {
    return { error: 'WEB_FALLBACK' };
  }
  try {
    if (source === 'CAMERA') {
      const perm = await requestRuntimePermission('camera');
      if (perm.status !== 'granted') {
        return { permissionStatus: perm.status, error: 'CAMERA_PERMISSION_DENIED' };
      }
    }
    const photo = await Camera.getPhoto({
      quality: 82,
      width: 1440,
      allowEditing: false,
      correctOrientation: true,
      resultType: CameraResultType.DataUrl,
      source: source === 'CAMERA' ? CameraSource.Camera : CameraSource.Photos,
    });
    if (!photo.dataUrl) {
      return { canceled: true };
    }
    return { dataUrl: photo.dataUrl };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/cancel/i.test(msg)) {
      return { canceled: true };
    }
    return { error: msg };
  }
}

/**
 * Pick PDF, Excel, CSV, or Images via official Android Photo Picker (API 33+) or Storage Access Framework (SAF).
 * Zero broad storage permissions required.
 */
export async function pickDocumentsNative(options: {
  mimeTypes?: string[];
  allowMultiple?: boolean;
  imagesOnly?: boolean;
}): Promise<{ supported: boolean; canceled?: boolean; files: PickedDocumentFile[]; error?: string }> {
  if (!isNativeAndroidApp()) {
    return { supported: false, files: [] };
  }
  try {
    const res = await MonikaNativePermissions.pickDocument(options);
    return {
      supported: true,
      canceled: Boolean(res.canceled),
      files: Array.isArray(res.files) ? res.files : [],
    };
  } catch (err) {
    return {
      supported: true,
      files: [],
      error: err instanceof Error ? err.message : 'Unable to open Android document picker',
    };
  }
}

export interface UnifiedGeoPosition {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
}

/**
 * Foreground GPS capture using official @capacitor/geolocation on Android APK
 * and navigator.geolocation on Web.
 */
export async function captureForegroundLocation(options?: {
  timeoutMs?: number;
  enableHighAccuracy?: boolean;
}): Promise<{
  ok: boolean;
  position?: UnifiedGeoPosition;
  permissionStatus?: NativePermissionStatus;
  error?: string;
}> {
  const timeout = options?.timeoutMs ?? 12000;
  const enableHighAccuracy = options?.enableHighAccuracy ?? true;

  if (isNativeAndroidApp()) {
    const perm = await requestRuntimePermission('location');
    if (perm.status !== 'granted') {
      return {
        ok: false,
        permissionStatus: perm.status,
        error:
          perm.status === 'permanently_denied'
            ? 'Location permission is blocked in Android Settings.'
            : 'Location permission was denied.',
      };
    }
    try {
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy,
        timeout,
        maximumAge: 10000,
      });
      return {
        ok: true,
        permissionStatus: 'granted',
        position: {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          timestamp: pos.timestamp || Date.now(),
        },
      };
    } catch (err) {
      return {
        ok: false,
        permissionStatus: 'granted',
        error: err instanceof Error ? err.message : 'Could not acquire GPS fix. Ensure phone GPS is turned ON.',
      };
    }
  }

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return { ok: false, permissionStatus: 'unsupported', error: 'Geolocation is unavailable on this device.' };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          ok: true,
          permissionStatus: 'granted',
          position: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: Math.round(pos.coords.accuracy || 0),
            timestamp: pos.timestamp || Date.now(),
          },
        }),
      (err) =>
        resolve({
          ok: false,
          permissionStatus: err.code === 1 ? 'permanently_denied' : 'denied',
          error: err.message || 'Location permission denied or GPS unavailable.',
        }),
      { enableHighAccuracy, timeout, maximumAge: 10000 }
    );
  });
}

/**
 * Foreground GPS watcher for explicit On-Duty tracking ONLY.
 * Returns a synchronous cleanup function.
 */
export function startForegroundLocationWatch(
  onPosition: (pos: UnifiedGeoPosition) => void,
  onError: (message: string, permissionStatus?: NativePermissionStatus) => void
): () => void {
  let active = true;

  if (isNativeAndroidApp()) {
    let nativeWatchId: string | null = null;
    void (async () => {
      const perm = await requestRuntimePermission('location');
      if (!active) return;
      if (perm.status !== 'granted') {
        onError(
          perm.status === 'permanently_denied'
            ? 'Location permission is blocked in Android Settings. Enable it under Settings → App Permissions & Privacy.'
            : 'Location permission denied. Live Duty GPS paused.',
          perm.status
        );
        return;
      }
      try {
        nativeWatchId = await Geolocation.watchPosition(
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 },
          (pos, err) => {
            if (!active) return;
            if (err) {
              onError(err.message || 'Unable to read GPS location.');
              return;
            }
            if (pos) {
              onPosition({
                lat: pos.coords.latitude,
                lng: pos.coords.longitude,
                accuracy: Math.round(pos.coords.accuracy || 0),
                timestamp: pos.timestamp || Date.now(),
              });
            }
          }
        );
      } catch (err) {
        if (active) {
          onError(err instanceof Error ? err.message : 'Unable to start native GPS watch.');
        }
      }
    })();

    return () => {
      active = false;
      if (nativeWatchId) {
        void Geolocation.clearWatch({ id: nativeWatchId }).catch(() => {});
      }
    };
  }

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    onError('Browser / device does not support Geolocation.', 'unsupported');
    return () => {};
  }

  const webWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      if (!active) return;
      onPosition({
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: Math.round(pos.coords.accuracy || 0),
        timestamp: pos.timestamp || Date.now(),
      });
    },
    (err) => {
      if (!active) return;
      onError(err.message || 'Location permission denied or unavailable.', err.code === 1 ? 'permanently_denied' : 'denied');
    },
    { enableHighAccuracy: true, maximumAge: 10000, timeout: 12000 }
  );

  return () => {
    active = false;
    navigator.geolocation.clearWatch(webWatchId);
  };
}

let androidNotifChannelReady = false;

/**
 * Send a genuine local device notification ONLY if user has granted permission.
 */
export async function deliverDeviceNotification(payload: {
  title: string;
  body: string;
}): Promise<boolean> {
  if (isNativeAndroidApp()) {
    try {
      const snap = await getPermissionSnapshot();
      if (snap.notifications !== 'granted') return false;
      if (!androidNotifChannelReady) {
        await LocalNotifications.createChannel({
          id: 'monika_erp_alerts',
          name: 'Monika Industries ERP Alerts',
          description: 'Order status, packing, delivery, payment & Admin alerts',
          importance: 4,
          vibration: true,
        });
        androidNotifChannelReady = true;
      }
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2147483000),
            title: payload.title,
            body: payload.body,
            channelId: 'monika_erp_alerts',
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
    try {
      new window.Notification(payload.title, {
        body: payload.body,
        icon: '/icon.svg',
      });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Open the phone's normal dialer using ACTION_DIAL on Android APK (never places silent calls).
 */
export async function openSafePhoneDialer(rawPhone: string): Promise<boolean> {
  const sanitized = String(rawPhone || '').replace(/[^0-9+#*]/g, '').trim();
  if (!sanitized) return false;
  if (isNativeAndroidApp()) {
    try {
      await MonikaNativePermissions.openDialer({ phone: sanitized });
      return true;
    } catch {
      // Fallback to tel: link
    }
  }
  if (typeof window !== 'undefined') {
    window.location.href = `tel:${sanitized}`;
    return true;
  }
  return false;
}

/**
 * Open Maps route / navigation via Android Maps intent on APK or Google Maps link on Web.
 */
export async function openSafeMapsNavigation(opts: {
  lat?: number;
  lng?: number;
  query?: string;
  label?: string;
}): Promise<boolean> {
  if (isNativeAndroidApp()) {
    try {
      await MonikaNativePermissions.openMapsNavigation(opts);
      return true;
    } catch {
      // fallback below
    }
  }
  if (typeof window !== 'undefined') {
    const url =
      typeof opts.lat === 'number' && typeof opts.lng === 'number' && !(opts.lat === 0 && opts.lng === 0)
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${opts.lat},${opts.lng}`)}`
        : opts.query
        ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(opts.query)}`
        : '';
    if (!url) return false;
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.click();
    return true;
  }
  return false;
}

/**
 * WebOTP API helper (zero READ_SMS permission — uses browser/Android SMS User Consent when supported).
 * Always safe alongside manual OTP input.
 */
export async function tryReadWebOtp(abortSignal?: AbortSignal): Promise<string | null> {
  if (typeof window === 'undefined' || !('OTPCredential' in window) || !navigator.credentials?.get) {
    return null;
  }
  try {
    const credential = (await navigator.credentials.get({
      otp: { transport: ['sms'] },
      signal: abortSignal,
    } as CredentialRequestOptions)) as { code?: string } | null;
    const code = credential?.code ? String(credential.code).replace(/\D/g, '').slice(0, 6) : '';
    return code.length === 6 ? code : null;
  } catch {
    return null;
  }
}

/**
 * Auto-refresh permission status whenever the user returns from Android System Settings or switches back to the app.
 */
export function subscribePermissionResumeSync(onResume: () => void): () => void {
  const cleanups: Array<() => void> = [];

  if (typeof document !== 'undefined') {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onResume();
    };
    document.addEventListener('visibilitychange', onVisibility);
    cleanups.push(() => document.removeEventListener('visibilitychange', onVisibility));
  }

  if (typeof window !== 'undefined') {
    const onFocus = () => onResume();
    window.addEventListener('focus', onFocus);
    cleanups.push(() => window.removeEventListener('focus', onFocus));
  }

  if (isCapacitorNative()) {
    let handlePromise: Promise<{ remove: () => Promise<void> }> | null = null;
    try {
      handlePromise = CapApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) onResume();
      });
    } catch {
      handlePromise = null;
    }
    cleanups.push(() => {
      if (handlePromise) {
        void handlePromise.then((h) => h.remove()).catch(() => {});
      }
    });
  }

  return () => {
    cleanups.forEach((fn) => fn());
  };
}
