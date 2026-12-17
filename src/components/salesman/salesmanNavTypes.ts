import type {
  FieldKycStatus,
  Retailer,
  ShopKycRequestStatus,
  ShopProfileUpdateStatus,
  VisitResultType,
} from '../../types';

export type SalesmanPrimaryTab = 'HOME' | 'MY_BEAT' | 'ALL_SHOPS' | 'ORDERS' | 'MORE';

export type SalesmanSubSection =
  | 'NONE'
  | 'PAYMENTS'
  | 'VISIT_HISTORY'
  | 'FOLLOW_UPS'
  | 'SHOP_KYC_LIST'
  | 'PRODUCT_ISSUES'
  | 'EXPIRY_REPORTS'
  | 'DAY_CLOSING'
  | 'REPORTS'
  | 'OFFLINE_SYNC'
  | 'ASSIGNED_TASKS'
  | 'EXPENSES'
  | 'TEAM_CHAT'
  | 'ANNOUNCEMENTS'
  | 'HR_ACCOUNT'
  | 'PERMISSIONS';

export type SalesmanOrderSubTab =
  | 'NEW_ORDER'
  | 'HARD_BOOK_PHOTO'
  | 'HARD_BOOK_MANUAL'
  | 'REPEAT_ORDER'
  | 'TRACK_ORDERS';

export const NO_ORDER_OUTCOME_OPTIONS: Array<{
  value: VisitResultType;
  labelEn: string;
  labelHi: string;
  suggestCallback?: boolean;
}> = [
  { value: 'SHOP_CLOSED', labelEn: 'Shop Closed', labelHi: 'दुकान बंद' },
  { value: 'CUSTOMER_BUSY', labelEn: 'Shopkeeper Busy', labelHi: 'दुकानदार व्यस्त', suggestCallback: true },
  { value: 'SHOPKEEPER_OUT_OF_STATION', labelEn: 'Shopkeeper Out of Station', labelHi: 'दुकानदार बाहर गए हैं', suggestCallback: true },
  { value: 'OWNER_NOT_AVAILABLE', labelEn: 'Owner Not Available', labelHi: 'मालिक उपलब्ध नहीं', suggestCallback: true },
  { value: 'CALL_BACK_REQUIRED', labelEn: 'Shopkeeper Asked to Call Later', labelHi: 'बाद में कॉल करने को कहा', suggestCallback: true },
  { value: 'ORDER_IN_EVENING', labelEn: 'Order Will Be Given in Evening', labelHi: 'शाम को ऑर्डर देंगे', suggestCallback: true },
  { value: 'NO_STOCK_REQUIREMENT', labelEn: 'Sufficient Stock Available / No Requirement', labelHi: 'पर्याप्त स्टॉक है / आवश्यकता नहीं' },
  { value: 'OUTSTANDING_PAYMENT_ISSUE', labelEn: 'Payment Issue', labelHi: 'भुगतान समस्या' },
  { value: 'PRODUCT_QUALITY_ISSUE', labelEn: 'Product Quality / Old Item Problem', labelHi: 'उत्पाद गुणवत्ता / पुराने माल की समस्या' },
  { value: 'CUSTOMER_NOT_INTERESTED', labelEn: 'Shopkeeper Not Interested', labelHi: 'दुकानदार इच्छुक नहीं' },
  { value: 'OTHER', labelEn: 'Other (Specify Remark)', labelHi: 'अन्य (टिप्पणी लिखें)' },
];

export const ALL_VISIT_OUTCOME_OPTIONS: Array<{
  value: VisitResultType;
  labelEn: string;
  labelHi: string;
  productive?: boolean;
  suggestCallback?: boolean;
}> = [
  { value: 'ORDER_RECEIVED', labelEn: 'Order Received', labelHi: 'ऑर्डर प्राप्त हुआ', productive: true },
  { value: 'PAYMENT_COLLECTED', labelEn: 'Payment Collected', labelHi: 'भुगतान वसूली हुई', productive: true },
  { value: 'ORDER_AND_PAYMENT', labelEn: 'Order & Payment Both', labelHi: 'ऑर्डर और भुगतान दोनों', productive: true },
  ...NO_ORDER_OUTCOME_OPTIONS,
];

export function resolveFieldKycStatus(shop: Retailer): FieldKycStatus {
  if (shop.fieldKycStatus) return shop.fieldKycStatus;
  if (shop.reverificationReason) return 'REVERIFICATION_REQUIRED';
  if (shop.kycStatus === 'APPROVED') {
    const hasPhoto = Boolean(shop.photoUrl || (shop.shopPhotoHistory && shop.shopPhotoHistory.length > 0));
    const hasGps = Boolean(shop.lat && shop.lng && (shop.lat !== 0 || shop.lng !== 0));
    if (!hasPhoto || !hasGps) return 'KYC_PENDING';
    return 'APPROVED';
  }
  if (shop.kycStatus === 'REJECTED') return 'REJECTED_CORRECTION_REQUIRED';
  if (shop.kycStatus === 'INCOMPLETE_DOCUMENTS') return 'DOCUMENTS_PENDING';
  if (shop.kycStatus === 'UNDER_VERIFICATION') return 'UNDER_VERIFICATION';
  if (shop.kycStatus === 'PENDING_KYC') return 'KYC_PENDING';
  return 'KYC_NOT_STARTED';
}

export function getKycRequestStatusMeta(status: ShopKycRequestStatus): {
  labelEn: string;
  labelHi: string;
  tone: string;
} {
  switch (status) {
    case 'KYC_REQUESTED':
      return {
        labelEn: 'KYC Requested',
        labelHi: 'KYC अनुरोध प्राप्त',
        tone: 'text-amber-700 dark:text-amber-300',
      };
    case 'IN_PROGRESS':
      return {
        labelEn: 'In Progress',
        labelHi: 'प्रगति पर',
        tone: 'text-indigo-700 dark:text-indigo-300',
      };
    case 'SUBMITTED_BY_SALESMAN':
      return {
        labelEn: 'Submitted by Salesman',
        labelHi: 'सेल्समैन द्वारा सबमिट',
        tone: 'text-blue-700 dark:text-blue-300',
      };
    case 'UNDER_BILLER_VERIFICATION':
      return {
        labelEn: 'Under Biller Verification',
        labelHi: 'बिलर सत्यापन जारी',
        tone: 'text-sky-700 dark:text-sky-300',
      };
    case 'UNDER_ADMIN_VERIFICATION':
      return {
        labelEn: 'Under Admin Verification',
        labelHi: 'एडमिन सत्यापन जारी',
        tone: 'text-violet-700 dark:text-violet-300',
      };
    case 'APPROVED':
      return {
        labelEn: 'Approved',
        labelHi: 'स्वीकृत',
        tone: 'text-emerald-700 dark:text-emerald-300',
      };
    case 'REJECTED_CORRECTION_REQUIRED':
      return {
        labelEn: 'Rejected / Correction Required',
        labelHi: 'अस्वीकृत / सुधार आवश्यक',
        tone: 'text-rose-700 dark:text-rose-300',
      };
  }
}

export function getProfileUpdateStatusMeta(status: ShopProfileUpdateStatus): {
  labelEn: string;
  labelHi: string;
  tone: string;
} {
  switch (status) {
    case 'PENDING_APPROVAL':
      return {
        labelEn: 'Pending Approval',
        labelHi: 'स्वीकृति लंबित',
        tone: 'text-amber-700 dark:text-amber-300',
      };
    case 'UNDER_REVIEW':
      return {
        labelEn: 'Under Review',
        labelHi: 'समीक्षा जारी',
        tone: 'text-sky-700 dark:text-sky-300',
      };
    case 'APPROVED':
      return {
        labelEn: 'Approved',
        labelHi: 'स्वीकृत',
        tone: 'text-emerald-700 dark:text-emerald-300',
      };
    case 'REJECTED':
      return {
        labelEn: 'Rejected',
        labelHi: 'अस्वीकृत',
        tone: 'text-rose-700 dark:text-rose-300',
      };
    case 'CORRECTION_REQUIRED':
      return {
        labelEn: 'Correction Required',
        labelHi: 'सुधार आवश्यक',
        tone: 'text-rose-700 dark:text-rose-300',
      };
  }
}

export function getFieldKycStatusMeta(status: FieldKycStatus): {
  labelEn: string;
  labelHi: string;
  tone: string;
} {
  switch (status) {
    case 'KYC_REQUESTED':
      return getKycRequestStatusMeta('KYC_REQUESTED');
    case 'IN_PROGRESS':
      return getKycRequestStatusMeta('IN_PROGRESS');
    case 'UNDER_BILLER_VERIFICATION':
      return getKycRequestStatusMeta('UNDER_BILLER_VERIFICATION');
    case 'UNDER_ADMIN_VERIFICATION':
      return getKycRequestStatusMeta('UNDER_ADMIN_VERIFICATION');
    case 'APPROVED':
      return {
        labelEn: 'KYC Approved',
        labelHi: 'KYC स्वीकृत',
        tone: 'text-emerald-700 dark:text-emerald-300',
      };
    case 'SUBMITTED_BY_SALESMAN':
      return {
        labelEn: 'Submitted by Salesman',
        labelHi: 'सेल्समैन द्वारा भेजा गया',
        tone: 'text-blue-700 dark:text-blue-300',
      };
    case 'UNDER_VERIFICATION':
      return {
        labelEn: 'Under Verification',
        labelHi: 'सत्यापन जारी',
        tone: 'text-sky-700 dark:text-sky-300',
      };
    case 'REJECTED_CORRECTION_REQUIRED':
      return {
        labelEn: 'Rejected / Correction Required',
        labelHi: 'अस्वीकृत / सुधार आवश्यक',
        tone: 'text-rose-700 dark:text-rose-300',
      };
    case 'REVERIFICATION_REQUIRED':
      return {
        labelEn: 'Re-verification Required',
        labelHi: 'पुनः सत्यापन आवश्यक',
        tone: 'text-amber-700 dark:text-amber-300',
      };
    case 'DOCUMENTS_PENDING':
      return {
        labelEn: 'Documents Pending',
        labelHi: 'दस्तावेज़ लंबित',
        tone: 'text-amber-700 dark:text-amber-300',
      };
    case 'VISIT_REQUIRED':
      return {
        labelEn: 'Visit Required',
        labelHi: 'विज़िट आवश्यक',
        tone: 'text-indigo-700 dark:text-indigo-300',
      };
    case 'KYC_PENDING':
      return {
        labelEn: 'KYC Pending',
        labelHi: 'KYC लंबित',
        tone: 'text-amber-700 dark:text-amber-300',
      };
    default:
      return {
        labelEn: 'KYC Not Started',
        labelHi: 'KYC प्रारंभ नहीं',
        tone: 'text-slate-500 dark:text-slate-400',
      };
  }
}

export function formatInr(amount: number | undefined): string {
  const n = Number(amount || 0);
  return `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

export function formatTimeShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export function formatDateShort(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
