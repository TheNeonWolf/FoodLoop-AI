import type {
  CharityMatchCandidate,
  DonationListing,
  DonationRequest,
  ForecastPoint,
  ImportValidationError,
  InventoryImportSummary,
  InventoryItem,
  PurchasingRecommendation,
  RetailerStore,
  SurplusRecommendation,
} from "./types";

export const MOCK_DATA_BANNER_TEXT =
  "Mock data active — simulated FoodLoop AI data until backend /api/v1 endpoints are connected.";

export const DEMO_STORES: RetailerStore[] = [
  {
    id: "STORE-001",
    code: "STORE-001",
    name: "FreshMart Central",
    region: "Downtown District",
    managerName: "Elena Ortiz (USER-RET-001)",
    role: "Perishables Operations Lead",
  },
  {
    id: "STORE-002",
    code: "STORE-002",
    name: "GreenGrocer North",
    region: "Northside",
    managerName: "Marcus Chen",
    role: "Regional Inventory Manager",
  },
  {
    id: "STORE-EMPTY",
    code: "STORE-003",
    name: "Harbor Fresh — New Store Setup",
    region: "South Pier",
    managerName: "Priya Nair",
    role: "Store Manager (Onboarding)",
    isBlankDemo: true,
  },
];

// Matches docs/API_CONTRACT.md Section 3.2 required columns
export const SAMPLE_INVENTORY_CSV = [
  "store_id,product_id,product_name,category,batch_id,stock_quantity,expiry_date,unit_price",
  "STORE-001,PROD-101,Greek Yogurt 500g,Dairy,BATCH-2026-01,45,2026-12-10,3.50",
  "STORE-001,PROD-102,Whole Pasture Milk 1L,Dairy,BATCH-2026-02,42,2026-12-08,2.85",
  "STORE-001,PROD-204,Sourdough Country Loaf,Bakery,BATCH-2026-03,28,2026-12-08,4.20",
  "STORE-001,PROD-305,Organic Baby Spinach 250g,Produce,BATCH-2026-04,64,2026-12-09,3.40",
  "STORE-001,PROD-410,Honeycrisp Apples 2kg,Produce,BATCH-2026-05,35,2026-12-15,5.50",
].join("\n");

const STORE_INVENTORY: Record<string, InventoryItem[]> = {
  "STORE-001": [
    {
      id: "1",
      sku: "PROD-102",
      name: "Whole Pasture Milk 1L",
      category: "Dairy",
      batchCode: "BATCH-2026-02",
      quantity: 42,
      unit: "units",
      unitCost: 2.85,
      expiryDate: "2026-12-08",
      hoursToExpiry: 16,
      urgency: "critical",
      storageType: "chilled",
      status: "in_stock",
    },
    {
      id: "2",
      sku: "PROD-204",
      name: "Sourdough Country Loaf",
      category: "Bakery",
      batchCode: "BATCH-2026-03",
      quantity: 28,
      unit: "units",
      unitCost: 4.2,
      expiryDate: "2026-12-08",
      hoursToExpiry: 19,
      urgency: "critical",
      storageType: "ambient",
      status: "in_stock",
    },
    {
      id: "3",
      sku: "PROD-305",
      name: "Organic Baby Spinach 250g",
      category: "Produce",
      batchCode: "BATCH-2026-04",
      quantity: 64,
      unit: "units",
      unitCost: 3.4,
      expiryDate: "2026-12-09",
      hoursToExpiry: 38,
      urgency: "expiring_soon",
      storageType: "chilled",
      status: "earmarked_donation",
    },
    {
      id: "4",
      sku: "PROD-101",
      name: "Greek Yogurt 500g",
      category: "Dairy",
      batchCode: "BATCH-2026-01",
      quantity: 45,
      unit: "units",
      unitCost: 3.5,
      expiryDate: "2026-12-10",
      hoursToExpiry: 72,
      urgency: "expiring_soon",
      storageType: "chilled",
      status: "in_stock",
    },
    {
      id: "5",
      sku: "PROD-410",
      name: "Honeycrisp Apples 2kg",
      category: "Produce",
      batchCode: "BATCH-2026-05",
      quantity: 35,
      unit: "units",
      unitCost: 5.5,
      expiryDate: "2026-12-15",
      hoursToExpiry: 176,
      urgency: "long_shelf",
      storageType: "chilled",
      status: "in_stock",
    },
  ],
  "STORE-002": [
    {
      id: "201",
      sku: "PROD-901",
      name: "Romaine Hearts 3-Pack",
      category: "Produce",
      batchCode: "BATCH-2026-11",
      quantity: 95,
      unit: "units",
      unitCost: 3.1,
      expiryDate: "2026-12-08",
      hoursToExpiry: 14,
      urgency: "critical",
      storageType: "chilled",
      status: "in_stock",
    },
    {
      id: "202",
      sku: "PROD-229",
      name: "Multigrain Sandwich Rolls 6ct",
      category: "Bakery",
      batchCode: "BATCH-2026-12",
      quantity: 48,
      unit: "units",
      unitCost: 3.6,
      expiryDate: "2026-12-09",
      hoursToExpiry: 41,
      urgency: "expiring_soon",
      storageType: "ambient",
      status: "in_stock",
    },
    {
      id: "203",
      sku: "PROD-118",
      name: "Oat Barista Blend 1L",
      category: "Dairy",
      batchCode: "BATCH-2026-13",
      quantity: 120,
      unit: "units",
      unitCost: 3.25,
      expiryDate: "2026-12-19",
      hoursToExpiry: 280,
      urgency: "long_shelf",
      storageType: "ambient",
      status: "in_stock",
    },
  ],
  "STORE-EMPTY": [],
};

const STORE_FORECASTS: Record<string, ForecastPoint[]> = {
  "STORE-001": [
    { date: "2026-12-07", label: "Dec 7", projectedDemand: 82, onHandStock: 134, projectedSurplus: 52 },
    { date: "2026-12-08", label: "Dec 8", projectedDemand: 76, onHandStock: 118, projectedSurplus: 42 },
    { date: "2026-12-09", label: "Dec 9", projectedDemand: 89, onHandStock: 108, projectedSurplus: 19 },
    { date: "2026-12-10", label: "Dec 10", projectedDemand: 94, onHandStock: 110, projectedSurplus: 16 },
    { date: "2026-12-11", label: "Dec 11", projectedDemand: 102, onHandStock: 126, projectedSurplus: 24 },
    { date: "2026-12-12", label: "Dec 12", projectedDemand: 114, onHandStock: 120, projectedSurplus: 6 },
    { date: "2026-12-13", label: "Dec 13", projectedDemand: 98, onHandStock: 105, projectedSurplus: 7 },
    { date: "2026-12-14", label: "Dec 14", projectedDemand: 85, onHandStock: 98, projectedSurplus: 13 },
    { date: "2026-12-15", label: "Dec 15", projectedDemand: 80, onHandStock: 92, projectedSurplus: 12 },
    { date: "2026-12-16", label: "Dec 16", projectedDemand: 88, onHandStock: 94, projectedSurplus: 6 },
    { date: "2026-12-17", label: "Dec 17", projectedDemand: 92, onHandStock: 104, projectedSurplus: 12 },
    { date: "2026-12-18", label: "Dec 18", projectedDemand: 106, onHandStock: 114, projectedSurplus: 8 },
    { date: "2026-12-19", label: "Dec 19", projectedDemand: 118, onHandStock: 122, projectedSurplus: 4 },
    { date: "2026-12-20", label: "Dec 20", projectedDemand: 110, onHandStock: 116, projectedSurplus: 6 },
  ],
  "STORE-002": [
    { date: "2026-12-07", label: "Dec 7", projectedDemand: 130, onHandStock: 210, projectedSurplus: 80 },
    { date: "2026-12-08", label: "Dec 8", projectedDemand: 142, onHandStock: 195, projectedSurplus: 53 },
    { date: "2026-12-09", label: "Dec 9", projectedDemand: 150, onHandStock: 178, projectedSurplus: 28 },
    { date: "2026-12-10", label: "Dec 10", projectedDemand: 148, onHandStock: 162, projectedSurplus: 14 },
    { date: "2026-12-11", label: "Dec 11", projectedDemand: 155, onHandStock: 170, projectedSurplus: 15 },
    { date: "2026-12-12", label: "Dec 12", projectedDemand: 164, onHandStock: 174, projectedSurplus: 10 },
    { date: "2026-12-13", label: "Dec 13", projectedDemand: 140, onHandStock: 148, projectedSurplus: 8 },
  ],
  "STORE-EMPTY": [],
};

const STORE_RECOMMENDATIONS: Record<string, SurplusRecommendation[]> = {
  "STORE-001": [
    {
      id: "10",
      sku: "PROD-101",
      productName: "Greek Yogurt 500g",
      category: "Dairy",
      batchCode: "BATCH-2026-01",
      projectedDemandQty: 27,
      projectedSurplusQty: 18,
      unit: "units",
      hoursToExpiry: 72,
      riskLevel: "high",
      recommendedAction: "donate",
      confidence: 0.82,
      estimatedWasteKg: 9.0,
      estimatedValue: 63.0,
      rationale:
        "Advisory estimate: baseline daily sales average 9 units/day; 18 of 45 units projected unsold before 2026-12-10.",
      status: "pending",
    },
    {
      id: "11",
      sku: "PROD-204",
      productName: "Sourdough Country Loaf",
      category: "Bakery",
      batchCode: "BATCH-2026-03",
      projectedDemandQty: 10,
      projectedSurplusQty: 18,
      unit: "units",
      hoursToExpiry: 19,
      riskLevel: "high",
      recommendedAction: "donate",
      confidence: 0.89,
      estimatedWasteKg: 13.5,
      estimatedValue: 75.6,
      rationale:
        "Estimated demand is below available stock before expiry. Staff must verify bread condition before listing.",
      status: "pending",
    },
    {
      id: "12",
      sku: "PROD-102",
      productName: "Whole Pasture Milk 1L",
      category: "Dairy",
      batchCode: "BATCH-2026-02",
      projectedDemandQty: 26,
      projectedSurplusQty: 16,
      unit: "units",
      hoursToExpiry: 16,
      riskLevel: "medium",
      recommendedAction: "markdown",
      confidence: 0.84,
      estimatedWasteKg: 16.0,
      estimatedValue: 45.6,
      rationale:
        "Evening markdown historically clears chilled dairy before closing cutoff.",
      status: "pending",
    },
    {
      id: "13",
      sku: "PROD-410",
      productName: "Honeycrisp Apples 2kg",
      category: "Produce",
      batchCode: "BATCH-2026-05",
      projectedDemandQty: 32,
      projectedSurplusQty: 3,
      unit: "units",
      hoursToExpiry: 176,
      riskLevel: "low",
      recommendedAction: "monitor",
      confidence: 0.79,
      estimatedWasteKg: 1.5,
      estimatedValue: 16.5,
      rationale:
        "Low expiry risk; normal weekend sell-through is expected to clear remaining stock.",
      status: "pending",
    },
  ],
  "STORE-002": [
    {
      id: "20",
      sku: "PROD-901",
      productName: "Romaine Hearts 3-Pack",
      category: "Produce",
      batchCode: "BATCH-2026-11",
      projectedDemandQty: 40,
      projectedSurplusQty: 55,
      unit: "units",
      hoursToExpiry: 14,
      riskLevel: "high",
      recommendedAction: "donate",
      confidence: 0.91,
      estimatedWasteKg: 27.5,
      estimatedValue: 170.5,
      rationale:
        "Chilled capacity over-allocated; 55 packs exceed projected morning demand.",
      status: "pending",
    },
  ],
  "STORE-EMPTY": [],
};

const STORE_PURCHASING_RECOMMENDATIONS: Record<
  string,
  PurchasingRecommendation[]
> = {
  "STORE-001": [
    {
      id: "pur-1",
      sku: "PROD-204",
      productName: "Sourdough Country Loaf",
      currentStock: 28,
      projectedDemand: 10,
      suggestedAdjustment: "Reduce next bake/order by 35%",
      rationale:
        "Tuesday bake volume consistently exceeded 3-day sell-through by 15–18 loaves.",
    },
    {
      id: "pur-2",
      sku: "PROD-101",
      productName: "Greek Yogurt 500g",
      currentStock: 45,
      projectedDemand: 27,
      suggestedAdjustment: "Pause next replenishment cycle",
      rationale:
        "Current on-hand stock covers 5 days of projected demand.",
    },
    {
      id: "pur-3",
      sku: "PROD-410",
      productName: "Honeycrisp Apples 2kg",
      currentStock: 35,
      projectedDemand: 32,
      suggestedAdjustment: "Keep current order par",
      rationale:
        "Stock and projected demand are balanced within 10%.",
    },
  ],
  "STORE-002": [
    {
      id: "pur-201",
      sku: "PROD-901",
      productName: "Romaine Hearts 3-Pack",
      currentStock: 95,
      projectedDemand: 40,
      suggestedAdjustment: "Reduce next order by 45%",
      rationale: "Chilled produce intake exceeded weekly demand.",
    },
  ],
  "STORE-EMPTY": [],
};

const STORE_DONATION_LISTINGS: Record<string, DonationListing[]> = {
  "STORE-001": [
    {
      id: "4",
      sku: "PROD-305",
      productName: "Organic Baby Spinach 250g",
      quantity: 32,
      unit: "units",
      expiryDate: "2026-12-09",
      pickupWindowStart: "09:00",
      pickupWindowEnd: "17:00",
      storageRequirement: "chilled",
      status: "active",
      notes: "Packed in 2 ventilated cold crates at receiving dock B.",
      createdAt: "2026-12-07T03:00:00Z",
    },
    {
      id: "5",
      sku: "PROD-410",
      productName: "Honeycrisp Apples 2kg",
      quantity: 14,
      unit: "units",
      expiryDate: "2026-12-15",
      pickupWindowStart: "14:00",
      pickupWindowEnd: "17:00",
      storageRequirement: "ambient",
      status: "scheduled",
      notes: "Reserved for Neighborhood Food Bridge.",
      createdAt: "2026-12-06T15:30:00Z",
    },
  ],
  "STORE-002": [
    {
      id: "21",
      sku: "PROD-901",
      productName: "Romaine Hearts 3-Pack",
      quantity: 40,
      unit: "units",
      expiryDate: "2026-12-08",
      pickupWindowStart: "15:00",
      pickupWindowEnd: "17:30",
      storageRequirement: "chilled",
      status: "active",
      notes: "Palletized in cooler bay 3.",
      createdAt: "2026-12-07T02:00:00Z",
    },
  ],
  "STORE-EMPTY": [],
};

const STORE_DONATION_REQUESTS: Record<string, DonationRequest[]> = {
  "STORE-001": [
    {
      id: "12",
      donationId: "4",
      charityName: "City Harvest Kitchen",
      charityContact: "CHARITY-001",
      productName: "Organic Baby Spinach 250g",
      requestedQty: 15,
      unit: "units",
      proposedPickupWindow: "2026-12-08 09:00-17:00",
      status: "pending",
      notes: "Can pick up tomorrow morning with refrigerated van.",
      requestedAt: "2026-12-07T03:05:00Z",
    },
    {
      id: "13",
      donationId: "5",
      charityName: "Neighborhood Food Bridge",
      charityContact: "CHARITY-002",
      productName: "Honeycrisp Apples 2kg",
      requestedQty: 14,
      unit: "units",
      proposedPickupWindow: "2026-12-07 14:00-17:00",
      status: "approved",
      notes: "Confirmed for afternoon pickup.",
      requestedAt: "2026-12-07T01:40:00Z",
    },
  ],
  "STORE-002": [
    {
      id: "22",
      donationId: "21",
      charityName: "City Harvest Kitchen",
      charityContact: "CHARITY-001",
      productName: "Romaine Hearts 3-Pack",
      requestedQty: 40,
      unit: "units",
      proposedPickupWindow: "Today, 15:30 - 16:30",
      status: "pending",
      notes: "Cold box truck arriving at Northgate dock 2.",
      requestedAt: "2026-12-07T02:45:00Z",
    },
  ],
  "STORE-EMPTY": [],
};

export function getMockInventory(storeId: string): InventoryItem[] {
  return (STORE_INVENTORY[storeId] ?? []).map((item) => ({ ...item }));
}

export function getMockForecasts(
  storeId: string,
  horizonDays: number
): ForecastPoint[] {
  const series = STORE_FORECASTS[storeId] ?? [];
  return series.slice(0, horizonDays).map((point) => ({ ...point }));
}

export function getMockRecommendations(storeId: string): SurplusRecommendation[] {
  return (STORE_RECOMMENDATIONS[storeId] ?? []).map((rec) => ({ ...rec }));
}

export function getMockPurchasingRecommendations(
  storeId: string
): PurchasingRecommendation[] {
  return (STORE_PURCHASING_RECOMMENDATIONS[storeId] ?? []).map((rec) => ({
    ...rec,
  }));
}

export function getMockCharityMatches(storeId: string): CharityMatchCandidate[] {
  if (storeId === "STORE-EMPTY") return [];
  return [
    {
      charityId: "CHARITY-001",
      charityName: "City Harvest Kitchen",
      location: "Downtown District",
      acceptedCategories: ["Dairy", "Produce", "Bakery", "Prepared Meals"],
      matchScore: 0.94,
      matchReasons: [
        "Accepts chilled & ambient food",
        "Within 1.8 km pickup radius",
        "Refrigerated van available 09:00–17:00",
      ],
      distanceLabel: "1.8 km",
      capacityFit: "High fit (up to 60 units)",
    },
    {
      charityId: "CHARITY-002",
      charityName: "Neighborhood Food Bridge",
      location: "Midtown East",
      acceptedCategories: ["Dairy", "Produce", "Bakery"],
      matchScore: 0.87,
      matchReasons: [
        "Category accepted by charity",
        "Same-day afternoon pickup window",
      ],
      distanceLabel: "3.2 km",
      capacityFit: "Good fit (up to 35 units)",
    },
  ];
}

export function getMockListings(storeId: string): DonationListing[] {
  return (STORE_DONATION_LISTINGS[storeId] ?? []).map((listing) => ({
    ...listing,
  }));
}

export function getMockRequests(storeId: string): DonationRequest[] {
  return (STORE_DONATION_REQUESTS[storeId] ?? []).map((req) => ({ ...req }));
}

export function simulateMockInventoryImport(
  fileName: string,
  csvText: string | null,
  simulateErrors: boolean
): InventoryImportSummary {
  const nowIso = new Date().toISOString();
  const importId = `IMP-${Math.floor(1000 + Math.random() * 9000)}`;

  if (simulateErrors) {
    const sampleErrors: ImportValidationError[] = [
      {
        row: 5,
        field: "stock_quantity",
        value: "-4",
        message: "stock_quantity must be a non-negative integer",
        suggestion: "Replace negative quantity with 0 or positive stock count.",
      },
      {
        row: 7,
        field: "expiry_date",
        value: "12/32/2026",
        message: "Invalid date format; expected ISO YYYY-MM-DD.",
        suggestion: "Use YYYY-MM-DD (for example, 2026-12-10).",
      },
      {
        row: 9,
        field: "batch_id",
        value: "BATCH-2026-01",
        message: "Duplicate batch identity (STORE-001, PROD-101, BATCH-2026-01) in upload",
        suggestion: "Ensure each (store_id, product_id, batch_id) appears once per file.",
      },
    ];
    return {
      importId,
      fileName,
      uploadedAt: nowIso,
      status: "completed_with_errors",
      totalRows: 12,
      importedCount: 8,
      updatedCount: 2,
      errorCount: sampleErrors.length,
      errors: sampleErrors,
      source: "mock",
    };
  }

  if (csvText) {
    const lines = csvText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const dataRows = lines.length > 1 ? lines.slice(1) : [];
    const errors: ImportValidationError[] = [];

    dataRows.forEach((line, index) => {
      const cols = line.split(",");
      const rowNum = index + 2;
      const productId = (cols[1] ?? "").trim();
      const qtyRaw = (cols[5] ?? "").trim();
      const expiryRaw = (cols[6] ?? "").trim();

      if (!productId) {
        errors.push({
          row: rowNum,
          field: "product_id",
          value: "(empty)",
          message: "Required product_id identifier is missing.",
          suggestion: "Provide a valid product code such as PROD-101.",
        });
      }
      const qtyNum = Number(qtyRaw);
      if (qtyRaw !== "" && (Number.isNaN(qtyNum) || qtyNum < 0)) {
        errors.push({
          row: rowNum,
          field: "stock_quantity",
          value: qtyRaw,
          message: "stock_quantity must be a non-negative integer.",
          suggestion: "Enter 0 or a positive integer.",
        });
      }
      if (expiryRaw && !/^\d{4}-\d{2}-\d{2}$/.test(expiryRaw)) {
        errors.push({
          row: rowNum,
          field: "expiry_date",
          value: expiryRaw,
          message: "expiry_date must parse as YYYY-MM-DD.",
          suggestion: "Reformat date as YYYY-MM-DD.",
        });
      }
    });

    const totalRows = Math.max(dataRows.length, 1);
    const errorRowCount = new Set(errors.map((e) => e.row)).size;
    const validRows = Math.max(totalRows - errorRowCount, 0);

    return {
      importId,
      fileName,
      uploadedAt: nowIso,
      status: errors.length > 0 ? "completed_with_errors" : "completed",
      totalRows,
      importedCount: validRows,
      updatedCount: 0,
      errorCount: errors.length,
      errors,
      source: "mock",
    };
  }

  return {
    importId,
    fileName,
    uploadedAt: nowIso,
    status: "completed",
    totalRows: 12,
    importedCount: 10,
    updatedCount: 2,
    errorCount: 0,
    errors: [],
    source: "mock",
  };
}
