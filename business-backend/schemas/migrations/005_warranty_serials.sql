-- Warranty per sold unit: serial / IMEI capture and customer lookup.
-- Additive and safe to re-run.

-- Product needs a serial number or IMEI for each unit at sale time (phones, electronics).
ALTER TABLE catalog.products ADD COLUMN IF NOT EXISTS requires_serial BOOLEAN DEFAULT false;

-- One warranty row per sold unit carries that unit's identity and a copy of the customer contact
-- (POS sales keep customer info only in order notes, so search needs its own copy).
ALTER TABLE warranty.warranties ADD COLUMN IF NOT EXISTS serial_number VARCHAR(100);
ALTER TABLE warranty.warranties ADD COLUMN IF NOT EXISTS imei VARCHAR(20);
ALTER TABLE warranty.warranties ADD COLUMN IF NOT EXISTS customer_name VARCHAR(255);
ALTER TABLE warranty.warranties ADD COLUMN IF NOT EXISTS customer_phone VARCHAR(30); -- last 10 digits
-- Older schema.sql named this user_uuid; local databases already have customer_uuid.
ALTER TABLE warranty.warranties ADD COLUMN IF NOT EXISTS customer_uuid UUID;
ALTER TABLE warranty.claims ADD COLUMN IF NOT EXISTS customer_uuid UUID;

CREATE INDEX IF NOT EXISTS idx_warranties_serial ON warranty.warranties (tenant_uuid, serial_number);
CREATE INDEX IF NOT EXISTS idx_warranties_imei ON warranty.warranties (tenant_uuid, imei);
CREATE INDEX IF NOT EXISTS idx_warranties_phone ON warranty.warranties (tenant_uuid, customer_phone);

-- One IMEI cannot be under two active warranties in the same shop.
CREATE UNIQUE INDEX IF NOT EXISTS uq_warranties_active_imei
  ON warranty.warranties (tenant_uuid, imei)
  WHERE imei IS NOT NULL AND status = 'active';
