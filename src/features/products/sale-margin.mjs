function amount(input) {
  if (typeof input === "number") return input;
  if (typeof input === "string" && input.trim()) return Number(input);
  return NaN;
}

// Prices exclude any separately collected returnable deposit.
export function saleMargin(salePriceWithVat, vatRate, unitCostWithoutVat) {
  const sale = amount(salePriceWithVat);
  const vat = amount(vatRate);
  const cost = amount(unitCostWithoutVat);
  if ([sale, vat, cost].some(value => !Number.isFinite(value) || value < 0) || vat > 100) return null;

  // Preserve the four-decimal precision of the stored purchase cost.
  const grossPurchaseUnits = Math.round(Math.round(cost * 10000) * (1 + vat / 100));
  const grossSaleUnits = Math.round(sale * 100) * 100;
  const marginUnits = grossSaleUnits - grossPurchaseUnits;
  return {
    grossPurchase: grossPurchaseUnits / 10000,
    grossSale: grossSaleUnits / 10000,
    perUnit: marginUnits / 10000,
    fraction: grossSaleUnits > 0 ? marginUnits / grossSaleUnits : null,
  };
}

export function suggestedSalePrice(unitCostWithoutVat) {
  const cost = amount(unitCostWithoutVat);
  if (!Number.isFinite(cost) || cost < 0) return null;
  // 2.4 times the base purchase price, rounded once to whole cents.
  const costUnits = Math.round(cost * 10000);
  return Math.round(costUnits * 24 / 1000) / 100;
}
