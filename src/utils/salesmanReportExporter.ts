import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import type {
  CashHandoverRecord,
  FollowUpEntry,
  Order,
  Retailer,
  SalesmanCollectionEntry,
  SalesmanFieldDayClosing,
  ShopExpiryReport,
  ShopKycUpdateRequest,
  ShopProductIssueReport,
  ShopVisitEntry,
} from '../types';

export interface SalesmanDailyReportDataset {
  date: string;
  salesmanName: string;
  employeeId?: string;
  beatNames: string[];
  villageNames: string[];
  dayStartTime?: string;
  dayEndTime?: string;
  assignedShops: Retailer[];
  visits: ShopVisitEntry[];
  orders: Order[];
  collections: SalesmanCollectionEntry[];
  handovers: CashHandoverRecord[];
  followUps: FollowUpEntry[];
  kycRequests: ShopKycUpdateRequest[];
  productIssues: ShopProductIssueReport[];
  expiryReports: ShopExpiryReport[];
  closing?: SalesmanFieldDayClosing | null;
}

function money(val: number | undefined): string {
  const n = Number(val || 0);
  return `Rs. ${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtTime(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

function ensureSpace(doc: jsPDF, y: number, needed = 16): number {
  const h = doc.internal.pageSize.getHeight();
  if (y + needed > h - 16) {
    doc.addPage();
    return 16;
  }
  return y;
}

function drawSectionHeading(doc: jsPDF, y: number, title: string): number {
  const w = doc.internal.pageSize.getWidth();
  y = ensureSpace(doc, y + 4, 14);
  doc.setFillColor(11, 31, 58);
  doc.rect(12, y - 4.5, w - 24, 7, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(title, 15, y + 0.5);
  doc.setTextColor(15, 23, 42);
  return y + 7;
}

function drawKeyVal(doc: jsPDF, y: number, label: string, val: string, bold = false): number {
  const w = doc.internal.pageSize.getWidth();
  y = ensureSpace(doc, y, 7);
  doc.setFont('helvetica', bold ? 'bold' : 'normal');
  doc.setFontSize(8.5);
  doc.text(label, 14, y);
  doc.text(val, w - 14, y, { align: 'right' });
  doc.setDrawColor(226, 232, 240);
  doc.line(14, y + 1.6, w - 14, y + 1.6);
  return y + 5.8;
}

// ============================================================================
// 1. BRANDED MONIKA INDUSTRIES SALESMAN DAILY REPORT — A4 PDF
// ============================================================================
export function exportSalesmanDailyReportPdf(data: SalesmanDailyReportDataset): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();

  // Branded Royal Navy Header with Monika Industries Emblem
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, w, 28, 'F');
  doc.setFillColor(13, 148, 136);
  doc.rect(0, 26.5, w, 1.5, 'F');

  // Emblem Box (Original Monika MI monogram matching icon.svg)
  doc.setFillColor(29, 78, 216);
  doc.roundedRect(12, 5, 16, 16, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('MI', 20, 15, { align: 'center' });

  doc.setFontSize(14);
  doc.text('MONIKA INDUSTRIES', 32, 11.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text('SALESMAN DAILY FIELD WORK & DAY CLOSING REPORT', 32, 17);
  doc.text(
    `Date: ${data.date}  |  Salesman: ${data.salesmanName} (${data.employeeId || 'Field Staff'})`,
    32,
    22
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text(data.closing?.closingNumber || `DRAFT-${data.date}`, w - 12, 11.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.text(`Status: ${data.closing?.status || 'IN PROGRESS'}`, w - 12, 16.5, { align: 'right' });
  doc.text(`Printed: ${new Date().toLocaleString('en-IN')}`, w - 12, 21.5, { align: 'right' });

  doc.setTextColor(15, 23, 42);
  let y = 35;

  // Beat & Duty Timings
  y = drawKeyVal(doc, y, 'Assigned Beat(s)', data.beatNames.join(', ') || 'Default Route');
  y = drawKeyVal(doc, y, 'Assigned Villages', data.villageNames.slice(0, 12).join(', ') || 'All Route Villages');
  y = drawKeyVal(
    doc,
    y,
    'Day Start / Day End Time',
    `${fmtTime(data.dayStartTime || data.closing?.dayStartTime)}  /  ${fmtTime(data.dayEndTime || data.closing?.dayEndTime)}`
  );
  y = drawKeyVal(
    doc,
    y,
    'Biller Verification Status',
    data.closing?.verifiedByName
      ? `${data.closing.status} by ${data.closing.verifiedByName} (${fmtTime(data.closing.verifiedAt)})`
      : data.closing?.status || 'Pending Submission',
    true
  );

  // Section 1: Visit & Productivity Summary
  const visitedIds = new Set(data.visits.map((v) => v.retailerId));
  const assignedVisited = data.assignedShops.filter((s) => visitedIds.has(s.id)).length;
  const unvisitedCount = Math.max(0, data.assignedShops.length - assignedVisited);
  const photoOrders = data.orders.filter((o) => o.orderMode === 'PHOTO' || o.orderSource === 'SALESMAN_PHOTO');
  const hardBookManual = data.orders.filter(
    (o) => Boolean(o.convertedFromPhotoOrder) || Boolean((o.orderRemarks || '').includes('[HARD_BOOK_MANUAL]'))
  );
  const cashCols = data.collections.filter((c) => c.mode === 'CASH');
  const onlineCols = data.collections.filter((c) => ['UPI', 'PHONEPE_QR', 'GPAY', 'PAYTM', 'NETBANKING', 'CARD'].includes(c.mode));
  const chequeCols = data.collections.filter((c) => c.mode === 'CHEQUE');
  const cashTotal = cashCols.reduce((s, c) => s + Number(c.amount || 0), 0);
  const onlineTotal = onlineCols.reduce((s, c) => s + Number(c.amount || 0), 0);
  const chequeTotal = chequeCols.reduce((s, c) => s + Number(c.amount || 0), 0);
  const verifiedTotal = data.collections
    .filter((c) => c.verificationStatus === 'VERIFIED')
    .reduce((s, c) => s + Number(c.amount || 0), 0);
  const pendingVerTotal = data.collections
    .filter((c) => c.verificationStatus !== 'VERIFIED')
    .reduce((s, c) => s + Number(c.amount || 0), 0);

  y = drawSectionHeading(doc, y, '1. DAILY SUMMARY (VISITS, ORDERS, KYC & COLLECTION)');
  y = drawKeyVal(
    doc,
    y,
    'Beat Progress (Visited / Assigned / Unvisited)',
    `${assignedVisited} / ${data.assignedShops.length}  (Unvisited: ${unvisitedCount})`
  );
  y = drawKeyVal(
    doc,
    y,
    'Total Visits Logged (Outside Beat Visits)',
    `${data.visits.length}  (Outside Beat: ${data.visits.filter((v) => v.visitType === 'OUTSIDE_BEAT').length})`
  );
  y = drawKeyVal(
    doc,
    y,
    'Orders Breakdown (Total / Digital / Hard Book Photo / Hard Book Manual)',
    `${data.orders.length} / ${Math.max(0, data.orders.length - photoOrders.length - hardBookManual.length)} / ${photoOrders.length} / ${hardBookManual.length}`
  );
  y = drawKeyVal(
    doc,
    y,
    'Shop KYC Submitted / Product Issues / Expiry Reports',
    `${data.kycRequests.length} KYC  |  ${data.productIssues.length} Issues  |  ${data.expiryReports.length} Expiry`
  );
  y = drawKeyVal(
    doc,
    y,
    'Collections (Cash / Online / Cheque)',
    `Cash ${money(cashTotal)}  |  Online ${money(onlineTotal)}  |  Cheque ${money(chequeTotal)}`,
    true
  );
  y = drawKeyVal(
    doc,
    y,
    'Payment Verification Split (Verified vs Pending Verification)',
    `Verified: ${money(verifiedTotal)}  |  Pending: ${money(pendingVerTotal)}`
  );
  if (data.closing) {
    y = drawKeyVal(
      doc,
      y,
      'Cash Handover (Submitted to Biller / Difference)',
      `${money(data.closing.cashSubmittedToBiller)}  (Diff: ${money(data.closing.cashDifference)})`,
      true
    );
  }

  // Section 2: Shop-wise Visits
  y = drawSectionHeading(doc, y, `2. SHOP-WISE VISITS (${data.visits.length})`);
  if (data.visits.length === 0) {
    y = drawKeyVal(doc, y, 'No shop visits logged for this date.', '-');
  } else {
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Shop & Village', 14, y);
    doc.text('Start - End', 98, y);
    doc.text('Type', 128, y);
    doc.text('Outcome', 150, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    for (const v of data.visits.slice(0, 40)) {
      y = ensureSpace(doc, y, 5.5);
      doc.text(`${v.retailerName} (${v.village})`.slice(0, 46), 14, y);
      doc.text(`${fmtTime(v.startTime)} - ${fmtTime(v.endTime)}`, 98, y);
      doc.text(v.visitType === 'OUTSIDE_BEAT' ? 'Outside' : 'Beat', 128, y);
      doc.text((v.result || '').replace(/_/g, ' ').slice(0, 26), 150, y);
      y += 4.8;
    }
  }

  // Section 3: Orders (Digital + Hard Book Photo + Manual)
  y = drawSectionHeading(doc, y, `3. ORDERS BOOKED (${data.orders.length})`);
  if (data.orders.length === 0) {
    y = drawKeyVal(doc, y, 'No orders booked on this date.', '-');
  } else {
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Order #', 14, y);
    doc.text('Shopkeeper', 54, y);
    doc.text('Mode / Category', 118, y);
    doc.text('Items / Pages', 166, y);
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    for (const o of data.orders.slice(0, 40)) {
      y = ensureSpace(doc, y, 5.5);
      doc.text(o.orderNumber.slice(0, 22), 14, y);
      doc.text(`${o.retailerName} (${o.village})`.slice(0, 34), 54, y);
      const modeLbl =
        o.orderMode === 'PHOTO'
          ? 'Hard Book Photo'
          : o.convertedFromPhotoOrder
          ? 'Hard Book Manual'
          : o.orderCategory || 'Manual';
      doc.text(modeLbl.slice(0, 24), 118, y);
      const qtySummary =
        o.orderMode === 'PHOTO'
          ? `${(o.photoPages || o.originalPhotoPages || []).length} pg`
          : `${o.items.length} items`;
      doc.text(qtySummary, 166, y);
      y += 4.8;
    }
  }

  // Section 4: Payment Collection Entries (Separated Status)
  y = drawSectionHeading(doc, y, `4. PAYMENT COLLECTIONS (${data.collections.length})`);
  if (data.collections.length === 0) {
    y = drawKeyVal(doc, y, 'No payments collected on this date.', '-');
  } else {
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.text('Receipt #', 14, y);
    doc.text('Shopkeeper', 56, y);
    doc.text('Mode', 118, y);
    doc.text('Status', 144, y);
    doc.text('Amount', w - 14, y, { align: 'right' });
    y += 4.5;
    doc.setFont('helvetica', 'normal');
    for (const c of data.collections.slice(0, 40)) {
      y = ensureSpace(doc, y, 5.5);
      doc.text((c.receiptNumber || c.id).slice(0, 22), 14, y);
      doc.text(c.retailerName.slice(0, 32), 56, y);
      doc.text(c.mode, 118, y);
      doc.text((c.verificationStatus || 'PENDING').slice(0, 18), 144, y);
      doc.text(money(c.amount), w - 14, y, { align: 'right' });
      y += 4.8;
    }
  }

  // Section 5: KYC, Issues, Expiry & Pending Tasks
  y = drawSectionHeading(doc, y, '5. KYC, PRODUCT ISSUES, EXPIRY & PENDING FOLLOW-UPS');
  y = drawKeyVal(doc, y, 'Shop KYC Updates Submitted', String(data.kycRequests.length));
  y = drawKeyVal(doc, y, 'Product Issue Reports', String(data.productIssues.length));
  y = drawKeyVal(doc, y, 'Expiry / Near Expiry Reports', String(data.expiryReports.length));
  const pendingFollowUps = data.followUps.filter((f) => f.status === 'PENDING');
  y = drawKeyVal(doc, y, 'Pending Callbacks / Follow-ups Carried Forward', String(pendingFollowUps.length));
  if (data.closing?.carryForwardReason) {
    y = drawKeyVal(doc, y, 'Carry-Forward Reason', data.closing.carryForwardReason.slice(0, 75));
  }

  // Signature Footer
  y = ensureSpace(doc, y + 12, 24);
  doc.setDrawColor(148, 163, 184);
  doc.line(14, y + 10, 68, y + 10);
  doc.line(78, y + 10, 132, y + 10);
  doc.line(142, y + 10, w - 14, y + 10);
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Salesman: ${data.salesmanName}`, 14, y + 14.5);
  doc.text(`Biller: ${data.closing?.verifiedByName || 'Verification Pending'}`, 78, y + 14.5);
  doc.text('Authorized Signatory (Monika Industries)', 142, y + 14.5);

  doc.save(`Monika_Salesman_Report_${data.date}_${data.salesmanName.replace(/[^a-zA-Z0-9]+/g, '_')}.pdf`);
}

// ============================================================================
// 2. 13-WORKSHEET EXCEL WORKBOOK (SEPARATE SHEETS PER SPECIFICATION §14)
// ============================================================================
export function exportSalesmanDailyReportExcel(data: SalesmanDailyReportDataset): void {
  const wb = XLSX.utils.book_new();
  const visitedIds = new Set(data.visits.map((v) => v.retailerId));
  const assignedVisited = data.assignedShops.filter((s) => visitedIds.has(s.id)).length;

  const cashCols = data.collections.filter((c) => c.mode === 'CASH');
  const onlineCols = data.collections.filter((c) => ['UPI', 'PHONEPE_QR', 'GPAY', 'PAYTM', 'NETBANKING', 'CARD'].includes(c.mode));
  const chequeCols = data.collections.filter((c) => c.mode === 'CHEQUE');

  // 1. Daily Summary
  const summaryRows = [
    { Field: 'Company', Value: 'Monika Industries' },
    { Field: 'Report Date', Value: data.date },
    { Field: 'Closing Number', Value: data.closing?.closingNumber || 'DRAFT' },
    { Field: 'Salesman Name', Value: data.salesmanName },
    { Field: 'Employee ID', Value: data.employeeId || '-' },
    { Field: 'Assigned Beats', Value: data.beatNames.join(', ') || '-' },
    { Field: 'Assigned Villages', Value: data.villageNames.join(', ') || '-' },
    { Field: 'Day Start Time', Value: fmtTime(data.dayStartTime || data.closing?.dayStartTime) },
    { Field: 'Day End Time', Value: fmtTime(data.dayEndTime || data.closing?.dayEndTime) },
    { Field: 'Assigned Shops', Value: data.assignedShops.length },
    { Field: 'Visited Assigned Shops', Value: assignedVisited },
    { Field: 'Unvisited Assigned Shops', Value: Math.max(0, data.assignedShops.length - assignedVisited) },
    { Field: 'Total Visits Logged', Value: data.visits.length },
    { Field: 'Outside Beat Visits', Value: data.visits.filter((v) => v.visitType === 'OUTSIDE_BEAT').length },
    { Field: 'Total Orders', Value: data.orders.length },
    { Field: 'Hard Book Photo Orders', Value: data.orders.filter((o) => o.orderMode === 'PHOTO').length },
    { Field: 'Hard Book Manual Orders', Value: data.orders.filter((o) => Boolean(o.convertedFromPhotoOrder) || Boolean((o.orderRemarks || '').includes('[HARD_BOOK_MANUAL]'))).length },
    { Field: 'Cash Collected (Pending Handover/Verified Separate)', Value: cashCols.reduce((s, c) => s + Number(c.amount || 0), 0) },
    { Field: 'Online Collected', Value: onlineCols.reduce((s, c) => s + Number(c.amount || 0), 0) },
    { Field: 'Cheque Collected', Value: chequeCols.reduce((s, c) => s + Number(c.amount || 0), 0) },
    { Field: 'Verified Collections Only', Value: data.collections.filter((c) => c.verificationStatus === 'VERIFIED').reduce((s, c) => s + Number(c.amount || 0), 0) },
    { Field: 'Pending Verification Collections Only', Value: data.collections.filter((c) => c.verificationStatus !== 'VERIFIED').reduce((s, c) => s + Number(c.amount || 0), 0) },
    { Field: 'Cash Submitted to Biller', Value: data.closing?.cashSubmittedToBiller ?? 0 },
    { Field: 'Cash Difference', Value: data.closing?.cashDifference ?? 0 },
    { Field: 'KYC Updates Submitted', Value: data.kycRequests.length },
    { Field: 'Product Issues Reported', Value: data.productIssues.length },
    { Field: 'Expiry Reports Submitted', Value: data.expiryReports.length },
    { Field: 'Biller Verification Status', Value: data.closing?.status || 'NOT_SUBMITTED' },
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), '1. Daily Summary');

  // 2. Shop Visits
  const visitRows = data.visits.map((v) => ({
    Date: v.visitDate,
    ShopName: v.retailerName,
    Village: v.village,
    VisitType: v.visitType === 'OUTSIDE_BEAT' ? 'Outside Assigned Beat' : 'Assigned Beat',
    StartTime: fmtTime(v.startTime),
    EndTime: fmtTime(v.endTime),
    DurationMin: v.durationMinutes ?? 1,
    Outcome: v.result,
    Remarks: v.notes || v.reason || '',
    GPS: v.gpsLocation ? `${v.gpsLocation.lat}, ${v.gpsLocation.lng}` : 'Not Captured',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(visitRows.length ? visitRows : [{ Info: 'No shop visits on this date' }]),
    '2. Shop Visits'
  );

  // 3. Sales Orders
  const orderRows = data.orders.map((o) => ({
    OrderNumber: o.orderNumber,
    CreatedAt: o.createdAt,
    ShopName: o.retailerName,
    Village: o.village,
    Category: o.orderCategory || 'BEAT_ORDER',
    OrderMode: o.orderMode || 'MANUAL',
    HardBookManual: o.convertedFromPhotoOrder ? 'Converted from Photo' : (o.orderRemarks || '').includes('[HARD_BOOK_MANUAL]') ? 'Manual Hard Book' : 'No',
    ItemsCount: o.items.length,
    PhotoPages: (o.photoPages || o.originalPhotoPages || []).length,
    Status: o.status,
    Remarks: o.orderRemarks || o.deliveryNotes || '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(orderRows.length ? orderRows : [{ Info: 'No sales orders on this date' }]),
    '3. Sales Orders'
  );

  // 4. Product-wise Sales
  const prodMap = new Map<string, { Product: string; Company: string; Unit: string; TotalQty: number; OrdersCount: number }>();
  data.orders.forEach((o) => {
    (o.items || []).forEach((it) => {
      const prev = prodMap.get(it.productId) || {
        Product: it.productName,
        Company: it.company || '-',
        Unit: it.unit || 'Pcs',
        TotalQty: 0,
        OrdersCount: 0,
      };
      prev.TotalQty += Number(it.quantity || 0);
      prev.OrdersCount += 1;
      prodMap.set(it.productId, prev);
    });
  });
  const prodRows = Array.from(prodMap.values());
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(prodRows.length ? prodRows : [{ Info: 'No product line items on this date' }]),
    '4. Product-wise Sales'
  );

  // 5. Cash Collection
  const cashRows = cashCols.map((c) => ({
    ReceiptNo: c.receiptNumber,
    HardCopyNo: c.hardReceiptNumber || '-',
    ShopName: c.retailerName,
    Village: c.village,
    Amount: c.amount,
    VerificationStatus: c.verificationStatus,
    CollectedAt: c.collectedAt,
    Remarks: c.remarks || '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(cashRows.length ? cashRows : [{ Info: 'No cash collections on this date' }]),
    '5. Cash Collection'
  );

  // 6. Online Collection
  const onlineRows = onlineCols.map((c) => ({
    ReceiptNo: c.receiptNumber,
    ShopName: c.retailerName,
    Village: c.village,
    Mode: c.mode,
    ReferenceUTR: c.utrRef || c.hardReceiptNumber || c.receiptNumber || '-',
    Amount: c.amount,
    VerificationStatus: c.verificationStatus,
    CollectedAt: c.collectedAt,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(onlineRows.length ? onlineRows : [{ Info: 'No online collections on this date' }]),
    '6. Online Collection'
  );

  // 7. Cheque Collection
  const chequeRows = chequeCols.map((c) => ({
    ReceiptNo: c.receiptNumber,
    ShopName: c.retailerName,
    Village: c.village,
    ChequeNo: c.chequeNumber || c.hardReceiptNumber || c.receiptNumber || '-',
    Amount: c.amount,
    VerificationStatus: c.verificationStatus,
    CollectedAt: c.collectedAt,
    Remarks: c.remarks || '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(chequeRows.length ? chequeRows : [{ Info: 'No cheque collections on this date' }]),
    '7. Cheque Collection'
  );

  // 8. Cash Handover
  const handoverRows = data.handovers.map((h) => ({
    HandoverNo: h.handoverNumber,
    Date: h.handoverDate,
    TotalCashCollected: h.expectedCashAmount,
    CashHandedOver: h.submittedCashAmount,
    Difference: h.discrepancyAmount ?? 0,
    Status: h.status,
    VerifiedBy: h.receivedByName || 'Pending',
    Remarks: h.remarks || '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(handoverRows.length ? handoverRows : [{ Info: 'No cash handovers recorded on this date' }]),
    '8. Cash Handover'
  );

  // 9. Follow-ups
  const fuRows = data.followUps.map((f) => ({
    ShopName: f.retailerName,
    Village: f.village,
    Phone: f.phone,
    FollowUpDate: f.followUpDate,
    FollowUpTime: f.followUpTime,
    Method: f.method,
    Reason: f.reason,
    Status: f.status,
    Outcome: f.completionResult || '-',
    LinkedOrderId: f.relatedOrderId || '-',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(fuRows.length ? fuRows : [{ Info: 'No follow-ups recorded' }]),
    '9. Follow-ups'
  );

  // 10. Unvisited Shops
  const unvisitedRows = data.assignedShops
    .filter((s) => !visitedIds.has(s.id))
    .map((s) => ({
      ShopName: s.shopName,
      OwnerName: s.ownerName,
      Phone: s.phone,
      Village: s.village,
      LastVisitDate: s.lastVisitDate || 'Never',
    }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(unvisitedRows.length ? unvisitedRows : [{ Info: 'All assigned shops were visited!' }]),
    '10. Unvisited Shops'
  );

  // 11. KYC Reports
  const kycRows = data.kycRequests.map((k) => ({
    RequestId: k.id,
    ShopName: k.shopName,
    Village: k.village,
    Type: k.isReverification ? 'Re-verification' : 'KYC & Profile Update',
    ChangedFields: k.changedFields.join(', '),
    ChecklistScore: `${k.checklist.completedCount}/${k.checklist.totalCount} (${k.checklist.completionPercent}%)`,
    Status: k.status,
    SubmittedAt: k.submittedAt,
    ReviewedBy: k.reviewedByName || 'Pending',
    ReviewRemarks: k.reviewRemarks || '',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(kycRows.length ? kycRows : [{ Info: 'No KYC submissions on this date' }]),
    '11. KYC Reports'
  );

  // 12. Product Issues
  const issueRows = data.productIssues.map((i) => ({
    ReportNo: i.reportNumber,
    ShopName: i.retailerName,
    Village: i.village,
    Product: i.productName,
    Company: i.companyBrand || '-',
    IssueType: i.issueType,
    Quantity: i.quantityAffected,
    RelatedOrder: i.relatedInvoiceNo || i.relatedOrderId || '-',
    Description: i.description,
    Status: i.status,
    CreatedAt: i.createdAt,
  }));
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(issueRows.length ? issueRows : [{ Info: 'No product issues reported on this date' }]),
    '12. Product Issues'
  );

  // 13. Expiry Reports
  const expiryRows: Array<Record<string, unknown>> = [];
  data.expiryReports.forEach((r) => {
    r.items.forEach((it) => {
      expiryRows.push({
        ReportNo: r.reportNumber,
        ShopName: r.retailerName,
        Village: r.village,
        Product: it.productName,
        Company: it.company || '-',
        BatchNo: it.batchNumber || '-',
        MfgDate: it.mfgDate || '-',
        ExpiryDate: it.expiryDate,
        RemainingDays: it.remainingDays,
        ExpiryStatus: it.expiryStatus,
        Quantity: it.quantity,
        PackSize: it.packSize || '-',
        ReportStatus: r.status,
      });
    });
  });
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(expiryRows.length ? expiryRows : [{ Info: 'No expiry reports on this date' }]),
    '13. Expiry Reports'
  );

  XLSX.writeFile(
    wb,
    `Monika_Salesman_Report_${data.date}_${data.salesmanName.replace(/[^a-zA-Z0-9]+/g, '_')}.xlsx`
  );
}
