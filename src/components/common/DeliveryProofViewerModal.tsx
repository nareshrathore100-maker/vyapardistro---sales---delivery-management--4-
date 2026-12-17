import React from 'react';
import { CheckCircle2, Clock, X, PackageCheck, ShieldCheck, AlertTriangle } from 'lucide-react';
import { Order, DeliveryProofRecord, DeliveryStatusHistoryEntry } from '../../types';

interface DeliveryProofViewerModalProps {
  order: Order | null;
  proof?: DeliveryProofRecord | null;
  history?: DeliveryStatusHistoryEntry[];
  isOpen: boolean;
  onClose: () => void;
}

export const DeliveryProofViewerModal: React.FC<DeliveryProofViewerModalProps> = ({
  order,
  proof,
  history = [],
  isOpen,
  onClose,
}) => {
  if (!isOpen || !order) return null;

  const itemDetails = proof?.itemDetails || order.itemDeliveryDetails || [];
  const receiverName = proof?.receiverName || order.receiverName;
  const receiverPhone = proof?.receiverPhone || order.receiverPhone || order.retailerPhone;
  const photoUrl = proof?.photoUrl || order.acknowledgementPhoto || order.deliveryGoodsPhoto || order.deliveryShopPhoto;
  const signatureDataUrl = proof?.signatureDataUrl || order.receiverSignature;
  const otpVerified = Boolean(proof?.otpVerified ?? order.deliveryOtpVerified);
  const subStatus = proof?.subStatus || order.deliverySubStatus;
  const deliveredTimestamp = proof?.submittedAt || order.deliveryProofCompletedAt || order.deliveredAt;
  const hasPhotoOrSig = Boolean(photoUrl || signatureDataUrl);
  const deliveredPkgCount = order.totalNagCount
    ? Math.max(0, Number(order.totalNagCount) - Number(order.returnedPackagesCount || 0))
    : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4">
      <div className="w-full max-w-2xl bg-white rounded-xl border border-slate-200 overflow-hidden flex flex-col max-h-[90vh] text-xs">
        <div className="p-4 bg-[#111C35] text-white flex items-center justify-between">
          <div>
            <h3 className="font-bold text-sm flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-[#0F9D91]" />
              <span>Delivery Proof &amp; Status Timeline — {order.orderNumber}</span>
            </h3>
            <p className="text-slate-300 mt-0.5">
              {order.retailerName} · {order.village}
              {order.busyInvoiceNumber ? ` · Bill: ${order.busyInvoiceNumber}` : ''}
              {order.deliveryBoyName ? ` · Delivery Boy: ${order.deliveryBoyName}` : ''}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-300 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {/* Status Summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block">Delivery Status</span>
              <span className="font-bold text-slate-900">{order.status.replace(/_/g, ' ')}</span>
              {deliveredPkgCount !== undefined && (
                <span className="block text-[11px] text-slate-600 mt-0.5">
                  Packages Delivered: <strong>{deliveredPkgCount}</strong>
                  {order.returnedPackagesCount ? ` · Returned: ${order.returnedPackagesCount}` : ''}
                </span>
              )}
              {subStatus && (
                <span className="block text-[11px] text-rose-700 mt-0.5">
                  Reason: {subStatus.replace(/_/g, ' ')}
                </span>
              )}
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block">Receiver &amp; Handover Details</span>
              <span className="font-bold text-slate-900">
                {receiverName || (order.status === 'DELIVERED' ? `${order.retailerName} (Legacy Entry)` : 'Awaiting Delivery Confirmation')}
              </span>
              {receiverPhone && <span className="block text-slate-600 font-mono">{receiverPhone}</span>}
              {order.deliveryBoyName && (
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Delivered By: {order.deliveryBoyName}
                </span>
              )}
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <span className="text-slate-500 block">Proof Verification</span>
              {otpVerified ? (
                <span className="font-bold text-emerald-700 inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" /> Delivery OTP Verified
                </span>
              ) : hasPhotoOrSig ? (
                <span className="font-bold text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> {photoUrl && signatureDataUrl ? 'Photo & Signature Verified' : photoUrl ? 'Photo Proof Recorded' : 'Signature Recorded'}
                </span>
              ) : (
                <span className="font-bold text-amber-700 inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> Proof Pending / Legacy
                </span>
              )}
              {deliveredTimestamp && (
                <span className="block text-slate-500 font-mono mt-0.5 tabular-nums">
                  {new Date(deliveredTimestamp).toLocaleString('en-IN')}
                </span>
              )}
            </div>
          </div>

          {(order.failedDeliveryReason || order.partialDeliveredReason) && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                <strong>Failure / Partial Reason:</strong> {order.failedDeliveryReason || order.partialDeliveredReason}
              </span>
            </div>
          )}

          {/* Photo & Signature Proof */}
          {(photoUrl || signatureDataUrl) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {photoUrl && (
                <div className="p-3 rounded-lg border border-slate-200 space-y-1.5">
                  <span className="font-semibold text-slate-700 block">Captured Delivery Photo</span>
                  <img
                    src={photoUrl}
                    alt="Delivery Proof"
                    referrerPolicy="no-referrer"
                    className="w-full h-44 object-contain bg-slate-50 rounded border border-slate-200"
                  />
                </div>
              )}
              {signatureDataUrl && (
                <div className="p-3 rounded-lg border border-slate-200 space-y-1.5">
                  <span className="font-semibold text-slate-700 block">Shopkeeper Digital Signature</span>
                  <img
                    src={signatureDataUrl}
                    alt="Customer Signature"
                    referrerPolicy="no-referrer"
                    className="w-full h-44 object-contain bg-white rounded border border-slate-200"
                  />
                </div>
              )}
            </div>
          )}

          {/* Item-wise Delivery Breakdown */}
          {itemDetails.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="font-bold text-slate-900">Item-Wise Delivered & Remaining Quantities</h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="p-2.5">Product</th>
                      <th className="p-2.5 text-right">Ordered</th>
                      <th className="p-2.5 text-right">Delivered</th>
                      <th className="p-2.5 text-right">Remaining</th>
                      <th className="p-2.5">Partial Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {itemDetails.map((d) => (
                      <tr key={d.productId}>
                        <td className="p-2.5 font-semibold text-slate-900">{d.productName}</td>
                        <td className="p-2.5 text-right font-mono">{d.orderedQty}</td>
                        <td className="p-2.5 text-right font-mono text-emerald-700 font-bold">{d.deliveredQty}</td>
                        <td className="p-2.5 text-right font-mono text-rose-700 font-bold">{d.remainingQty}</td>
                        <td className="p-2.5 text-slate-600">{d.reason || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Delivery Status History */}
          {history.length > 0 && (
            <div className="space-y-1.5">
              <h4 className="font-bold text-slate-900">Delivery Status Timeline</h4>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg px-3">
                {history.map((h) => (
                  <div key={h.id} className="py-2 flex items-start justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {h.status.replace(/_/g, ' ')}
                        {h.subStatus ? ` · ${h.subStatus.replace(/_/g, ' ')}` : ''}
                      </p>
                      <p className="text-slate-600">
                        By {h.actorName}{h.note ? ` · ${h.note}` : ''}
                      </p>
                    </div>
                    <span className="font-mono text-slate-500 flex items-center gap-1 shrink-0">
                      <Clock className="w-3 h-3" />
                      {new Date(h.timestamp).toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="p-3.5 border-t border-slate-200 flex justify-end bg-slate-50">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
