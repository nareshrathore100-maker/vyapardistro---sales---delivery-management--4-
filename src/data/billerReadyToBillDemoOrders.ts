import type { Order, OrderItem, Product } from '../types';
import imgButterBiscuits from '../assets/images/demo_butter_biscuits_1797136747516.jpg';
import imgCookingOil from '../assets/images/demo_cooking_oil_1797136748680.jpg';
import imgDetergent from '../assets/images/demo_detergent_pack_1797136748040.jpg';
import imgGlucoseBiscuits from '../assets/images/demo_glucose_biscuits_1797136769543.jpg';
import imgIodizedSalt from '../assets/images/demo_iodized_salt_1797136749157.jpg';
import imgMasalaNoodles from '../assets/images/demo_masala_noodles_1797136749001.jpg';
import imgNamkeen from '../assets/images/demo_namkeen_snacks_1797136769100.jpg';
import imgPersonalCare from '../assets/images/demo_personal_care_1797136773955.jpg';
import imgSpicesTea from '../assets/images/demo_spices_tea_1797136750804.jpg';

export interface BillerDemoOrderMeta {
  tag: string;
  subtitle: string;
  highlights: string[];
  order: Order;
}

interface DemoSkuDef {
  id: string;
  name: string;
  hindiName: string;
  company: string;
  category: Product['category'];
  unit: string;
  casePack: number;
  rate: number;
  mrp: number;
  gstRate: number;
  imageUrl?: string;
  packingSize: string;
  godownLocation: string;
}

const DEMO_SKUS: DemoSkuDef[] = [
  {
    id: 'demo-sku-01',
    name: 'Britannia Good Day Butter Cookies 100g (Case 48)',
    hindiName: 'ब्रिटानिया गुड डे बटर कुकीज 100 ग्राम',
    company: 'Britannia',
    category: 'CONFECTIONERY',
    unit: 'Carton',
    casePack: 48,
    rate: 1120,
    mrp: 1200,
    gstRate: 18,
    imageUrl: imgButterBiscuits,
    packingSize: '48 x 100g',
    godownLocation: 'Rack A-01',
  },
  {
    id: 'demo-sku-02',
    name: 'Fortune Sunlite Refined Sunflower Oil 1L (Box 12)',
    hindiName: 'फॉर्च्यून रिफाइंड सनफ्लावर ऑयल 1 ली.',
    company: 'Fortune',
    category: 'EDIBLE_OIL',
    unit: 'Carton',
    casePack: 12,
    rate: 1620,
    mrp: 1740,
    gstRate: 5,
    imageUrl: imgCookingOil,
    packingSize: '12 x 1L Pouch',
    godownLocation: 'Bay B-02',
  },
  {
    id: 'demo-sku-03',
    name: 'Maggi 2-Minute Masala Noodles 70g (Case 96)',
    hindiName: 'मैगी 2-मिनट मसाला नूडल्स 70 ग्राम',
    company: 'Nestlé',
    category: 'NOODLES_SNACKS',
    unit: 'Carton',
    casePack: 96,
    rate: 1248,
    mrp: 1344,
    gstRate: 12,
    imageUrl: imgMasalaNoodles,
    packingSize: '96 x 70g',
    godownLocation: 'Rack A-04',
  },
  {
    id: 'demo-sku-04',
    name: 'Tata Iodized Salt 1kg (Bag 25)',
    hindiName: 'टाटा आयोडाइज्ड नमक 1 किग्रा',
    company: 'Tata',
    category: 'GRAINS',
    unit: 'Bag',
    casePack: 25,
    rate: 625,
    mrp: 700,
    gstRate: 0,
    imageUrl: imgIodizedSalt,
    packingSize: '25 x 1kg',
    godownLocation: 'Bay C-01',
  },
  {
    id: 'demo-sku-05',
    name: 'Everest Garam Masala & Assam Tea Combo Pack',
    hindiName: 'एवरेस्ट गरम मसाला एवं चाय पैक',
    company: 'Everest',
    category: 'SPICES',
    unit: 'Box',
    casePack: 24,
    rate: 1380,
    mrp: 1520,
    gstRate: 5,
    imageUrl: imgSpicesTea,
    packingSize: '24 x 100g',
    godownLocation: 'Rack D-03',
  },
  {
    id: 'demo-sku-06',
    name: 'Parle-G Original Gluco Biscuits 80g (Case 72)',
    hindiName: 'पारले-जी ग्लूकोज बिस्कुट 80 ग्राम',
    company: 'Parle',
    category: 'CONFECTIONERY',
    unit: 'Carton',
    casePack: 72,
    rate: 648,
    mrp: 720,
    gstRate: 18,
    imageUrl: imgGlucoseBiscuits,
    packingSize: '72 x 80g',
    godownLocation: 'Rack A-02',
  },
  {
    id: 'demo-sku-07',
    name: 'Surf Power Wash Detergent Powder 1kg (Bag 16)',
    hindiName: 'डिटर्जेंट पाउडर 1 किग्रा (बैग 16)',
    company: 'ITC',
    category: 'POOJA_HOME',
    unit: 'Bag',
    casePack: 16,
    rate: 1480,
    mrp: 1600,
    gstRate: 18,
    imageUrl: imgDetergent,
    packingSize: '16 x 1kg',
    godownLocation: 'Bay E-01',
  },
  {
    id: 'demo-sku-08',
    name: 'Bikaneri Bhujia & Aloo Sev Namkeen 200g (Case 30)',
    hindiName: 'बीकानेरी भुजिया एवं सेव नमकीन 200 ग्राम',
    company: 'Monika Industries',
    category: 'NOODLES_SNACKS',
    unit: 'Carton',
    casePack: 30,
    rate: 1320,
    mrp: 1500,
    gstRate: 12,
    imageUrl: imgNamkeen,
    packingSize: '30 x 200g',
    godownLocation: 'Rack B-06',
  },
  {
    id: 'demo-sku-09',
    name: 'Herbal Bath Soap & Hair Oil Personal Care Pack',
    hindiName: 'हर्बल स्नान साबुन व हेयर ऑयल पैक',
    company: 'Patanjali',
    category: 'POOJA_HOME',
    unit: 'Box',
    casePack: 36,
    rate: 1188,
    mrp: 1320,
    gstRate: 18,
    imageUrl: imgPersonalCare,
    packingSize: '36 Units',
    godownLocation: 'Rack F-02',
  },
  {
    id: 'demo-sku-10',
    name: 'Monika Industries 150ml Paper Cups (Box 2000)',
    hindiName: 'मोनिका 150ml पेपर कप बॉक्स',
    company: 'Monika Industries',
    category: 'PAPER_CUPS',
    unit: 'Box',
    casePack: 2000,
    rate: 940,
    mrp: 1100,
    gstRate: 18,
    packingSize: '2000 Pcs',
    godownLocation: 'Plant Shed-1',
  },
  {
    id: 'demo-sku-11',
    name: 'Britannia Marie Gold Family Pack 250g (Case 36)',
    hindiName: 'ब्रिटानिया मारी गोल्ड 250 ग्राम',
    company: 'Britannia',
    category: 'CONFECTIONERY',
    unit: 'Carton',
    casePack: 36,
    rate: 1152,
    mrp: 1260,
    gstRate: 18,
    imageUrl: imgButterBiscuits,
    packingSize: '36 x 250g',
    godownLocation: 'Rack A-03',
  },
  {
    id: 'demo-sku-12',
    name: 'Fortune Kachi Ghani Mustard Oil 1L Bottle (Case 12)',
    hindiName: 'फॉर्च्यून कच्ची घानी सरसों तेल 1 ली.',
    company: 'Fortune',
    category: 'EDIBLE_OIL',
    unit: 'Carton',
    casePack: 12,
    rate: 1860,
    mrp: 1980,
    gstRate: 5,
    imageUrl: imgCookingOil,
    packingSize: '12 x 1L PET',
    godownLocation: 'Bay B-04',
  },
  {
    id: 'demo-sku-13',
    name: 'MDH Kashmiri Mirch Powder 100g (Box 20)',
    hindiName: 'एमडीएच कश्मीरी मिर्च पाउडर 100 ग्राम',
    company: 'MDH',
    category: 'SPICES',
    unit: 'Box',
    casePack: 20,
    rate: 1460,
    mrp: 1600,
    gstRate: 5,
    imageUrl: imgSpicesTea,
    packingSize: '20 x 100g',
    godownLocation: 'Rack D-05',
  },
  {
    id: 'demo-sku-14',
    name: 'Nescafé Classic Instant Coffee 45g Jar (Case 24)',
    hindiName: 'नेस्केफे क्लासिक कॉफी 45 ग्राम जार',
    company: 'Nestlé',
    category: 'BEVERAGES',
    unit: 'Box',
    casePack: 24,
    rate: 3120,
    mrp: 3360,
    gstRate: 18,
    imageUrl: imgSpicesTea,
    packingSize: '24 x 45g',
    godownLocation: 'Rack A-07',
  },
  {
    id: 'demo-sku-15',
    name: 'Cadbury Dairy Milk ₹10 Display Box (Box 48)',
    hindiName: 'कैडबरी डेयरी मिल्क ₹10 बॉक्स',
    company: 'Cadbury',
    category: 'CONFECTIONERY',
    unit: 'Box',
    casePack: 48,
    rate: 432,
    mrp: 480,
    gstRate: 18,
    imageUrl: imgButterBiscuits,
    packingSize: '48 x 13.2g',
    godownLocation: 'Cooler Bay-1',
  },
  {
    id: 'demo-sku-16',
    name: 'Paper Boat Aamras & Jaljeera 200ml (Case 30)',
    hindiName: 'पेपर बोट आमरस एवं जलजीरा 200ml',
    company: 'Paper Boat',
    category: 'BEVERAGES',
    unit: 'Carton',
    casePack: 30,
    rate: 780,
    mrp: 900,
    gstRate: 12,
    imageUrl: imgNamkeen,
    packingSize: '30 x 200ml',
    godownLocation: 'Bay G-02',
  },
  {
    id: 'demo-sku-17',
    name: 'Bambino Roasted Vermicelli 400g (Case 30)',
    hindiName: 'बाम्बिनो रोस्टेड सेवई 400 ग्राम',
    company: 'Bambino',
    category: 'NOODLES_SNACKS',
    unit: 'Carton',
    casePack: 30,
    rate: 1290,
    mrp: 1410,
    gstRate: 5,
    imageUrl: imgMasalaNoodles,
    packingSize: '30 x 400g',
    godownLocation: 'Rack B-01',
  },
  {
    id: 'demo-sku-18',
    name: 'Tops Tomato Ketchup 950g Bottle (Case 12)',
    hindiName: 'टॉप्स टोमैटो केचप 950 ग्राम बोतल',
    company: 'Tops',
    category: 'NOODLES_SNACKS',
    unit: 'Carton',
    casePack: 12,
    rate: 1140,
    mrp: 1320,
    gstRate: 12,
    imageUrl: imgMasalaNoodles,
    packingSize: '12 x 950g',
    godownLocation: 'Rack B-03',
  },
  {
    id: 'demo-sku-19',
    name: 'Cycle Three-in-One Agarbatti Economy Pack (Box 24)',
    hindiName: 'साइकिल थ्री-इन-वन अगरबत्ती बॉक्स',
    company: 'Cycle Agarbatti',
    category: 'POOJA_HOME',
    unit: 'Box',
    casePack: 24,
    rate: 1080,
    mrp: 1200,
    gstRate: 5,
    imageUrl: imgPersonalCare,
    packingSize: '24 Packs',
    godownLocation: 'Rack F-04',
  },
  {
    id: 'demo-sku-20',
    name: 'Tata Sampann Turmeric Powder 200g (Box 25)',
    hindiName: 'टाटा सम्पन्न हल्दी पाउडर 200 ग्राम',
    company: 'Tata',
    category: 'SPICES',
    unit: 'Box',
    casePack: 25,
    rate: 1375,
    mrp: 1500,
    gstRate: 5,
    imageUrl: imgSpicesTea,
    packingSize: '25 x 200g',
    godownLocation: 'Rack D-01',
  },
  {
    id: 'demo-sku-21',
    name: 'Amul Pure Desi Ghee 1L Tin (Case 12)',
    hindiName: 'अमूल शुद्ध देसी घी 1 ली. टिन',
    company: 'Amul',
    category: 'GHEE',
    unit: 'Carton',
    casePack: 12,
    rate: 6960,
    mrp: 7320,
    gstRate: 12,
    imageUrl: imgCookingOil,
    packingSize: '12 x 1L Tin',
    godownLocation: 'Bay B-01',
  },
  {
    id: 'demo-sku-22',
    name: 'Perfetti Center Fresh Mint Jar (Box 12 Jars)',
    hindiName: 'सेंटर फ्रेश मिंट जार (12 जार)',
    company: 'Perfetti Van Melle',
    category: 'CONFECTIONERY',
    unit: 'Carton',
    casePack: 12,
    rate: 1560,
    mrp: 1800,
    gstRate: 18,
    imageUrl: imgGlucoseBiscuits,
    packingSize: '12 x 150 Pcs',
    godownLocation: 'Rack A-08',
  },
  {
    id: 'demo-sku-23',
    name: 'Lotte Choco Pie 12-Pack Family Box (Case 12)',
    hindiName: 'लोटे चोको पाई 12-पैक बॉक्स',
    company: 'Lotte',
    category: 'CONFECTIONERY',
    unit: 'Carton',
    casePack: 12,
    rate: 1740,
    mrp: 1920,
    gstRate: 18,
    imageUrl: imgButterBiscuits,
    packingSize: '12 x 336g',
    godownLocation: 'Rack A-05',
  },
  {
    id: 'demo-sku-24',
    name: 'Kopiko Cappuccino Candy Pouch (Case 24)',
    hindiName: 'कोपिको कैपुचीनो कैंडी पाउच',
    company: 'Kopiko',
    category: 'CONFECTIONERY',
    unit: 'Carton',
    casePack: 24,
    rate: 1680,
    mrp: 1920,
    gstRate: 18,
    imageUrl: imgGlucoseBiscuits,
    packingSize: '24 x 120g',
    godownLocation: 'Rack A-06',
  },
  {
    id: 'demo-sku-25',
    name: 'Veeba Veg Mayonnaise 250g Squeeze (Case 24)',
    hindiName: 'वीबा वेज मेयोनीज 250 ग्राम',
    company: 'Veeba',
    category: 'NOODLES_SNACKS',
    unit: 'Carton',
    casePack: 24,
    rate: 1824,
    mrp: 2040,
    gstRate: 12,
    imageUrl: imgMasalaNoodles,
    packingSize: '24 x 250g',
    godownLocation: 'Rack B-05',
  },
  {
    id: 'demo-sku-26',
    name: 'Monika Industries 210ml Tea Paper Cups (Box 1500)',
    hindiName: 'मोनिका 210ml चाय पेपर कप बॉक्स',
    company: 'Monika Industries',
    category: 'PAPER_CUPS',
    unit: 'Box',
    casePack: 1500,
    rate: 1050,
    mrp: 1200,
    gstRate: 18,
    packingSize: '1500 Pcs',
    godownLocation: 'Plant Shed-2',
  },
  {
    id: 'demo-sku-27',
    name: 'Tata Rock Salt / Sendha Namak 1kg (Bag 20)',
    hindiName: 'टाटा सेंधा नमक 1 किग्रा (बैग 20)',
    company: 'Tata',
    category: 'GRAINS',
    unit: 'Bag',
    casePack: 20,
    rate: 1440,
    mrp: 1600,
    gstRate: 0,
    imageUrl: imgIodizedSalt,
    packingSize: '20 x 1kg',
    godownLocation: 'Bay C-02',
  },
  {
    id: 'demo-sku-28',
    name: 'Ashoka Punjabi Chole & Mix Pickle 500g (Case 12)',
    hindiName: 'अशोका मिक्स अचार 500 ग्राम जार',
    company: 'Ashoka',
    category: 'SPICES',
    unit: 'Carton',
    casePack: 12,
    rate: 1260,
    mrp: 1440,
    gstRate: 12,
    imageUrl: imgSpicesTea,
    packingSize: '12 x 500g',
    godownLocation: 'Rack D-04',
  },
  {
    id: 'demo-sku-29',
    name: 'ITC Classmate Detergent Cake 250g (Case 48)',
    hindiName: 'डिटर्जेंट केक 250 ग्राम (केस 48)',
    company: 'ITC',
    category: 'POOJA_HOME',
    unit: 'Carton',
    casePack: 48,
    rate: 1056,
    mrp: 1200,
    gstRate: 18,
    imageUrl: imgDetergent,
    packingSize: '48 x 250g',
    godownLocation: 'Bay E-03',
  },
  {
    id: 'demo-sku-30',
    name: 'Monika Roasted Moong Dal Namkeen 150g (Case 36)',
    hindiName: 'मोनिका रोस्टेड मूंग दाल नमकीन 150 ग्राम',
    company: 'Monika Industries',
    category: 'NOODLES_SNACKS',
    unit: 'Carton',
    casePack: 36,
    rate: 1260,
    mrp: 1440,
    gstRate: 12,
    imageUrl: imgNamkeen,
    packingSize: '36 x 150g',
    godownLocation: 'Rack B-07',
  },
];

export const BILLER_DEMO_PRODUCT_MAP: Record<string, Product> = Object.fromEntries(
  DEMO_SKUS.map((sku) => [
    sku.id,
    {
      id: sku.id,
      name: sku.name,
      hindiName: sku.hindiName,
      company: sku.company,
      brand: sku.company,
      category: sku.category,
      unit: sku.unit,
      casePack: sku.casePack,
      ratePerUnit: sku.rate,
      sellingRate: sku.rate,
      mrp: sku.mrp,
      gstRate: sku.gstRate,
      gstPercent: sku.gstRate,
      stockCases: 120,
      imageUrl: sku.imageUrl,
      packingSize: sku.packingSize,
      godownLocation: sku.godownLocation,
      availability: 'AVAILABLE',
      isActive: true,
    } satisfies Product,
  ])
);

function makeItem(
  skuIndex: number,
  orderedQty: number,
  overrides: Partial<OrderItem> = {}
): OrderItem {
  const sku = DEMO_SKUS[skuIndex % DEMO_SKUS.length];
  const packedQty = overrides.packedQuantity !== undefined ? overrides.packedQuantity : orderedQty;
  const qtyForTotal = overrides.addedDuringPacking ? packedQty : orderedQty;
  return {
    productId: sku.id,
    productName: sku.name,
    company: sku.company,
    unit: sku.unit,
    packingUnit: sku.unit,
    casePack: sku.casePack,
    quantity: orderedQty,
    originalQuantity: orderedQty,
    packedQuantity: packedQty,
    rate: sku.rate,
    total: Number((qtyForTotal * sku.rate).toFixed(2)),
    packingStatus: 'PACKED',
    packedChecked: true,
    ...overrides,
  };
}

function buildOrderTotals(items: OrderItem[]): {
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
} {
  let subtotal = 0;
  let taxAmount = 0;
  for (const it of items) {
    const sku = BILLER_DEMO_PRODUCT_MAP[it.productId];
    const lineVal = Number(it.total || 0);
    subtotal += lineVal;
    const gst = Number(sku?.gstRate ?? 5);
    taxAmount += (lineVal * gst) / 100;
  }
  subtotal = Number(subtotal.toFixed(2));
  taxAmount = Number(taxAmount.toFixed(2));
  return {
    subtotal,
    taxAmount,
    totalAmount: Number((subtotal + taxAmount).toFixed(2)),
  };
}

export function createInitialBillerDemoOrders(): BillerDemoOrderMeta[] {
  const now = new Date();
  const created1 = new Date(now.getTime() - 4 * 60 * 60 * 1000).toISOString();
  const packed1 = new Date(now.getTime() - 95 * 60 * 1000).toISOString();

  const created2 = new Date(now.getTime() - 5 * 60 * 60 * 1000).toISOString();
  const packed2 = new Date(now.getTime() - 70 * 60 * 1000).toISOString();

  const created3 = new Date(now.getTime() - 6 * 60 * 60 * 1000).toISOString();
  const packed3 = new Date(now.getTime() - 45 * 60 * 1000).toISOString();

  const created4 = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  const packed4 = new Date(now.getTime() - 25 * 60 * 1000).toISOString();

  // 1. 5-Item Clean Ready-to-Bill Order (All Packed OK)
  const items5: OrderItem[] = [
    makeItem(0, 6),
    makeItem(1, 4),
    makeItem(2, 5),
    makeItem(3, 8),
    makeItem(4, 3),
  ];
  const tot5 = buildOrderTotals(items5);

  const demoOrder1: BillerDemoOrderMeta = {
    tag: 'SAMPLE 1 · 5 ITEMS · ALL PACKED OK',
    subtitle: 'Clean 5-SKU FMCG order with 100% matched packed quantities — ideal for fast List View & instant billing approval.',
    highlights: ['5/5 items matched · 0 discrepancies · Ready for direct BUSY billing'],
    order: {
      id: 'demo-rtb-order-5',
      orderNumber: 'DEMO-RTB-501',
      orderMode: 'MANUAL',
      orderSource: 'SALESMAN_MANUAL',
      orderSourceLabel: 'Salesman Order',
      retailerId: 'demo-ret-1',
      retailerName: 'Shree Ganesh Kirana & Super Mart',
      retailerPhone: '9829011223',
      village: 'Sojat City Main Bazaar',
      beatId: 'beat-1',
      salesmanId: 'u-salesman-1',
      salesmanName: 'Rahul Kumar',
      placedByRole: 'SALESMAN',
      items: items5,
      subtotal: tot5.subtotal,
      schemeDiscount: 0,
      taxAmount: tot5.taxAmount,
      totalAmount: tot5.totalAmount,
      originalTotalAmount: tot5.totalAmount,
      isEmergency: false,
      status: 'PACKED',
      createdAt: created1,
      assignedPackerId: 'u-packer-1',
      assignedPackerName: 'Ramesh Kumar',
      packerId: 'u-packer-1',
      packerName: 'Ramesh Kumar',
      packingCompletedAt: packed1,
      packedAt: packed1,
      packingLockStatus: 'COMPLETED',
      packedBoxesPackageCount: 18,
      packedPacketsPackageCount: 8,
      currentOrderVersion: 1,
      packerRemarks: 'All 5 SKUs verified and sealed in 26 total nag with batch stickers.',
    },
  };

  // 2. 12-Item Discrepancy Gate Order (Short, Out-of-Stock, Extra Packed, Missing)
  const items12: OrderItem[] = [
    makeItem(0, 10),
    makeItem(1, 8, {
      packedQuantity: 5,
      shortQuantity: 3,
      packingStatus: 'SHORT',
      packerNotes: 'Only 5 cartons available in Bay B-02; fresh truck expected tomorrow.',
    }),
    makeItem(2, 6),
    makeItem(3, 10),
    makeItem(4, 4, {
      packedQuantity: 0,
      shortQuantity: 4,
      packingStatus: 'OUT_OF_STOCK',
      cannotPackReason: 'Out of stock in godown (batch expired, quarantined).',
    }),
    makeItem(5, 12),
    makeItem(6, 5),
    makeItem(7, 6, {
      packedQuantity: 8,
      extraQuantity: 2,
      packingStatus: 'PACKED',
      quantityChangeReason: 'Shopkeeper called packer to add 2 extra cartons of Bhujia.',
    }),
    makeItem(8, 4),
    makeItem(9, 3), // No photo SKU to preview fallback thumbnail
    makeItem(10, 5, {
      packedQuantity: 3,
      shortQuantity: 2,
      packingStatus: 'SHORT',
      packerNotes: '2 cartons damaged during loading — kept aside.',
    }),
    makeItem(11, 4),
  ];
  const tot12 = buildOrderTotals(items12);

  const demoOrder2: BillerDemoOrderMeta = {
    tag: 'SAMPLE 2 · 12 ITEMS · DISCREPANCY GATE',
    subtitle: 'Contains Short-Packed, Out-of-Stock & Extra-Packed variances to test Discrepancy Gate, Qty Edit & Return to Packer.',
    highlights: ['4 discrepancies (2 short, 1 OOS, 1 extra) · Blocks billing until reviewed'],
    order: {
      id: 'demo-rtb-order-12',
      orderNumber: 'DEMO-RTB-502',
      orderMode: 'MANUAL',
      orderSource: 'SHOPKEEPER_SELF',
      orderSourceLabel: 'Shopkeeper Self Order',
      retailerId: 'demo-ret-2',
      retailerName: 'Mahaveer Wholesale Provision Store',
      retailerPhone: '9829044556',
      village: 'Sojat Road Station Area',
      beatId: 'beat-2',
      salesmanId: 'u-salesman-1',
      salesmanName: 'Vikram Singh',
      placedByRole: 'RETAILER',
      items: items12,
      subtotal: tot12.subtotal,
      schemeDiscount: 0,
      taxAmount: tot12.taxAmount,
      totalAmount: tot12.totalAmount,
      originalTotalAmount: tot12.totalAmount,
      isEmergency: true,
      status: 'PACKED',
      createdAt: created2,
      assignedPackerId: 'u-packer-2',
      assignedPackerName: 'Mahesh Choudhary',
      packerId: 'u-packer-2',
      packerName: 'Mahesh Choudhary',
      packingCompletedAt: packed2,
      packedAt: packed2,
      packingLockStatus: 'COMPLETED',
      packedBoxesPackageCount: 48,
      packedPacketsPackageCount: 15,
      currentOrderVersion: 1,
      packerRemarks: '2 items short and 1 Everest combo out of stock — please confirm final qty before billing.',
    },
  };

  // 3. 30-Item High-Volume Wholesale Order (Stress test List View + Step-by-Step View + Search)
  const items30: OrderItem[] = DEMO_SKUS.map((_sku, idx) => {
    const qty = (idx % 5) + 2;
    if (idx === 6) {
      return makeItem(idx, qty, {
        packedQuantity: Math.max(1, qty - 1),
        shortQuantity: 1,
        packingStatus: 'SHORT',
        packerNotes: '1 bag short on detergent pallet.',
      });
    }
    if (idx === 14) {
      return makeItem(idx, qty, {
        packedQuantity: qty,
        packingStatus: 'HOLD',
        packerNotes: 'Waiting for cooler ice-pack box before dispatch seal.',
      });
    }
    if (idx === 22) {
      return makeItem(idx, qty, {
        packedQuantity: 0,
        shortQuantity: qty,
        packingStatus: 'OUT_OF_STOCK',
        cannotPackReason: 'Lotte Choco Pie out of stock until Friday.',
      });
    }
    return makeItem(idx, qty);
  });
  const tot30 = buildOrderTotals(items30);

  const demoOrder3: BillerDemoOrderMeta = {
    tag: 'SAMPLE 3 · 30 ITEMS · WHOLESALE BULK',
    subtitle: 'Full 30-line stockist order across 18 FMCG brands — test fast search, Step-by-Step navigation & Review All summary.',
    highlights: ['30 distinct SKUs · 3 flagged items (1 short, 1 hold, 1 OOS)'],
    order: {
      id: 'demo-rtb-order-30',
      orderNumber: 'DEMO-RTB-503',
      orderMode: 'MANUAL',
      orderSource: 'BILLER_DIRECT',
      orderSourceLabel: 'Biller Created Order',
      retailerId: 'demo-ret-3',
      retailerName: 'Balaji Traders & Mega Distribution',
      retailerPhone: '9829077889',
      village: 'Pali Industrial Highway',
      beatId: 'beat-3',
      salesmanId: 'u-salesman-2',
      salesmanName: 'Deepak Rathore',
      placedByRole: 'BILLER',
      items: items30,
      subtotal: tot30.subtotal,
      schemeDiscount: 0,
      taxAmount: tot30.taxAmount,
      totalAmount: tot30.totalAmount,
      originalTotalAmount: tot30.totalAmount,
      isEmergency: false,
      status: 'PACKED',
      createdAt: created3,
      assignedPackerId: 'u-packer-1',
      assignedPackerName: 'Ramesh Kumar',
      packerId: 'u-packer-1',
      packerName: 'Ramesh Kumar',
      packingCompletedAt: packed3,
      packedAt: packed3,
      packingLockStatus: 'COMPLETED',
      packedBoxesPackageCount: 92,
      packedPacketsPackageCount: 24,
      currentOrderVersion: 1,
      packerRemarks: 'Large wholesale consignment packed across 3 pallets; check flagged items #7, #15 and #23.',
    },
  };

  // 4. 1-Item Single-SKU Express Order
  const items1: OrderItem[] = [makeItem(20, 5)];
  const tot1 = buildOrderTotals(items1);

  const demoOrder4: BillerDemoOrderMeta = {
    tag: 'SAMPLE 4 · 1 ITEM · EXPRESS SINGLE SKU',
    subtitle: 'Single high-value line item (Amul Pure Desi Ghee 1L Tin) to test single-item Step-by-Step & quick verification flow.',
    highlights: ['1/1 item packed · Express counter pickup · 0 discrepancies'],
    order: {
      id: 'demo-rtb-order-1',
      orderNumber: 'DEMO-RTB-504',
      orderMode: 'MANUAL',
      orderSource: 'SHOPKEEPER_SELF',
      orderSourceLabel: 'Shopkeeper Self Order',
      retailerId: 'demo-ret-4',
      retailerName: 'Khandelwal Sweets & Dairy Mart',
      retailerPhone: '9829099001',
      village: 'Bagri Nagar',
      beatId: 'beat-1',
      salesmanId: 'u-salesman-1',
      salesmanName: 'Rahul Kumar',
      placedByRole: 'RETAILER',
      items: items1,
      subtotal: tot1.subtotal,
      schemeDiscount: 0,
      taxAmount: tot1.taxAmount,
      totalAmount: tot1.totalAmount,
      originalTotalAmount: tot1.totalAmount,
      isEmergency: true,
      status: 'PACKED',
      createdAt: created4,
      assignedPackerId: 'u-packer-1',
      assignedPackerName: 'Ramesh Kumar',
      packerId: 'u-packer-1',
      packerName: 'Ramesh Kumar',
      packingCompletedAt: packed4,
      packedAt: packed4,
      packingLockStatus: 'COMPLETED',
      packedBoxesPackageCount: 5,
      packedPacketsPackageCount: 0,
      currentOrderVersion: 1,
      packerRemarks: '5 sealed tins checked and tagged for urgent dispatch.',
    },
  };

  return [demoOrder1, demoOrder2, demoOrder3, demoOrder4];
}
