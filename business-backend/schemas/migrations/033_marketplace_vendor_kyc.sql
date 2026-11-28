-- Migration 033: Marketplace Vendor KYC & Payout Settings (Phase 8 - S9)
-- Additive and safe to re-run.

CREATE SCHEMA IF NOT EXISTS marketplace;

CREATE TABLE IF NOT EXISTS marketplace.vendor_kyc (
    kyc_uuid UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_uuid UUID NOT NULL,
    business_uuid UUID NOT NULL UNIQUE REFERENCES business.businesses(business_uuid) ON DELETE CASCADE,
    nid_number VARCHAR(30) NOT NULL,
    trade_license VARCHAR(100),
    tin_number VARCHAR(50),
    payout_method VARCHAR(30) NOT NULL,
    payout_account VARCHAR(100) NOT NULL,
    payout_account_name VARCHAR(150),
    payout_bank_name VARCHAR(150),
    payout_schedule VARCHAR(20) NOT NULL DEFAULT 'weekly',
    verification_status VARCHAR(30) NOT NULL DEFAULT 'new',
    rejection_reason TEXT,
    submitted_at TIMESTAMP,
    reviewed_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_vendor_kyc_tenant ON marketplace.vendor_kyc(tenant_uuid);
CREATE INDEX IF NOT EXISTS idx_vendor_kyc_status ON marketplace.vendor_kyc(verification_status);
