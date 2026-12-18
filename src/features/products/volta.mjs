export const VOLTA_DEPOSIT = 0.10; // € per marked package; Despacho n.º 432/2026.
export const purchaseCost = new Intl.NumberFormat("pt-PT", {
  style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 4,
});

export function purchaseCostWithVolta(baseCost, hasVolta) {
  // Product costs are stored to four decimal places. Preserve that precision.
  const scale = 10_000;
  return (Math.round(Number(baseCost) * scale) + (hasVolta ? Math.round(VOLTA_DEPOSIT * scale) : 0)) / scale;
}
