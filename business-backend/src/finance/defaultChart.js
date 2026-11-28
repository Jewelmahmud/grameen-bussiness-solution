/**
 * The chart of accounts every tenant starts with (owner decision 2026-11-20). They are system
 * accounts (cannot be deleted); a tenant may add more of its own.
 */

const { assertScope } = require('../utils/businessScope');

const ACCOUNT = Object.freeze({
  CASH: '1000',
  BANK: '1010',
  MOBILE: '1020',
  RECEIVABLE: '1100',
  SUPPLIER_ADVANCE: '1150',
  INVENTORY: '1200',
  PAYABLE: '2000',
  TAX_PAYABLE: '2100',
  EQUITY: '3000',
  SALES: '4000',
  SHIPPING_INCOME: '4100',
  COGS: '5000',
  EXPENSES: '5100',
  DAMAGED_LOSS: '5150',
  SHIPPING_EXPENSE: '5160',
  BAD_DEBT: '5170',
});

const DEFAULT_ACCOUNTS = Object.freeze([
  { code: ACCOUNT.CASH, name: 'Cash', nameBn: 'নগদ', type: 'asset', category: 'current_asset' },
  { code: ACCOUNT.BANK, name: 'Bank', nameBn: 'ব্যাংক', type: 'asset', category: 'current_asset' },
  { code: ACCOUNT.MOBILE, name: 'Mobile Banking', nameBn: 'মোবাইল ব্যাংকিং', type: 'asset', category: 'current_asset' },
  { code: ACCOUNT.RECEIVABLE, name: 'Accounts Receivable', nameBn: 'পাওনা (গ্রাহক)', type: 'asset', category: 'current_asset' },
  { code: ACCOUNT.SUPPLIER_ADVANCE, name: 'Supplier Advances', nameBn: 'সরবরাহকারীকে অগ্রিম', type: 'asset', category: 'current_asset' },
  { code: ACCOUNT.INVENTORY, name: 'Inventory', nameBn: 'মজুত পণ্য', type: 'asset', category: 'current_asset' },
  { code: ACCOUNT.PAYABLE, name: 'Accounts Payable', nameBn: 'দেনা (সরবরাহকারী)', type: 'liability', category: 'current_liability' },
  { code: ACCOUNT.TAX_PAYABLE, name: 'VAT / Tax Payable', nameBn: 'ভ্যাট / কর প্রদেয়', type: 'liability', category: 'current_liability' },
  { code: ACCOUNT.EQUITY, name: "Owner's Equity", nameBn: 'মালিকের মূলধন', type: 'equity', category: 'equity' },
  { code: ACCOUNT.SALES, name: 'Sales', nameBn: 'বিক্রয়', type: 'revenue', category: 'sales' },
  { code: ACCOUNT.SHIPPING_INCOME, name: 'Shipping & Delivery Income', nameBn: 'ডেলিভারি / শিপিং আয়', type: 'revenue', category: 'other_income' },
  { code: ACCOUNT.COGS, name: 'Cost of Goods Sold', nameBn: 'বিক্রিত পণ্যের ক্রয়মূল্য', type: 'expense', category: 'cogs' },
  { code: ACCOUNT.EXPENSES, name: 'General Expenses', nameBn: 'সাধারণ খরচ', type: 'expense', category: 'operating_expense' },
  { code: ACCOUNT.DAMAGED_LOSS, name: 'Damaged Goods Loss', nameBn: 'ক্ষতিগ্রস্ত পণ্য লোকসান', type: 'expense', category: 'operating_expense' },
  { code: ACCOUNT.SHIPPING_EXPENSE, name: 'Shipping & Freight Expense', nameBn: 'পরিবহন ও শিপিং খরচ', type: 'expense', category: 'operating_expense' },
  { code: ACCOUNT.BAD_DEBT, name: 'Bad Debt Expense', nameBn: 'অনাদায়ী পাওনা (মওকুফ)', type: 'expense', category: 'operating_expense' },
]);

/** Which money account a payment method moves. Card, cheque and bank transfer all go through the bank. */
const METHOD_ACCOUNT = Object.freeze({
  cash: ACCOUNT.CASH,
  mobile_banking: ACCOUNT.MOBILE,
  bank_transfer: ACCOUNT.BANK,
  card: ACCOUNT.BANK,
  cheque: ACCOUNT.BANK,
  other: ACCOUNT.CASH,
});

const accountForMethod = (method) => METHOD_ACCOUNT[method] || ACCOUNT.CASH;

/**
 * Create any missing default account for the business (idempotent; existing accounts are never touched).
 * Takes a scope { tenantUuid, businessUuid }: every business has its own chart.
 */
async function ensureDefaultChart(client, scope) {
  const { tenantUuid, businessUuid } = assertScope(scope);
  const params = [tenantUuid, businessUuid];
  const rows = DEFAULT_ACCOUNTS.map((a) => {
    const base = params.length;
    params.push(a.code, a.name, a.nameBn, a.type, a.category);
    return `($1, $2, $${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, true, true)`;
  });
  await client.query(
    `INSERT INTO finance.chart_of_accounts
       (tenant_uuid, business_uuid, account_code, account_name, account_name_bn, account_type, account_category, is_active, is_system_account)
     VALUES ${rows.join(', ')}
     ON CONFLICT (tenant_uuid, business_uuid, account_code) DO NOTHING`,
    params,
  );
}

module.exports = { ACCOUNT, DEFAULT_ACCOUNTS, METHOD_ACCOUNT, accountForMethod, ensureDefaultChart };
