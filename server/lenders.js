// Fictional lender catalogue. This is the server-only data that justifies a remote call.
export const LENDERS = [
  { id: 'L1', lender: 'Kaveri Bank', product: 'Personal Loan Prime', rate: 10.75, minIncome: 60000, maxFoir: 0.5, maxLoan: 2500000, maxTenure: 60, minAge: 23, maxAge: 58, minStability: 'B' },
  { id: 'L2', lender: 'Nimbus Credit', product: 'Salaried Express', rate: 12.5, minIncome: 35000, maxFoir: 0.55, maxLoan: 1000000, maxTenure: 48, minAge: 21, maxAge: 60, minStability: 'C' },
  { id: 'L3', lender: 'Aarna Finance', product: 'Flexi Personal', rate: 14.0, minIncome: 25000, maxFoir: 0.6, maxLoan: 500000, maxTenure: 36, minAge: 21, maxAge: 60, minStability: 'C' },
  { id: 'L4', lender: 'Sahyadri Co-op Bank', product: 'Gold Salaried', rate: 9.9, minIncome: 100000, maxFoir: 0.45, maxLoan: 4000000, maxTenure: 72, minAge: 25, maxAge: 58, minStability: 'A' },
  { id: 'L5', lender: 'Tarang NBFC', product: 'Quick Cash', rate: 18.5, minIncome: 15000, maxFoir: 0.65, maxLoan: 300000, maxTenure: 24, minAge: 21, maxAge: 62, minStability: 'D' },
  { id: 'L6', lender: 'Meridian Capital', product: 'Professional Plus', rate: 11.25, minIncome: 75000, maxFoir: 0.5, maxLoan: 3000000, maxTenure: 60, minAge: 25, maxAge: 60, minStability: 'B' },
  { id: 'L7', lender: 'Kaveri Bank', product: 'Starter Loan', rate: 13.25, minIncome: 30000, maxFoir: 0.5, maxLoan: 700000, maxTenure: 48, minAge: 21, maxAge: 45, minStability: 'B' },
];

export const MARKET_RATES = {
  repoRate: 5.5,
  avgPersonalLoanRate: 12.4,
  updated: '2026-11-28',
};
