import React, { useState } from 'react';
import { Check, Copy, FileText, MessageCircle, Phone, X } from 'lucide-react';
import {
  DesignerStudioConfig,
  ManagedTermsDocument,
  formatDisplayPhoneNumber,
} from '../../types/designerStudio';

interface ShopkeeperContactDisplayWidgetProps {
  studio: DesignerStudioConfig;
  managedTerms?: ManagedTermsDocument[];
  language?: 'en' | 'hi';
}

export const ShopkeeperContactDisplayWidget: React.FC<ShopkeeperContactDisplayWidgetProps> = ({
  studio,
  managedTerms = [],
  language = 'en',
}) => {
  const [copied, setCopied] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const [activeTermsDoc, setActiveTermsDoc] = useState<ManagedTermsDocument | null>(null);

  const sc = studio.shopkeeperContactDisplay;
  const sp = studio.shopkeeperPortalDesign;

  if (!sp.sections.contactSupport) return null;
  if (!sc.showContactNumber && !sc.showWhatsAppNumber && !sc.showOfficeNumber && !sc.showSupportNumber) {
    return null;
  }

  const visibilityClass =
    sc.desktopVisible && sc.mobileVisible
      ? 'block'
      : sc.desktopVisible && !sc.mobileVisible
      ? 'hidden md:block'
      : !sc.desktopVisible && sc.mobileVisible
      ? 'block md:hidden'
      : 'hidden';

  const alignClass =
    sc.alignment === 'CENTER' ? 'text-center items-center' : sc.alignment === 'RIGHT' ? 'text-right items-end' : 'text-left items-start';

  const primaryDigits = String(sc.primaryNumber || '').replace(/\D/g, '').slice(-10);
  const waDigits = String(sc.whatsappNumber || sc.primaryNumber || '').replace(/\D/g, '').slice(-10);

  const displayPrimary = formatDisplayPhoneNumber(sc.primaryNumber, sc.numberDisplayPattern);
  const displayWa = formatDisplayPhoneNumber(sc.whatsappNumber || sc.primaryNumber, sc.numberDisplayPattern);

  const handleCopy = () => {
    try {
      navigator.clipboard?.writeText(sc.primaryNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const shopkeeperTerms = managedTerms.filter((t) =>
    ['SHOPKEEPER_PORTAL', 'ORDER_PLACEMENT', 'PAYMENT', 'DELIVERY', 'RETURN_POLICY'].includes(t.scope)
  );

  return (
    <>
      <div
        className={`${visibilityClass} mb-4 p-3.5 border flex flex-col gap-2 transition-colors`}
        style={{
          backgroundColor: sc.backgroundColor || '#EEE5DA',
          borderRadius: `${sp.cardCornerRadiusPx ?? 14}px`,
          borderColor: studio.colors.borderColor || '#E5D8C8',
        }}
      >
        <div className={`w-full flex flex-col ${alignClass} gap-1.5`}>
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
            {sc.contactLabel} · {sc.contactName}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {sc.showContactNumber && sc.primaryNumber && (
              <span
                className="inline-flex items-center gap-1.5 font-mono"
                style={{
                  fontSize: `${sc.fontSizePx}px`,
                  fontWeight: Number(sc.fontWeight || 700),
                  color: sc.numberColor || '#0F2544',
                }}
              >
                {sc.showIcon && <Phone className="w-4 h-4 shrink-0" />}
                <span>{displayPrimary}</span>
              </span>
            )}
            {sc.showWhatsAppNumber && sc.whatsappNumber && (
              <span
                className="inline-flex items-center gap-1.5 font-mono text-emerald-800"
                style={{
                  fontSize: `${Math.max(12, sc.fontSizePx - 1)}px`,
                  fontWeight: Number(sc.fontWeight || 700),
                }}
              >
                {sc.showIcon && <MessageCircle className="w-4 h-4 shrink-0" />}
                <span>{displayWa}</span>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {sc.allowClickToCall && primaryDigits && (
              <a
                href={`tel:+91${primaryDigits}`}
                className="px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5"
                style={{
                  backgroundColor: sc.buttonStyle === 'SOLID' ? sp.buttonBgColor : 'transparent',
                  color: sc.buttonStyle === 'SOLID' ? sp.buttonTextColor : sc.numberColor,
                  border: sc.buttonStyle === 'OUTLINE' ? `1px solid ${sc.numberColor}` : 'none',
                }}
              >
                <Phone className="w-3.5 h-3.5" />
                {language === 'hi' ? 'कॉल करें' : 'Call Support'}
              </a>
            )}
            {sc.allowWhatsAppChat && waDigits && (
              <a
                href={`https://wa.me/91${waDigits}`}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
            )}
            {sc.allowCopyNumber && sc.primaryNumber && (
              <button
                type="button"
                onClick={handleCopy}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            )}
            {sc.allowShowContactDetails && (
              <button
                type="button"
                onClick={() => setShowDetails((v) => !v)}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
              >
                {showDetails ? 'Hide Details' : 'Contact Details'}
              </button>
            )}
            {sp.sections.termsAndConditions && shopkeeperTerms.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveTermsDoc(shopkeeperTerms[0])}
                className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                {language === 'hi' ? 'नियम व शर्तें' : 'Terms & Policy'}
              </button>
            )}
          </div>

          {showDetails && (
            <div className="w-full mt-2 pt-2 border-t border-slate-300/60 text-xs text-slate-700 space-y-1">
              {sc.showOfficeNumber && sc.officeNumber && (
                <div>
                  Office Desk:{' '}
                  <span className="font-mono font-bold">
                    {formatDisplayPhoneNumber(sc.officeNumber, sc.numberDisplayPattern)}
                  </span>
                </div>
              )}
              {sc.showSupportNumber && sc.supportNumber && (
                <div>
                  Support Line:{' '}
                  <span className="font-mono font-bold">
                    {formatDisplayPhoneNumber(sc.supportNumber, sc.numberDisplayPattern)}
                  </span>
                </div>
              )}
              <div className="text-[11px] text-slate-600">
                {language === 'hi' ? sc.supportNoticeHi || sc.supportNoticeEn : sc.supportNoticeEn}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Published Shopkeeper Terms Modal */}
      {activeTermsDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden max-h-[85vh] flex flex-col">
            <div className="bg-[#291810] text-white px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm">
                  {language === 'hi' ? activeTermsDoc.titleHi || activeTermsDoc.titleEn : activeTermsDoc.titleEn}
                </h3>
                <p className="text-[11px] text-slate-300">
                  Version v{activeTermsDoc.versionNumber} · Published Official Policy
                </p>
              </div>
              <button type="button" onClick={() => setActiveTermsDoc(null)} className="text-slate-300 hover:text-white cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-700">
              {shopkeeperTerms.length > 1 && (
                <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
                  {shopkeeperTerms.map((doc) => (
                    <button
                      key={doc.scope}
                      type="button"
                      onClick={() => setActiveTermsDoc(doc)}
                      className={`px-2.5 py-1 rounded-lg font-bold text-[11px] cursor-pointer ${
                        activeTermsDoc.scope === doc.scope
                          ? 'bg-[#0F2544] text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {doc.scope.replace(/_/g, ' ')}
                    </button>
                  ))}
                </div>
              )}
              {activeTermsDoc.sections.map((s) => (
                <div key={s.id} className="space-y-1">
                  <div className="font-bold text-slate-900">{s.heading}</div>
                  <p className="whitespace-pre-line leading-relaxed">{s.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
