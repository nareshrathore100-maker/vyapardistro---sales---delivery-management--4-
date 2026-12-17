export const CUPS_PER_PACKET = 3;

export type DisposableRole = 'MACHINE_OPERATOR' | 'DISPOSABLE_ACCOUNTANT';

export type CartonStatus = 'IN_STOCK' | 'PARTIALLY_SOLD' | 'SOLD' | 'DAMAGED' | 'HOLD';

export type ReportStatus = 'DRAFT' | 'SUBMITTED';

export type VerificationStatus =
  | 'PENDING_VERIFICATION'
  | 'PARTIALLY_VERIFIED'
  | 'VERIFIED'
  | 'REJECTED'
  | 'CORRECTION_REQUESTED';

export type EntryVerificationStatus =
  | 'PENDING_VERIFICATION'
  | 'APPROVED'
  | 'REJECTED'
  | 'CORRECTION_REQUESTED';

export type DataScope = 'ALL' | 'REAL' | 'DEMO';

export interface DisposableUser {
  id: string;
  userId: string;
  name: string;
  role: DisposableRole;
  mobile: string;
  joiningDate: string;
  machineShift: string;
  isActive: boolean;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CartonNumberingConfig {
  prefix: string;
  financialYear: string;
  separator: string;
  startingNumber: number;
  nextRunningNumber: number;
  numberPadding: number;
  previewNext: string;
  updatedAt: string;
  updatedBy: string;
}

export interface CartonDraftInput {
  tempEntryNumber?: string;
  packets: number;
  packingDate?: string;
  packingRemarks?: string;
}

export interface WastageDraftInput {
  weightValue: number;
  weightUnit: 'KG' | 'GRAM';
  pieceCount: number;
  photoFilename?: string;
  photoOriginalName?: string;
  remarks?: string;
}

export interface ProductionCartonEntryRecord {
  id: string;
  reportId: string;
  reportNumber: string;
  operatorUserId: string;
  operatorCode: string;
  operatorName: string;
  productionDate: string;
  tempEntryNumber: string;
  packets: number;
  calculatedCups: number;
  packingDate: string;
  packingRemarks: string;
  verificationStatus: EntryVerificationStatus;
  assignedCartonId: string | null;
  assignedCartonNumber: string | null;
  verifiedById: string | null;
  verifiedByName: string | null;
  verifiedAt: string | null;
  rejectionReason: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CartonRecord {
  id: string;
  cartonNumber: string;
  entryId: string | null;
  tempEntryNumber: string;
  reportId: string;
  reportNumber: string;
  operatorUserId: string;
  operatorCode: string;
  operatorName: string;
  productionDate: string;
  packingDate: string;
  originalPackets: number;
  originalCups: number;
  soldPackets: number;
  soldCups: number;
  availablePackets: number;
  availableCups: number;
  status: CartonStatus;
  packingRemarks: string;
  statusRemarks: string;
  lastSaleDate: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CartonSaleRecord {
  id: string;
  saleRef: string;
  cartonId: string;
  cartonNumber: string;
  saleDate: string;
  saleTime: string;
  customerName: string;
  customerMobile: string;
  packetsSold: number;
  cupsSold: number;
  saleQuantity: string;
  ratePerPacket: number | null;
  saleAmount: number | null;
  paymentStatus: 'PENDING' | 'PAID' | 'PARTIAL' | 'CREDIT';
  remarks: string;
  recordedById: string;
  recordedByName: string;
  isDemo: boolean;
  createdAt: string;
}

export interface LoosePacketRecord {
  id: string;
  reportId: string;
  reportNumber: string;
  productionDate: string;
  operatorUserId: string;
  operatorCode: string;
  operatorName: string;
  totalLoosePackets: number;
  totalLooseCups: number;
  soldLoosePackets: number;
  soldLooseCups: number;
  remainingLoosePackets: number;
  remainingLooseCups: number;
  packingDetails: string;
  remarks: string;
  lastSaleDate: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LoosePacketSaleRecord {
  id: string;
  looseId: string;
  reportNumber: string;
  saleDate: string;
  saleTime: string;
  customerName: string;
  customerMobile: string;
  packetsSold: number;
  cupsSold: number;
  ratePerPacket: number | null;
  saleAmount: number | null;
  paymentStatus: 'PENDING' | 'PAID' | 'PARTIAL' | 'CREDIT';
  remarks: string;
  recordedById: string;
  recordedByName: string;
  isDemo: boolean;
  createdAt: string;
}

export interface WastageEntryRecord {
  id: string;
  reportId: string;
  reportNumber: string;
  productionDate: string;
  operatorUserId: string;
  operatorCode: string;
  operatorName: string;
  weightValue: number;
  weightUnit: 'KG' | 'GRAM';
  weightKg: number;
  pieceCount: number;
  photoFilename: string | null;
  photoOriginalName: string | null;
  remarks: string;
  isDemo: boolean;
  createdAt: string;
}

export interface CorrectionRequestRecord {
  id: string;
  reportId: string;
  reportNumber: string;
  operatorUserId: string;
  operatorCode: string;
  operatorName: string;
  reason: string;
  proposedChanges: {
    totalCups?: number;
    productionRemarks?: string;
    cartonPackingDetails?: string;
    loosePackingDetails?: string;
    looseRemarks?: string;
    machineShift?: string;
  };
  originalSnapshot: Record<string, unknown>;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewedById: string | null;
  reviewedByName: string | null;
  reviewNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export interface ProductionReportRecord {
  id: string;
  reportNumber: string;
  operatorUserId: string;
  operatorCode: string;
  operatorName: string;
  productionDate: string;
  submissionDate: string | null;
  submissionTime: string | null;
  machineShift: string;
  totalCups: number;
  totalCartons: number;
  packetsPerCarton: number;
  totalPackedPackets: number;
  totalPackedCups: number;
  totalLoosePackets: number;
  totalLooseCups: number;
  loosePackingDetails: string;
  looseRemarks: string;
  productionRemarks: string;
  cartonPackingDetails: string;
  status: ReportStatus;
  verificationStatus: VerificationStatus;
  verificationNote: string;
  verifiedByName: string | null;
  verifiedAt: string | null;
  draftPayload?: {
    cartons: CartonDraftInput[];
    wastages: WastageDraftInput[];
  } | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  submittedAt: string | null;
  cartonEntries?: ProductionCartonEntryRecord[];
  cartons?: CartonRecord[];
  wastages?: WastageEntryRecord[];
  looseInventory?: LoosePacketRecord | null;
  corrections?: CorrectionRequestRecord[];
  wastageTotalKg?: number;
  wastageTotalPieces?: number;
}

export interface DisposableAuditLog {
  id: string;
  action: string;
  actorUserId: string;
  actorName: string;
  actorRole: DisposableRole | 'SYSTEM';
  entityType: string;
  entityId: string;
  entityRef: string;
  previousValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  reason: string;
  createdAt: string;
}

export interface AccountantDashboardStats {
  todayDate: string;
  todayCupsProduced: number;
  todayCartonsProduced: number;
  todayPacketsProduced: number;
  totalCupsProduced: number;
  totalCartonsProduced: number;
  totalPacketsProduced: number;
  totalLoosePacketsProduced: number;
  totalLooseCupsProduced: number;
  remainingLoosePackets: number;
  remainingLooseCups: number;
  soldLoosePackets: number;
  totalWastageKg: number;
  totalWastagePieces: number;
  totalCartonsSold: number;
  totalCartonsAvailable: number;
  fullCartonsAvailable: number;
  partialCartonsCount: number;
  damagedOrHoldCartonsCount: number;
  pendingVerificationReportsCount: number;
  pendingVerificationCartonsCount: number;
  totalAvailableCartonPackets: number;
  totalAvailableCartonCups: number;
  totalSoldCartonPackets: number;
  totalSoldCartonCups: number;
  activeOperatorsCount: number;
  pendingCorrectionsCount: number;
  recentProduction: ProductionReportRecord[];
  pendingCorrections: CorrectionRequestRecord[];
}
