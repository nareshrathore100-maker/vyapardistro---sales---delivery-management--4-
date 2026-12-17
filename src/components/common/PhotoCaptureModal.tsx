import React, { useState, useRef, useEffect } from 'react';
import { Camera, Upload, X, Check, RotateCcw, Smartphone, Settings } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  NativePermissionStatus,
  capturePhotoViaNativeCamera,
  getPermissionSnapshot,
  isNativeAndroidApp,
  openDeviceAppSettings,
} from '../../services/androidPermissions';
import { PermissionRationaleModal } from './PermissionRationaleModal';

interface PhotoCaptureModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  onCapture: (dataUrl: string) => void;
  onClose: () => void;
  samplePhotos?: string[];
}

export const PhotoCaptureModal: React.FC<PhotoCaptureModalProps> = ({
  isOpen,
  title,
  subtitle,
  onCapture,
  onClose,
}) => {
  const { language } = useApp();
  const isHindi = language === 'hi';
  const [activeTab, setActiveTab] = useState<'upload' | 'camera'>('upload');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraBlocked, setCameraBlocked] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [rationaleOpen, setRationaleOpen] = useState(false);
  const [rationaleStatus, setRationaleStatus] = useState<NativePermissionStatus>('prompt');
  const [pendingAction, setPendingAction] = useState<'LIVE_CAMERA' | 'NATIVE_CAMERA' | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      setPreviewUrl(null);
      setCameraError(null);
      setCameraBlocked(false);
      setUploadError(null);
      setRationaleOpen(false);
      setPendingAction(null);
      setActiveTab('upload');
    }
    return () => stopCamera();
  }, [isOpen]);

  const compressImageDataUrl = (rawDataUrl: string): Promise<string> =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1280;
        let w = img.width || 1280;
        let h = img.height || 960;
        if (w > maxSide || h > maxSide) {
          if (w >= h) {
            h = Math.round((h * maxSide) / w);
            w = maxSide;
          } else {
            w = Math.round((w * maxSide) / h);
            h = maxSide;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      };
      img.onerror = () => resolve(rawDataUrl);
      img.src = rawDataUrl;
    });

  const launchNativeAndroidCamera = async () => {
    setUploadError(null);
    setCameraError(null);
    setCameraBlocked(false);
    const res = await capturePhotoViaNativeCamera('CAMERA');
    if (res.dataUrl) {
      const compressed = await compressImageDataUrl(res.dataUrl);
      setPreviewUrl(compressed);
      return;
    }
    if (res.canceled) return;
    if (res.permissionStatus === 'permanently_denied') {
      setCameraBlocked(true);
      setCameraError(
        isHindi
          ? 'Android सेटिंग्स में कैमरा अनुमति ब्लॉक है। कृपया सेटिंग्स से चालू करें या गैलरी से फोटो चुनें।'
          : 'Camera permission is blocked in Android Settings. Enable it in Phone Settings or pick a photo from Gallery.'
      );
      return;
    }
    if (res.error === 'CAMERA_PERMISSION_DENIED') {
      setCameraError(
        isHindi
          ? 'कैमरा अनुमति नहीं मिली। आप पुनः प्रयास कर सकते हैं या गैलरी से फोटो चुन सकते हैं।'
          : 'Camera permission was denied. You can retry or upload a photo from Gallery.'
      );
    }
  };

  const launchNativeAndroidPhotoPicker = async () => {
    setUploadError(null);
    const res = await capturePhotoViaNativeCamera('PHOTOS');
    if (res.dataUrl) {
      const compressed = await compressImageDataUrl(res.dataUrl);
      setPreviewUrl(compressed);
    } else if (res.error && res.error !== 'WEB_FALLBACK' && !res.canceled) {
      setUploadError(res.error);
    }
  };

  const startWebLiveCamera = async () => {
    setCameraError(null);
    setCameraBlocked(false);
    setUploadError(null);
    setActiveTab('camera');
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          isHindi
            ? 'लाइव वेबकैम उपलब्ध नहीं है। कृपया "कैमरा / फाइल" विकल्प से मोबाइल कैमरा या फोटो चुनें।'
            : 'Live webcam is unavailable. Please use "Camera / Gallery" to capture or upload an image.'
        );
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 100);
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraBlocked(true);
      }
      setCameraError(
        isHindi
          ? 'कैमरा अनुमति नहीं मिली। कृपया सेटिंग्स में अनुमति दें या गैलरी से फोटो अपलोड करें।'
          : 'Camera permission was denied. Enable it in settings or upload a photo from your device.'
      );
    }
  };

  const requestCameraContextually = async (action: 'LIVE_CAMERA' | 'NATIVE_CAMERA') => {
    const snap = await getPermissionSnapshot();
    if (snap.camera === 'granted') {
      if (action === 'NATIVE_CAMERA' && isNativeAndroidApp()) {
        await launchNativeAndroidCamera();
      } else if (action === 'NATIVE_CAMERA') {
        mobileCameraInputRef.current?.click();
      } else {
        await startWebLiveCamera();
      }
      return;
    }
    setRationaleStatus(snap.camera);
    setPendingAction(action);
    setRationaleOpen(true);
  };

  const captureFromVideo = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement('canvas');
    const vw = videoRef.current.videoWidth || 640;
    const vh = videoRef.current.videoHeight || 480;
    const scale = Math.min(1, 1280 / Math.max(vw, vh));
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      setPreviewUrl(dataUrl);
      stopCamera();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(file.type.toLowerCase())) {
      setUploadError(
        isHindi
          ? 'केवल असली फोटो (JPG, PNG या WebP) अपलोड की जा सकती है।'
          : 'Only real photo formats (JPG, PNG, or WebP) are supported.'
      );
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError(
        isHindi ? 'फोटो साइज 10 MB से कम होना चाहिए।' : 'Photo file size must be under 10 MB.'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const compressed = await compressImageDataUrl(reader.result);
        setPreviewUrl(compressed);
        stopCamera();
      }
    };
    reader.readAsDataURL(file);
  };

  if (!isOpen) return null;

  const isAndroidApk = isNativeAndroidApp();

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-3 sm:p-4">
        <div className="w-full max-w-lg rounded-xl bg-[var(--erp-surface)] border border-[var(--erp-border)] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col mi-animate-in">
          {/* Modal Header */}
          <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 border-b border-[var(--erp-border)]">
            <div className="min-w-0 pr-2">
              <h3 className="text-sm sm:text-base font-bold text-[var(--erp-text)] flex items-center gap-2 truncate">
                <Camera className="w-4 h-4 text-[var(--erp-role-accent)] shrink-0" />
                <span className="truncate">{title}</span>
              </h3>
              {subtitle && <p className="text-xs text-[var(--erp-muted)] mt-0.5 truncate">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-[var(--erp-surface-2)] text-[var(--erp-muted)] hover:text-[var(--erp-text)] flex items-center justify-center transition cursor-pointer shrink-0"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 sm:p-5 overflow-y-auto">
            {previewUrl ? (
              <div className="space-y-4">
                <div className="relative rounded-xl overflow-hidden border border-[var(--erp-border)] bg-slate-950 aspect-4/3 flex items-center justify-center">
                  <img src={previewUrl} alt="Captured proof preview" className="w-full h-full object-contain" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setPreviewUrl(null)}
                    className="min-h-[42px] px-4 py-2 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-semibold text-xs sm:text-sm hover:border-[var(--erp-role-accent)] flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <RotateCcw className="w-4 h-4" /> {isHindi ? 'फिर से लें' : 'Retake'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onCapture(previewUrl);
                      onClose();
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-lg bg-[var(--erp-success)] text-white font-semibold text-xs sm:text-sm hover:opacity-90 flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <Check className="w-4 h-4" /> {isHindi ? 'फोटो सेव करें' : 'Confirm Photo'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-1.5 bg-[var(--erp-surface-2)] p-1 rounded-lg border border-[var(--erp-border)] text-xs font-semibold">
                  <button
                    type="button"
                    onClick={() => {
                      stopCamera();
                      setActiveTab('upload');
                    }}
                    className={`min-h-[38px] rounded-md py-1.5 px-2.5 transition flex items-center justify-center gap-1.5 cursor-pointer ${
                      activeTab === 'upload'
                        ? 'bg-[var(--erp-surface)] text-[var(--erp-role-accent)] shadow-xs'
                        : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
                    }`}
                  >
                    <Upload className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isHindi ? 'कैमरा / गैलरी' : 'Camera / Gallery'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void requestCameraContextually(isAndroidApk ? 'NATIVE_CAMERA' : 'LIVE_CAMERA')
                    }
                    className={`min-h-[38px] rounded-md py-1.5 px-2.5 transition flex items-center justify-center gap-1.5 cursor-pointer ${
                      activeTab === 'camera'
                        ? 'bg-[var(--erp-surface)] text-[var(--erp-role-accent)] shadow-xs'
                        : 'text-[var(--erp-muted)] hover:text-[var(--erp-text)]'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{isHindi ? 'लाइव कैमरा' : 'Live Camera'}</span>
                  </button>
                </div>

                {uploadError && (
                  <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-700 dark:text-rose-300 font-medium">
                    {uploadError}
                  </div>
                )}

                {activeTab === 'upload' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => void requestCameraContextually('NATIVE_CAMERA')}
                      className="cursor-pointer rounded-xl border-2 border-dashed border-[var(--erp-role-accent)]/50 bg-[var(--erp-role-soft)] hover:border-[var(--erp-role-accent)] p-4 text-center flex flex-col items-center justify-center gap-2 min-h-[120px] transition"
                    >
                      <Smartphone className="w-6 h-6 text-[var(--erp-role-accent)]" />
                      <span className="text-xs font-bold text-[var(--erp-text)]">
                        {isHindi ? 'मोबाइल कैमरा से खींचें' : 'Capture with Camera'}
                      </span>
                      <span className="text-[11px] text-[var(--erp-muted)]">
                        {isHindi ? 'रियर कैमरा (ऑटो-कम्प्रेस्ड)' : 'Rear camera · Auto-compressed'}
                      </span>
                    </button>
                    <input
                      ref={mobileCameraInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      className="hidden"
                      onChange={handleFileUpload}
                    />

                    {isAndroidApk ? (
                      <button
                        type="button"
                        onClick={() => void launchNativeAndroidPhotoPicker()}
                        className="cursor-pointer rounded-xl border-2 border-dashed border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[var(--erp-role-accent)] p-4 text-center flex flex-col items-center justify-center gap-2 min-h-[120px] transition"
                      >
                        <Upload className="w-6 h-6 text-[var(--erp-muted)]" />
                        <span className="text-xs font-bold text-[var(--erp-text)]">
                          {isHindi ? 'Android फोटो पिकर से चुनें' : 'Pick from Gallery (Photo Picker)'}
                        </span>
                        <span className="text-[11px] text-[var(--erp-muted)]">
                          {isHindi ? 'कोई स्टोरेज अनुमति आवश्यक नहीं' : 'No broad storage permission needed'}
                        </span>
                      </button>
                    ) : (
                      <label className="cursor-pointer rounded-xl border-2 border-dashed border-[var(--erp-border)] bg-[var(--erp-surface-2)] hover:border-[var(--erp-role-accent)] p-4 text-center flex flex-col items-center justify-center gap-2 min-h-[120px] transition">
                        <Upload className="w-6 h-6 text-[var(--erp-muted)]" />
                        <span className="text-xs font-bold text-[var(--erp-text)]">
                          {isHindi ? 'गैलरी / फाइल चुनें' : 'Upload from Gallery'}
                        </span>
                        <span className="text-[11px] text-[var(--erp-muted)]">JPG, PNG, WebP · Max 10 MB</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={handleFileUpload}
                        />
                      </label>
                    )}
                  </div>
                )}

                {activeTab === 'camera' && (
                  <div className="space-y-3">
                    {cameraError ? (
                      <div className="space-y-3">
                        <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 p-3.5 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                          {cameraError}
                        </div>
                        {cameraBlocked && isAndroidApk && (
                          <button
                            type="button"
                            onClick={() => void openDeviceAppSettings('app')}
                            className="w-full min-h-[42px] cursor-pointer rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface-2)] text-[var(--erp-text)] font-semibold text-xs flex items-center justify-center gap-2 py-2.5"
                          >
                            <Settings className="w-4 h-4" />
                            {isHindi ? 'फोन सेटिंग्स खोलें' : 'Open Phone Settings'}
                          </button>
                        )}
                        <label className="w-full min-h-[42px] cursor-pointer rounded-lg bg-[var(--erp-role-accent)] text-white font-semibold text-xs flex items-center justify-center gap-2 py-2.5">
                          <Upload className="w-4 h-4" />
                          {isHindi ? 'गैलरी से फोटो चुनें' : 'Choose Photo from Gallery'}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={handleFileUpload}
                          />
                        </label>
                      </div>
                    ) : (
                      <div className="relative rounded-xl overflow-hidden bg-black aspect-4/3 flex items-center justify-center">
                        <video ref={videoRef} className="w-full h-full object-cover" autoPlay playsInline muted />
                        {cameraActive && (
                          <button
                            type="button"
                            onClick={captureFromVideo}
                            className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-white text-slate-900 font-bold px-5 min-h-[42px] py-2 rounded-full shadow-lg flex items-center gap-2 hover:bg-slate-100 transition active:scale-95 cursor-pointer text-xs"
                          >
                            <Camera className="w-4 h-4 text-slate-900" />
                            {isHindi ? 'फोटो क्लिक करें' : 'Take Photo'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <PermissionRationaleModal
        isOpen={rationaleOpen}
        permission="camera"
        status={rationaleStatus}
        featureTitleEn={title}
        featureTitleHi={title}
        onGranted={() => {
          const action = pendingAction;
          setRationaleOpen(false);
          setPendingAction(null);
          if (action === 'NATIVE_CAMERA' && isNativeAndroidApp()) {
            void launchNativeAndroidCamera();
          } else if (action === 'NATIVE_CAMERA') {
            mobileCameraInputRef.current?.click();
          } else {
            void startWebLiveCamera();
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
