import React, { useMemo } from 'react';
import {
  X,
  ShieldCheck,
  Package,
  ShoppingBag,
  ArrowRight,
  ArrowLeft,
  Building2,
  Tag,
  Layers,
} from 'lucide-react';
import { Product } from '../../types';
import { SafeImage } from '../common/SafeImage';

interface ProductDetailModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenLogin: () => void;
  isHindi: boolean;
  allProducts?: Product[];
  onSelectProduct?: (product: Product) => void;
  onBackToCompany?: (companyName: string) => void;
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  isOpen,
  onClose,
  onOpenLogin,
  isHindi,
  allProducts = [],
  onSelectProduct,
  onBackToCompany,
}) => {
  const relatedProducts = useMemo(() => {
    if (!product || allProducts.length === 0) return [];
    const sameCompany = allProducts.filter(
      (p) =>
        p.id !== product.id &&
        ((p.company && product.company && p.company.toLowerCase() === product.company.toLowerCase()) ||
          (p.category && product.category && p.category === product.category))
    );
    return sameCompany.slice(0, 4);
  }, [product, allProducts]);

  if (!isOpen || !product) return null;

  const isUnavailable = product.availability && product.availability !== 'AVAILABLE';
  const companyName = product.company || product.brand || 'Monika Industries';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#291810]/80 p-3 sm:p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-3xl bg-[#FFFFFF] rounded-2xl shadow-2xl border border-[#E5D8C8] overflow-hidden mi-animate-in"
      >
        {/* Top Bar — Dark Chocolate Luxury */}
        <div className="bg-[#3B241B] px-5 sm:px-6 py-4 text-[#F6F1E8] flex items-center justify-between border-b border-[#C9A06A]/30">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src="/icon.svg"
              alt="Monika Industries"
              className="w-8 h-8 rounded-lg border border-[#C9A06A]/40 bg-[#291810] shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#E5C493]">
                <Building2 className="w-3 h-3 shrink-0" />
                <span className="truncate">{companyName}</span>
              </div>
              <p className="text-xs text-[#E8D5BD] truncate">
                {product.category?.replace(/_/g, ' ')}
                {product.productCode ? ` · ${product.productCode}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onBackToCompany && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBackToCompany(companyName);
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#C9A06A]/40 text-[11px] font-semibold text-[#E8D5BD] hover:text-white hover:bg-white/10 transition cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{isHindi ? 'कंपनी पर वापस' : 'Back to Company'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="w-9 h-9 rounded-lg text-[#E8D5BD] hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Editorial Product Detail Body */}
        <div className="p-5 sm:p-6 max-h-[84vh] overflow-y-auto bg-[#F6F1E8]/55 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-6 items-start">
            {/* Large Product Photograph Frame */}
            <div className="sm:col-span-5">
              <div className="aspect-square w-full rounded-xl overflow-hidden bg-[#FFFFFF] border border-[#E5D8C8] shadow-xs">
                <SafeImage
                  src={product.imageUrl}
                  alt={product.name}
                  company={companyName}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>

            {/* Product Specification & Retailer CTA (Commercial selling rates strictly hidden) */}
            <div className="sm:col-span-7 space-y-4">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#9A7240]">
                  <Tag className="w-3 h-3" />
                  <span>{companyName}</span>
                </div>
                <h3 className="font-editorial text-2xl font-semibold text-[#29221E] leading-snug">
                  {product.name}
                </h3>
                {product.hindiName && (
                  <p className="text-sm text-[#786C62]">{product.hindiName}</p>
                )}
                {product.description && (
                  <p className="text-xs text-[#786C62] leading-relaxed pt-1">
                    {product.description}
                  </p>
                )}
              </div>

              {/* Publicly Safe Specification Cards: MRP, Size/Weight, Packaging Info */}
              <div className="grid grid-cols-2 gap-3">
                {typeof product.mrp === 'number' && product.mrp > 0 && (
                  <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#E5D8C8]">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-[#786C62] mb-1">
                      {isHindi ? 'अधिकतम खुदरा मूल्य (MRP)' : 'Indicative MRP'}
                    </div>
                    <p className="text-lg font-bold text-[#3B241B] font-mono tabular-nums">
                      ₹{product.mrp}
                    </p>
                    <p className="text-[10px] text-[#786C62] mt-0.5">
                      {isHindi ? 'व्यापार दरें लॉगिन के बाद' : 'Trade rates visible after login'}
                    </p>
                  </div>
                )}

                <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#E5D8C8]">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#786C62] mb-1">
                    <Package className="w-3.5 h-3.5 text-[#C9A06A]" />
                    <span>{isHindi ? 'पैकिंग जानकारी' : 'Packaging Info'}</span>
                  </div>
                  <p className="text-sm font-bold text-[#29221E] font-mono tabular-nums">
                    {product.casePack
                      ? `1 Case = ${product.casePack} ${product.unit || 'Pcs'}`
                      : product.packingSize || product.unit || 'Standard Pack'}
                  </p>
                  {(product.packingSize || product.packingDetails) && (
                    <p className="text-[11px] text-[#786C62] mt-0.5">
                      {product.packingSize || product.packingDetails}
                    </p>
                  )}
                </div>

                <div className="p-3.5 rounded-xl bg-[#FFFFFF] border border-[#E5D8C8] col-span-2 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs text-[#786C62]">
                    <ShieldCheck className="w-4 h-4 text-[#C9A06A] shrink-0" />
                    <span className="font-semibold text-[#29221E]">
                      {isHindi ? 'आपूर्ति स्थिति' : 'Supply Status'}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-bold ${
                      isUnavailable ? 'text-[#9E3229]' : 'text-[#2F6F4E]'
                    }`}
                  >
                    {isUnavailable
                      ? isHindi
                        ? 'अस्थायी अनुपलब्ध'
                        : 'Temporarily Unavailable'
                      : isHindi
                      ? 'ऑर्डर हेतु उपलब्ध'
                      : 'Available for Verified Retailers'}
                  </span>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#3B241B] text-[#F6F1E8] border border-[#C9A06A]/35 space-y-3">
                <p className="text-xs text-[#E8D5BD] leading-relaxed">
                  {isHindi
                    ? 'अधिकृत व्यापार दरें देखने, कार्टन या लूज़ पीस में ऑर्डर बुक करने व डिलीवरी ट्रैक करने के लिए अपने दुकानदार पोर्टल में लॉगिन करें।'
                    : 'Sign in to your authorized Shopkeeper Portal to view wholesale trade rates, order Cartons or Loose Pieces, and track beat delivery.'}
                </p>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenLogin();
                    }}
                    className="flex-1 min-h-[44px] py-2.5 px-4 rounded-lg bg-[#C9A06A] hover:bg-[#E5C493] text-[#291810] font-bold text-xs transition flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>{isHindi ? 'ऑर्डर हेतु लॉगिन करें' : 'Login to Place Order'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  {onBackToCompany && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onBackToCompany(companyName);
                      }}
                      className="sm:hidden min-h-[44px] px-4 rounded-lg border border-[#C9A06A]/45 text-[#F6F1E8] font-semibold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>{isHindi ? 'कंपनी' : 'Company'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Related / Similar Products from Real Catalogue */}
          {relatedProducts.length > 0 && (
            <div className="pt-4 border-t border-[#E5D8C8]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#C9A06A]" />
                  <h4 className="font-editorial text-base font-semibold text-[#3B241B]">
                    {isHindi ? 'संबंधित एवं समान उत्पाद' : 'Related & Similar Products'}
                  </h4>
                </div>
                {onBackToCompany && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onBackToCompany(companyName);
                    }}
                    className="text-xs font-semibold text-[#5A3828] hover:text-[#3B241B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <span>{isHindi ? 'सभी देखें' : 'View Similar Products'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {relatedProducts.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={() => onSelectProduct?.(rel)}
                    className="text-left rounded-xl bg-[#FFFFFF] border border-[#E5D8C8] hover:border-[#C9A06A] overflow-hidden transition group cursor-pointer"
                  >
                    <div className="aspect-square bg-[#EEE5DA]/50 overflow-hidden">
                      <SafeImage
                        src={rel.imageUrl}
                        alt={rel.name}
                        company={rel.company}
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    </div>
                    <div className="p-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#9A7240] truncate">
                        {rel.company || rel.brand}
                      </p>
                      <p className="text-xs font-semibold text-[#29221E] line-clamp-2 mt-0.5 leading-snug">
                        {rel.name}
                      </p>
                      {typeof rel.mrp === 'number' && rel.mrp > 0 && (
                        <p className="text-[11px] font-bold text-[#3B241B] font-mono tabular-nums mt-1">
                          MRP ₹{rel.mrp}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
