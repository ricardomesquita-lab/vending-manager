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

  // Match the existing single-unit sales calculation: remove VAT to the cent,
  // then subtract the product cost, stored to four decimal places.
  const netCents = Math.round(Math.round(sale * 100) * 10000 / (10000 + Math.round(vat * 100)));
  const marginUnits = netCents * 100 - Math.round(cost * 10000);
  return {
    netSale: netCents / 100,
    perUnit: marginUnits / 10000,
    fraction: netCents > 0 ? marginUnits / (netCents * 100) : null,
  };
}
