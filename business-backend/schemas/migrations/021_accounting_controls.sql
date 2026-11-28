-- Migration 021: Accounting controls (fiscal periods, bank accounts & reconciliation, cheques/PDC, petty cash)
-- Additive and idempotent. Safe to re-run.

CREATE TABLE IF NOT EXISTS finance.fiscal_periods (
    period_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    period_type VARCHAR(20) NOT NULL DEFAULT 'month' CHECK (period_type IN ('month', 'quarter', 'year')),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    closing_entry_uuid UUID REFERENCES finance.journal_entries(entry_uuid) ON DELETE SET NULL,
    net_income NUMERIC(15, 2) NOT NULL DEFAULT 0,
    closed_at TIMESTAMP,
    closed_by_uuid UUID,
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CHECK (end_date >= start_date)
);

CREATE INDEX IF NOT EXISTS idx_fiscal_periods_scope
    ON finance.fiscal_periods (tenant_uuid, business_uuid, end_date DESC);

CREATE TABLE IF NOT EXISTS finance.bank_accounts (
    bank_account_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    account_uuid UUID NOT NULL REFERENCES finance.chart_of_accounts(account_uuid) ON DELETE RESTRICT,
    bank_name VARCHAR(150) NOT NULL,
    branch_name VARCHAR(150),
    account_number VARCHAR(80) NOT NULL,
    account_holder VARCHAR(150),
    routing_number VARCHAR(50),
    account_type VARCHAR(30) NOT NULL DEFAULT 'current' CHECK (account_type IN ('current', 'savings', 'mobile_wallet', 'other')),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, account_number)
);

CREATE INDEX IF NOT EXISTS idx_bank_accounts_scope
    ON finance.bank_accounts (tenant_uuid, business_uuid, is_active);

CREATE TABLE IF NOT EXISTS finance.bank_reconciliations (
    reconciliation_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    bank_account_uuid UUID NOT NULL REFERENCES finance.bank_accounts(bank_account_uuid) ON DELETE CASCADE,
    statement_date DATE NOT NULL,
    statement_balance NUMERIC(15, 2) NOT NULL,
    book_balance NUMERIC(15, 2) NOT NULL DEFAULT 0,
    cleared_balance NUMERIC(15, 2) NOT NULL DEFAULT 0,
    difference NUMERIC(15, 2) NOT NULL DEFAULT 0,
    cleared_ledger_uuids JSONB NOT NULL DEFAULT '[]'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'completed' CHECK (status IN ('draft', 'completed')),
    notes TEXT,
    reconciled_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_bank_reconciliations_scope
    ON finance.bank_reconciliations (tenant_uuid, business_uuid, bank_account_uuid, statement_date DESC);

CREATE TABLE IF NOT EXISTS finance.cheques (
    cheque_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    cheque_number VARCHAR(80) NOT NULL,
    direction VARCHAR(20) NOT NULL CHECK (direction IN ('received', 'issued')),
    bank_account_uuid UUID REFERENCES finance.bank_accounts(bank_account_uuid) ON DELETE SET NULL,
    bank_name VARCHAR(150) NOT NULL,
    party_name VARCHAR(150) NOT NULL,
    issue_date DATE NOT NULL,
    maturity_date DATE NOT NULL,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'deposited', 'cleared', 'bounced', 'cancelled')),
    cleared_date DATE,
    journal_entry_uuid UUID REFERENCES finance.journal_entries(entry_uuid) ON DELETE SET NULL,
    notes TEXT,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, direction, cheque_number)
);

CREATE INDEX IF NOT EXISTS idx_cheques_scope
    ON finance.cheques (tenant_uuid, business_uuid, status, maturity_date);

CREATE TABLE IF NOT EXISTS finance.petty_cash_vouchers (
    voucher_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL REFERENCES core.tenants(tenant_uuid) ON DELETE CASCADE,
    business_uuid UUID NOT NULL REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    voucher_number VARCHAR(50) NOT NULL,
    voucher_date DATE NOT NULL,
    voucher_type VARCHAR(20) NOT NULL CHECK (voucher_type IN ('replenish', 'disburse')),
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    payee VARCHAR(150),
    purpose TEXT NOT NULL,
    source_account_uuid UUID REFERENCES finance.chart_of_accounts(account_uuid) ON DELETE SET NULL,
    expense_account_uuid UUID REFERENCES finance.chart_of_accounts(account_uuid) ON DELETE SET NULL,
    journal_entry_uuid UUID REFERENCES finance.journal_entries(entry_uuid) ON DELETE SET NULL,
    created_by_uuid UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (tenant_uuid, business_uuid, voucher_number)
);

CREATE INDEX IF NOT EXISTS idx_petty_cash_scope
    ON finance.petty_cash_vouchers (tenant_uuid, business_uuid, voucher_date DESC);
