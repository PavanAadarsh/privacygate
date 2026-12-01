// Local reconstruction: the server returns every offer for a coarse bucket;
// the browser decides exact eligibility with values the server never saw.

export function emiFor(principal, annualRatePct, months) {
  const r = annualRatePct / 12 / 100;
  if (!r) return principal / months;
  return (principal * r * (1 + r) ** months) / ((1 + r) ** months - 1);
}

const STABILITY_RANK = { A: 4, B: 3, C: 2, D: 1 };

export function rankOffers(offers, { monthlyIncome, obligations, loanAmount, tenure, age, stability }) {
  const ranked = offers.map((o) => {
    const months = Math.min(Number(tenure) || o.maxTenure, o.maxTenure);
    const emi = emiFor(Number(loanAmount), o.rate, months);
    const foirAfter = (obligations + emi) / monthlyIncome;
    const reasons = [];
    if (monthlyIncome < o.minIncome) reasons.push(`income below ₹${o.minIncome.toLocaleString('en-IN')}`);
    if (foirAfter > o.maxFoir) reasons.push(`FOIR after loan ${(foirAfter * 100).toFixed(0)}% > ${o.maxFoir * 100}%`);
    if (Number(loanAmount) > o.maxLoan) reasons.push(`exceeds max ₹${o.maxLoan.toLocaleString('en-IN')}`);
    if (age < o.minAge || age > o.maxAge) reasons.push(`age outside ${o.minAge}-${o.maxAge}`);
    if (STABILITY_RANK[stability] < STABILITY_RANK[o.minStability]) reasons.push(`needs stability ${o.minStability}`);
    return { ...o, months, emi: Math.round(emi), foirAfter, eligible: reasons.length === 0, reasons };
  });
  return ranked.sort((a, b) => b.eligible - a.eligible || a.rate - b.rate);
}
