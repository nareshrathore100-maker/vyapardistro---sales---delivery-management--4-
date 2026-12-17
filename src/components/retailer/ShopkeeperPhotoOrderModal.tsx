import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  FileImage,
  Minus,
  Plus,
  RotateCw,
  Search,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import type { Order, Product } from '../../types';
import {
  NativePermissionStatus,
  capturePhotoViaNativeCamera,
  getPermissionSnapshot,
  isNativeAndroidApp,
  pickDocumentsNative,
} from '../../services/androidPermissions';
import { PermissionRationaleModal } from '../common/PermissionRationaleModal';

interface ShopkeeperPhotoOrderModalProps {
  mode: 'UPLOAD' | 'CONVERT';
  order?: Order | null;
  retailerId: string;
  retailerName: string;
  onClose: () => void;
  onSuccess: (message: string) => void;
}

interface SelectedItemRow {
  productId: string;
  productName: string;
  company: string;
  unit: string;
  quantity: number;
}

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('vyapar_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export const ShopkeeperPhotoOrderModal: React.FC<ShopkeeperPhotoOrderModalProps> = ({
  mode,
  order,
  retailerId,
  retailerName,
  onClose,
  onSuccess,
}) => {
  const { products, language, refreshBootstrap } = useApp();
  const isHindi = language === 'hi';

  // Upload state
  const [uploadedPages, setUploadedPages] = useState<string[]>(() => {
    const rawPages = order?.originalPhotoPages?.length
      ? order.originalPhotoPages
      : order?.photoPages?.length
      ? order.photoPages
      : [];
    return rawPages.map((pg) => (typeof pg === 'string' ? pg : pg.imageDataUrl)).filter(Boolean);
  });
  const [uploadNotes, setUploadNotes] = useState(order?.packingNotes || '');
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);

  // Manual item selection state (ZERO OCR / ZERO AI)
  const [searchQuery, setSearchQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [selectedItems, setSelectedItems] = useState<SelectedItemRow[]>(() =>
    (order?.items || []).map((it) => {
      const prod = products.find((p) => p.id === it.productId);
      return {
        productId: it.productId,
        productName: it.productName,
        company: it.company || prod?.company || 'Monika',
        unit: it.unit || prod?.unit || 'Pcs',
        quantity: it.quantity || 1,
      };
    })
  );
  const [conversionNotes, setConversionNotes] = useState(order?.packingNotes || '');
  const [submitting, setSubmitting] = useState(false);
  const [camRationaleOpen, setCamRationaleOpen] = useState(false);
  const [camPermStatus, setCamPermStatus] = useState<NativePermissionStatus>('prompt');

  const handleNativeCameraOrderCapture = async () => {
    const snap = await getPermissionSnapshot();
    if (snap.camera !== 'granted') {
      setCamPermStatus(snap.camera);
      setCamRationaleOpen(true);
      return;
    }
    const res = await capturePhotoViaNativeCamera('CAMERA');
    if (res.dataUrl) {
      setUploadedPages((prev) => [...prev, res.dataUrl as string].slice(0, 8));
    }
  };

  const handleNativePhotoPickerSelect = async () => {
    const picked = await pickDocumentsNative({ imagesOnly: true, allowMultiple: true });
    if (picked.supported && !picked.canceled && picked.files.length > 0) {
      setUploadedPages((prev) => [...prev, ...picked.files.map((f) => f.dataUrl)].slice(0, 8));
    }
  };
  const [error, setError] = useState<string | null>(null);
  const [idempotencyKey] = useState(
    () => `photo_conv_${order?.id || retailerId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  );

  const activeProducts = useMemo(
    () => products.filter((p) => p.isActive !== false),
    [products]
  );

  const companies = useMemo(
    () => Array.from(new Set(activeProducts.map((p) => p.company || 'Other').filter(Boolean))).sort(),
    [activeProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeProducts
      .filter((p) => {
        if (brandFilter !== 'ALL' && (p.company || 'Other') !== brandFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          (p.company || '').toLowerCase().includes(q) ||
          (p.category || '').toLowerCase().includes(q) ||
          (p.productCode || '').toLowerCase().includes(q) ||
          (p.barcode || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 60);
  }, [activeProducts, searchQuery, brandFilter]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 8 - uploadedPages.length);
    if (files.length === 0) return;
    setError(null);
    files.forEach((file) => {
      if (file.size > 4 * 1024 * 1024) {
        setError(isHindi ? 'फ़ोटो 4MB से कम होनी चाहिए।' : 'Each photo must be under 4MB.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setUploadedPages((prev) => [...prev, reader.result as string].slice(0, 8));
        }
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const addProductRow = (p: Product) => {
    setSelectedItems((prev) => {
      const idx = prev.findIndex((r) => r.productId === p.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          productId: p.id,
          productName: p.name,
          company: p.company || 'Monika',
          unit: p.unit || 'Pcs',
          quantity: 1,
        },
      ];
    });
  };

  const updateRowQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setSelectedItems((prev) => prev.filter((r) => r.productId !== productId));
      return;
    }
    setSelectedItems((prev) =>
      prev.map((r) => (r.productId === productId ? { ...r, quantity: Math.floor(qty) } : r))
    );
  };

  const handleUploadSubmit = async () => {
    if (uploadedPages.length === 0) {
      setError(isHindi ? 'कृपया कम से कम 1 ऑर्डर फ़ोटो अपलोड करें।' : 'Please upload at least 1 order image.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const resp = await fetch('/api/orders', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          retailerId,
          orderMode: 'PHOTO',
          photoPages: uploadedPages.map((dataUrl, idx) => ({
            id: `pg_${Date.now()}_${idx + 1}`,
            pageNumber: idx + 1,
            imageDataUrl: dataUrl,
            capturedAt: new Date().toISOString(),
          })),
          notes: uploadNotes.trim() || undefined,
          items: [],
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to upload image order');
      }
      await refreshBootstrap();
      onSuccess(
        isHindi
          ? `फ़ोटो ऑर्डर ${data.order?.orderNumber || ''} सफलतापूर्वक अपलोड हो गया।`
          : `Image order ${data.order?.orderNumber || ''} uploaded successfully.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConvertSubmit = async () => {
    if (!order) return;
    if (selectedItems.length === 0) {
      setError(
        isHindi
          ? 'कृपया प्रोडक्ट मास्टर से कम से कम 1 आइटम चुनें।'
          : 'Please manually select at least 1 product from Product Master.'
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const resp = await fetch(`/api/orders/${encodeURIComponent(order.id)}/convert-photo-to-sales-order`, {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
        body: JSON.stringify({
          items: selectedItems.map((it) => ({
            productId: it.productId,
            quantity: it.quantity,
          })),
          notes: conversionNotes.trim() || undefined,
          idempotencyKey,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        throw new Error(data.error || 'Conversion failed');
      }
      await refreshBootstrap();
      onSuccess(
        isHindi
          ? `ऑर्डर ${order.orderNumber} सेल्स ऑर्डर में बदल गया और पैकर इनबॉक्स में भेज दिया गया।`
          : `Order ${order.orderNumber} converted to Sales Order and sent to Packer Inbox.`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to convert order');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
      <div className="bg-[var(--erp-surface)] border border-[var(--erp-border)] rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--erp-text)] flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#13A89E] shrink-0" />
              <span>
                {mode === 'UPLOAD'
                  ? isHindi
                    ? 'हैंडरिटन ऑर्डर फ़ोटो अपलोड करें'
                    : 'Upload Handwritten Order Image'
                  : isHindi
                  ? `फ़ोटो ऑर्डर को सेल्स ऑर्डर में बदलें — ${order?.orderNumber || ''}`
                  : `Convert Image to Sales Order — ${order?.orderNumber || ''}`}
              </span>
            </h3>
            <p className="text-[11px] text-[var(--erp-muted)] mt-0.5">
              {mode === 'UPLOAD'
                ? `${retailerName} · ${isHindi ? 'अपलोड की गई फ़ोटो ऑर्डर के साथ सुरक्षित रहेगी।' : 'Uploaded photo remains permanently attached to this order.'}`
                : isHindi
                ? 'बाईं ओर अपनी फ़ोटो देखकर दाईं ओर प्रोडक्ट मास्टर से मैन्युअल आइटम और मात्रा चुनें (कोई ऑटो-OCR नहीं)।'
                : 'View your uploaded order image on the left and manually pick products & quantities from Product Master on the right (manual selection only).'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-[var(--erp-border)] text-[var(--erp-muted)] hover:text-[var(--erp-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4">
          {error && (
            <div className="mb-3 px-3 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 text-xs font-semibold">
              {error}
            </div>
          )}

          {mode === 'UPLOAD' ? (
            <div className="space-y-4 max-w-2xl mx-auto text-xs">
              {isNativeAndroidApp() ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => void handleNativeCameraOrderCapture()}
                    className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed border-[#13A89E]/60 bg-[#13A89E]/8 hover:border-[#13A89E] cursor-pointer transition"
                  >
                    <Camera className="w-6 h-6 text-[#13A89E]" />
                    <span className="font-bold text-[var(--erp-text)]">
                      {isHindi ? 'कैमरा से पर्चा फोटो लें' : 'Take Order Photo (Camera)'}
                    </span>
                    <span className="text-[11px] text-[var(--erp-muted)]">
                      {isHindi ? 'आधिकारिक Android कैमरा अनुमति के साथ' : 'Official Android Camera permission'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleNativePhotoPickerSelect()}
                    className="flex flex-col items-center justify-center gap-2 p-5 rounded-xl border-2 border-dashed border-[var(--erp-border)] bg-[var(--erp-surface-2)]/70 hover:border-[#13A89E] cursor-pointer transition"
                  >
                    <Upload className="w-6 h-6 text-[#13A89E]" />
                    <span className="font-bold text-[var(--erp-text)]">
                      {isHindi ? 'Android फोटो पिकर से चुनें' : 'Select via Android Photo Picker'}
                    </span>
                    <span className="text-[11px] text-[var(--erp-muted)]">
                      {isHindi ? 'बिना पूरे स्टोरेज एक्सेस के (Max 8)' : 'No broad storage permission · Max 8'}
                    </span>
                  </button>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-xl border-2 border-dashed border-[var(--erp-border)] bg-[var(--erp-surface-2)]/70 hover:border-[#13A89E] cursor-pointer transition">
                  <Upload className="w-6 h-6 text-[#13A89E]" />
                  <span className="font-bold text-[var(--erp-text)]">
                    {isHindi ? 'ऑर्डर की फ़ोटो चुनें या कैमरा से खींचें (अधिकतम 8 पेज)' : 'Choose Order Photos or Capture from Camera (Max 8 Pages)'}
                  </span>
                  <span className="text-[11px] text-[var(--erp-muted)]">JPG / PNG / WebP · Max 4MB per image</span>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              )}

              {uploadedPages.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {uploadedPages.map((src, idx) => (
                    <div key={idx} className="relative rounded-xl overflow-hidden border border-[var(--erp-border)] bg-[var(--erp-surface-2)]">
                      <img src={src} alt={`Order page ${idx + 1}`} className="w-full h-32 object-cover" />
                      <button
                        type="button"
                        onClick={() => setUploadedPages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-slate-900/80 text-white hover:bg-rose-600 cursor-pointer"
                        title="Remove page"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      <div className="px-2 py-1 text-[10px] font-mono font-bold text-[var(--erp-muted)]">
                        Page {idx + 1}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div>
                <label className="block font-bold text-[var(--erp-text)] mb-1">
                  {isHindi ? 'नोट / टिप्पणी (वैकल्पिक)' : 'Order Notes / Remarks (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={uploadNotes}
                  onChange={(e) => setUploadNotes(e.target.value)}
                  placeholder={isHindi ? 'कोई विशेष निर्देश या ब्रांड नोट लिखें...' : 'Any urgent delivery note or brand instruction...'}
                  className="mi-input w-full"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* LEFT: Attached Order Photo Viewer */}
              <div className="lg:col-span-5 flex flex-col gap-2.5 border border-[var(--erp-border)] rounded-xl bg-[var(--erp-surface-2)] p-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-[var(--erp-text)] flex items-center gap-1.5">
                    <FileImage className="w-3.5 h-3.5 text-[#13A89E]" />
                    Attached Image ({uploadedPages.length} {uploadedPages.length === 1 ? 'page' : 'pages'})
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.6, +(z - 0.25).toFixed(2)))}
                      className="p-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] cursor-pointer"
                      title="Zoom Out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono text-[10px] px-1">{Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(2.5, +(z + 0.25).toFixed(2)))}
                      className="p-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] cursor-pointer"
                      title="Zoom In"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                      className="p-1.5 rounded-lg border border-[var(--erp-border)] bg-[var(--erp-surface)] cursor-pointer"
                      title="Rotate 90°"
                    >
                      <RotateCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-[260px] max-h-[420px] overflow-auto rounded-lg border border-[var(--erp-border)] bg-slate-950/90 flex items-center justify-center p-2">
                  {uploadedPages[activePhotoIdx] ? (
                    <img
                      src={uploadedPages[activePhotoIdx]}
                      alt={`Attached order page ${activePhotoIdx + 1}`}
                      style={{
                        transform: `scale(${zoom}) rotate(${rotation}deg)`,
                        transformOrigin: 'center center',
                      }}
                      className="max-w-full max-h-[380px] object-contain transition-transform"
                    />
                  ) : (
                    <div className="text-xs text-slate-400">No attached photo preview available</div>
                  )}
                </div>

                {uploadedPages.length > 1 && (
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {uploadedPages.map((pg, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setActivePhotoIdx(idx)}
                        className={`shrink-0 rounded-lg overflow-hidden border-2 cursor-pointer ${
                          activePhotoIdx === idx ? 'border-[#13A89E]' : 'border-transparent opacity-70'
                        }`}
                      >
                        <img src={pg} alt={`Page ${idx + 1}`} className="w-12 h-12 object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* RIGHT: Manual Product Master Selection + Editable Items List */}
              <div className="lg:col-span-7 flex flex-col gap-3 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-8 relative">
                    <Search className="w-3.5 h-3.5 text-[var(--erp-muted)] absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={
                        isHindi
                          ? 'प्रोडक्ट नाम, कंपनी / ब्रांड या कोड से खोजें...'
                          : 'Search Product Master by name, company/brand or code...'
                      }
                      className="mi-input w-full pl-8"
                    />
                  </div>
                  <select
                    value={brandFilter}
                    onChange={(e) => setBrandFilter(e.target.value)}
                    className="sm:col-span-4 mi-input font-semibold"
                  >
                    <option value="ALL">{isHindi ? 'सभी कंपनी / ब्रांड' : 'All Companies / Brands'}</option>
                    {companies.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Product Master picker list */}
                <div className="border border-[var(--erp-border)] rounded-xl overflow-hidden">
                  <div className="px-3 py-1.5 bg-[var(--erp-surface-2)] border-b border-[var(--erp-border)] font-bold text-[11px] text-[var(--erp-muted)] flex justify-between">
                    <span>Product Master ({filteredProducts.length})</span>
                    <span>Click + Add to include</span>
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-[var(--erp-border)]">
                    {filteredProducts.map((p) => {
                      const existing = selectedItems.find((r) => r.productId === p.id);
                      return (
                        <div
                          key={p.id}
                          className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-[var(--erp-surface-2)]/60"
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--erp-text)] truncate">{p.name}</div>
                            <div className="text-[10px] text-[var(--erp-muted)]">
                              {p.company || 'Monika'} · {p.category || 'FMCG'} · Unit: {p.unit}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => addProductRow(p)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 ${
                              existing
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
                                : 'bg-[#13A89E] text-white hover:bg-[#0f8c84]'
                            }`}
                          >
                            <Plus className="w-3 h-3" />
                            <span>{existing ? `Added (${existing.quantity})` : 'Add'}</span>
                          </button>
                        </div>
                      );
                    })}
                    {filteredProducts.length === 0 && (
                      <div className="p-4 text-center text-[var(--erp-muted)]">No matching products found.</div>
                    )}
                  </div>
                </div>

                {/* Selected Items Editable Table */}
                <div className="border border-[var(--erp-border)] rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-[var(--erp-surface-2)] border-b border-[var(--erp-border)] flex items-center justify-between">
                    <span className="font-bold text-[var(--erp-text)]">
                      {isHindi ? 'चुने गए आइटम' : 'Selected Sales Order Items'} ({selectedItems.length})
                    </span>
                    <span className="font-mono text-[11px] text-[#13A89E] font-bold">
                      Total Qty: {selectedItems.reduce((s, r) => s + r.quantity, 0)}
                    </span>
                  </div>
                  {selectedItems.length === 0 ? (
                    <div className="p-5 text-center text-[var(--erp-muted)]">
                      {isHindi
                        ? 'ऊपर से प्रोडक्ट खोजकर जोड़ें।'
                        : 'Search Product Master above and add items from your uploaded image.'}
                    </div>
                  ) : (
                    <div className="max-h-52 overflow-y-auto divide-y divide-[var(--erp-border)]">
                      {selectedItems.map((row) => (
                        <div key={row.productId} className="px-3 py-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-semibold text-[var(--erp-text)] truncate">{row.productName}</div>
                            <div className="text-[10px] text-[var(--erp-muted)]">
                              {row.company} · {row.unit}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateRowQty(row.productId, row.quantity - 1)}
                              className="w-7 h-7 rounded-lg border border-[var(--erp-border)] flex items-center justify-center hover:bg-[var(--erp-surface-2)] cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={1}
                              value={row.quantity}
                              onChange={(e) => updateRowQty(row.productId, Math.max(1, Number(e.target.value) || 1))}
                              className="w-14 text-center mi-input !py-1 font-mono font-bold"
                            />
                            <button
                              type="button"
                              onClick={() => updateRowQty(row.productId, row.quantity + 1)}
                              className="w-7 h-7 rounded-lg border border-[var(--erp-border)] flex items-center justify-center hover:bg-[var(--erp-surface-2)] cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateRowQty(row.productId, 0)}
                              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                              title="Remove item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-bold text-[var(--erp-text)] mb-1">
                    {isHindi ? 'पैकिंग / ऑर्डर नोट (वैकल्पिक)' : 'Packing / Conversion Note (Optional)'}
                  </label>
                  <input
                    type="text"
                    value={conversionNotes}
                    onChange={(e) => setConversionNotes(e.target.value)}
                    placeholder={isHindi ? 'कोई अतिरिक्त जानकारी...' : 'Optional instruction for warehouse packer...'}
                    className="mi-input w-full"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[var(--erp-border)] bg-[var(--erp-surface-2)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[11px] text-[var(--erp-muted)]">
            {mode === 'CONVERT'
              ? isHindi
                ? 'मूल फ़ोटो स्थायी रूप से संलग्न रहेगी और ऑर्डर पैकर इनबॉक्स में पहुँच जाएगा।'
                : 'Original handwritten image stays safely attached; order enters common Packer Inbox.'
              : isHindi
              ? 'अपलोड के बाद आप डे-क्लोजिंग से पहले इसे सेल्स ऑर्डर में बदल सकते हैं।'
              : 'You can convert this image order into an item-wise Sales Order before day closing.'}
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} disabled={submitting} className="mi-btn-outline px-3.5 py-2">
              {isHindi ? 'बंद करें' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={submitting || (mode === 'UPLOAD' ? uploadedPages.length === 0 : selectedItems.length === 0)}
              onClick={() => void (mode === 'UPLOAD' ? handleUploadSubmit() : handleConvertSubmit())}
              className="mi-btn-primary px-4 py-2 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {submitting
                  ? isHindi
                    ? 'सेव हो रहा है...'
                    : 'Saving...'
                  : mode === 'UPLOAD'
                  ? isHindi
                    ? 'फ़ोटो ऑर्डर सबमिट करें'
                    : 'Submit Image Order'
                  : isHindi
                  ? 'सेल्स ऑर्डर कन्फर्म व सेव करें'
                  : 'Confirm & Save Sales Order'}
              </span>
            </button>
          </div>
        </div>
      </div>
      <PermissionRationaleModal
        isOpen={camRationaleOpen}
        permission="camera"
        status={camPermStatus}
        featureTitleEn="Camera Permission for Order Image"
        featureTitleHi="ऑर्डर फोटो लेने के लिए कैमरा अनुमति"
        onGranted={() => {
          setCamRationaleOpen(false);
          void capturePhotoViaNativeCamera('CAMERA').then((res) => {
            if (res.dataUrl) {
              setUploadedPages((prev) => [...prev, res.dataUrl as string].slice(0, 8));
            }
          });
        }}
        onDismiss={() => setCamRationaleOpen(false)}
      />
    </div>
  );
};
