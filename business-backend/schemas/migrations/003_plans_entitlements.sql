-- Subscription plans as data: feature switches + limits, and tenants linked by plan code.
-- Additive and safe to re-run.

CREATE TABLE IF NOT EXISTS core.subscription_plans (
    id BIGSERIAL PRIMARY KEY,
    plan_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    code VARCHAR(50) UNIQUE NOT NULL,
    name VARCHAR(255) NOT NULL,
    name_en VARCHAR(255),
    description TEXT,
    features JSONB,
    max_products INT,
    max_users INT DEFAULT 5,
    max_businesses INT DEFAULT 1,
    max_warehouses INT DEFAULT 1,
    subscription_amount DECIMAL(15,2) DEFAULT 0,
    subscription_currency_code VARCHAR(3) DEFAULT 'BDT',
    is_marketplace BOOLEAN DEFAULT false,
    display_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_subscription_plans_code ON core.subscription_plans(code);
CREATE INDEX IF NOT EXISTS idx_subscription_plans_is_active ON core.subscription_plans(is_active);

ALTER TABLE core.subscription_plans ADD COLUMN IF NOT EXISTS limits JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE core.subscription_plans ADD COLUMN IF NOT EXISTS annual_amount DECIMAL(15,2);
ALTER TABLE core.subscription_plans ADD COLUMN IF NOT EXISTS audience TEXT;
ALTER TABLE core.subscription_plans ADD COLUMN IF NOT EXISTS is_popular BOOLEAN DEFAULT false;

-- limits: null = unlimited. Prices in BDT.
INSERT INTO core.subscription_plans
  (code, name, name_en, audience, subscription_amount, annual_amount, features, limits,
   max_products, max_users, max_businesses, max_warehouses, is_marketplace, is_popular, display_order, is_active)
VALUES
  ('vendor_free', 'গ্রামীণ ভেন্ডর', 'Grameen Vendor', 'গ্রামীণ বাজারে বিনামূল্যে বিক্রি করুন', 0, 0,
   '["marketplace"]',
   '{"products": 100, "users": 1, "businesses": 1, "warehouses": 0, "pos_terminals": 0, "sms_per_month": 0}',
   100, 1, 1, 0, true, false, 1, true),
  ('dokandar', 'দোকানদার', 'Dokandar', 'একটি শাখার খুচরা দোকানের জন্য', 499, 4990,
   '["marketplace", "pos", "inventory", "sales", "purchasing", "customers", "khata", "reports", "sms"]',
   '{"products": 1500, "users": 3, "businesses": 1, "warehouses": 1, "pos_terminals": 1, "sms_per_month": 50}',
   1500, 3, 1, 1, false, true, 2, true),
  ('byabshayi', 'ব্যবসায়ী', 'Byabshayi', 'সুপারশপ, ফার্মেসি ও পাইকারির জন্য', 1199, 11990,
   '["marketplace", "pos", "inventory", "sales", "purchasing", "customers", "khata", "reports", "sms", "accounting", "multi_branch", "warehouses", "batch_expiry", "serial_warranty", "stock_transfer"]',
   '{"products": null, "users": 10, "businesses": 3, "warehouses": 2, "pos_terminals": 3, "sms_per_month": 200}',
   NULL, 10, 3, 2, false, false, 3, true),
  ('enterprise', 'এন্টারপ্রাইজ', 'Enterprise', 'চেইন শপ ও ডিস্ট্রিবিউটরের জন্য', 2999, 29990,
   '["marketplace", "pos", "inventory", "sales", "purchasing", "customers", "khata", "reports", "sms", "accounting", "multi_branch", "warehouses", "batch_expiry", "serial_warranty", "stock_transfer", "hr", "payroll", "courier", "custom_receipt"]',
   '{"products": null, "users": null, "businesses": null, "warehouses": null, "pos_terminals": null, "sms_per_month": 1000}',
   NULL, NULL, NULL, NULL, false, false, 4, true)
ON CONFLICT (code) DO UPDATE SET
  name = EXCLUDED.name,
  name_en = EXCLUDED.name_en,
  audience = EXCLUDED.audience,
  subscription_amount = EXCLUDED.subscription_amount,
  annual_amount = EXCLUDED.annual_amount,
  features = EXCLUDED.features,
  limits = EXCLUDED.limits,
  max_products = EXCLUDED.max_products,
  max_users = EXCLUDED.max_users,
  max_businesses = EXCLUDED.max_businesses,
  max_warehouses = EXCLUDED.max_warehouses,
  is_marketplace = EXCLUDED.is_marketplace,
  is_popular = EXCLUDED.is_popular,
  display_order = EXCLUDED.display_order,
  is_active = true,
  updated_at = CURRENT_TIMESTAMP;

-- The first plan generation is kept for history but no longer offered.
UPDATE core.subscription_plans
  SET is_active = false
  WHERE code IN ('marketplace', 'small_business', 'medium_business', 'big_business');

-- Tenants point at their plan by code. NULL = created before plans existed (keeps full access).
ALTER TABLE core.tenants
  ADD COLUMN IF NOT EXISTS plan_code VARCHAR(50) REFERENCES core.subscription_plans(code);
CREATE INDEX IF NOT EXISTS idx_tenants_plan_code ON core.tenants(plan_code);

UPDATE core.tenants
  SET plan_code = CASE subscription_plan::text
    WHEN 'small_business' THEN 'dokandar'
    WHEN 'medium_business' THEN 'byabshayi'
    WHEN 'mid_size_business' THEN 'byabshayi'
    WHEN 'big_business' THEN 'enterprise'
  END
  WHERE plan_code IS NULL
    AND subscription_plan::text IN ('small_business', 'medium_business', 'mid_size_business', 'big_business');
