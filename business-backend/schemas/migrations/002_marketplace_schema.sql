-- Brings databases created from an older schema up to the marketplace (Grameen Bazaar) schema.
-- Additive and safe to re-run: creates only what is missing, never drops or deletes data.
-- Definitions are copied from schemas/sql/schema.sql (module 3.5 and the catalog mapping tables).

CREATE SCHEMA IF NOT EXISTS marketplace;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Columns the marketplace queries need (present in schema.sql, missing on older databases).
-- Added as nullable so this also works on tables that already hold rows.
ALTER TABLE catalog.products ADD COLUMN IF NOT EXISTS online_price DECIMAL(15,2);
ALTER TABLE catalog.products ADD COLUMN IF NOT EXISTS online_description TEXT;
ALTER TABLE catalog.products ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT false;
ALTER TABLE catalog.products ADD COLUMN IF NOT EXISTS is_marketplace_enabled BOOLEAN DEFAULT false;
ALTER TABLE catalog.products ADD COLUMN IF NOT EXISTS marketplace_status VARCHAR(50) DEFAULT 'draft';
CREATE INDEX IF NOT EXISTS idx_products_marketplace_enabled ON catalog.products(tenant_uuid, is_marketplace_enabled);

ALTER TABLE business.businesses ADD COLUMN IF NOT EXISTS business_name VARCHAR(255);
ALTER TABLE business.businesses ADD COLUMN IF NOT EXISTS business_name_en VARCHAR(255);
ALTER TABLE business.businesses ADD COLUMN IF NOT EXISTS logo_url VARCHAR(500);
ALTER TABLE business.businesses ADD COLUMN IF NOT EXISTS is_marketplace_enabled BOOLEAN DEFAULT true;

-- Category ↔ Marketplace category mapping (Phase 2: auto-mapped via trigram / alias)
CREATE TABLE IF NOT EXISTS catalog.category_marketplace_mapping (
    id BIGSERIAL PRIMARY KEY,
    category_uuid UUID UNIQUE NOT NULL,          -- tenant's category
    marketplace_category_uuid UUID NOT NULL,      -- canonical marketplace category
    auto_mapped BOOLEAN DEFAULT false,            -- true = set by auto-mapping, false = manually set by admin
    confidence DECIMAL(5,4),                      -- trigram similarity score (0.0–1.0); 1.0 for alias/manual
    mapping_source VARCHAR(20) DEFAULT 'manual',  -- 'alias' | 'trigram' | 'manual'
    needs_review BOOLEAN DEFAULT false,           -- true when 0.3 ≤ confidence < 0.6
    mapped_by UUID,                               -- admin user_uuid (NULL if auto)
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_cat_mp_mapping_marketplace ON catalog.category_marketplace_mapping(marketplace_category_uuid);
CREATE INDEX IF NOT EXISTS idx_cat_mp_mapping_needs_review ON catalog.category_marketplace_mapping(needs_review) WHERE needs_review = true;

-- Brand ↔ Marketplace brand mapping (Phase 2: auto-mapped via trigram / alias)
CREATE TABLE IF NOT EXISTS catalog.brand_marketplace_mapping (
    id BIGSERIAL PRIMARY KEY,
    brand_uuid UUID UNIQUE NOT NULL,             -- tenant's brand
    marketplace_brand_uuid UUID NOT NULL,         -- canonical marketplace brand
    auto_mapped BOOLEAN DEFAULT false,
    confidence DECIMAL(5,4),
    mapping_source VARCHAR(20) DEFAULT 'manual',  -- 'alias' | 'trigram' | 'manual'
    needs_review BOOLEAN DEFAULT false,
    mapped_by UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_brand_mp_mapping_marketplace ON catalog.brand_marketplace_mapping(marketplace_brand_uuid);
CREATE INDEX IF NOT EXISTS idx_brand_mp_mapping_needs_review ON catalog.brand_marketplace_mapping(needs_review) WHERE needs_review = true;

-- ============================================
-- MODULE 3.5: MARKETPLACE (Grameen Bazaar)
-- ============================================

-- Enable trigram extension for auto-similarity matching
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Canonical marketplace categories (admin-curated, hierarchical)
CREATE TABLE IF NOT EXISTS marketplace.categories (
    id BIGSERIAL PRIMARY KEY,
    category_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    parent_uuid UUID REFERENCES marketplace.categories(category_uuid) ON DELETE SET NULL,
    name VARCHAR(255) NOT NULL,          -- Bangla display name
    name_en VARCHAR(255) NOT NULL,       -- English display name
    slug VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,
    image_url VARCHAR(500),
    display_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mp_categories_parent ON marketplace.categories(parent_uuid);
CREATE INDEX IF NOT EXISTS idx_mp_categories_slug ON marketplace.categories(slug);
CREATE INDEX IF NOT EXISTS idx_mp_categories_active ON marketplace.categories(is_active);

-- Phase 1: Business type → marketplace category (one-time admin mapping, fully automatic)
CREATE TABLE IF NOT EXISTS marketplace.business_type_category_mapping (
    id BIGSERIAL PRIMARY KEY,
    business_type_uuid UUID UNIQUE NOT NULL,     -- references business.business_types
    marketplace_category_uuid UUID NOT NULL REFERENCES marketplace.categories(category_uuid) ON DELETE CASCADE,
    mapped_by UUID,                              -- admin user_uuid
    mapped_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_bt_mp_mapping_category ON marketplace.business_type_category_mapping(marketplace_category_uuid);

-- Phase 3: Known category aliases dictionary
CREATE TABLE IF NOT EXISTS marketplace.category_aliases (
    id BIGSERIAL PRIMARY KEY,
    alias VARCHAR(255) NOT NULL,                 -- e.g. "Electric & Electronics", "ইলেকট্রনিক্স"
    marketplace_category_uuid UUID NOT NULL REFERENCES marketplace.categories(category_uuid) ON DELETE CASCADE,
    created_by UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(alias)
);
CREATE INDEX IF NOT EXISTS idx_mp_aliases_lower ON marketplace.category_aliases(LOWER(alias));

-- Canonical marketplace brands (admin-curated)
CREATE TABLE IF NOT EXISTS marketplace.brands (
    id BIGSERIAL PRIMARY KEY,
    brand_uuid UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,          -- Bangla display name (or same as English if global brand)
    name_en VARCHAR(255) NOT NULL,       -- English display name
    slug VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,
    logo_url VARCHAR(500),
    website_url VARCHAR(500),
    display_order INT DEFAULT 0,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_mp_brands_slug ON marketplace.brands(slug);
CREATE INDEX IF NOT EXISTS idx_mp_brands_active ON marketplace.brands(is_active);

-- Phase 3: Known brand aliases dictionary
CREATE TABLE IF NOT EXISTS marketplace.brand_aliases (
    id BIGSERIAL PRIMARY KEY,
    alias VARCHAR(255) NOT NULL,
    marketplace_brand_uuid UUID NOT NULL REFERENCES marketplace.brands(brand_uuid) ON DELETE CASCADE,
    created_by UUID,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(alias)
);
CREATE INDEX IF NOT EXISTS idx_mp_brand_aliases_lower ON marketplace.brand_aliases(LOWER(alias));

-- Phase 2: Auto-map function (trigram + alias lookup)
CREATE OR REPLACE FUNCTION marketplace.auto_map_category_fn()
RETURNS TRIGGER AS $$
DECLARE
  v_mcat_uuid  UUID;
  v_confidence DECIMAL(5,4);
  v_source     VARCHAR(20);
BEGIN
  -- Skip if no marketplace categories exist yet
  IF NOT EXISTS (SELECT 1 FROM marketplace.categories WHERE is_active = true LIMIT 1) THEN
    RETURN NEW;
  END IF;

  -- Phase 3: Exact alias match (case-insensitive)
  SELECT marketplace_category_uuid INTO v_mcat_uuid
  FROM marketplace.category_aliases
  WHERE LOWER(TRIM(alias)) = LOWER(TRIM(NEW.name))
  LIMIT 1;

  IF v_mcat_uuid IS NOT NULL THEN
    v_confidence := 1.0;
    v_source     := 'alias';
  ELSE
    -- Phase 2: Trigram similarity across name and name_en
    SELECT mc.category_uuid,
           GREATEST(
             similarity(LOWER(NEW.name), LOWER(mc.name)),
             COALESCE(similarity(LOWER(NEW.name), LOWER(mc.name_en)), 0)
           )
    INTO v_mcat_uuid, v_confidence
    FROM marketplace.categories mc
    WHERE mc.is_active = true
      AND GREATEST(
            similarity(LOWER(NEW.name), LOWER(mc.name)),
            COALESCE(similarity(LOWER(NEW.name), LOWER(mc.name_en)), 0)
          ) >= 0.3
    ORDER BY GREATEST(
               similarity(LOWER(NEW.name), LOWER(mc.name)),
               COALESCE(similarity(LOWER(NEW.name), LOWER(mc.name_en)), 0)
             ) DESC
    LIMIT 1;

    v_source := 'trigram';
  END IF;

  IF v_mcat_uuid IS NOT NULL THEN
    INSERT INTO catalog.category_marketplace_mapping
      (category_uuid, marketplace_category_uuid, auto_mapped, confidence, mapping_source, needs_review)
    VALUES (
      NEW.category_uuid,
      v_mcat_uuid,
      true,
      v_confidence,
      v_source,
      v_confidence < 0.6
    )
    ON CONFLICT (category_uuid) DO UPDATE SET
      marketplace_category_uuid = EXCLUDED.marketplace_category_uuid,
      auto_mapped               = true,
      confidence                = EXCLUDED.confidence,
      mapping_source            = EXCLUDED.mapping_source,
      needs_review              = EXCLUDED.needs_review,
      updated_at                = CURRENT_TIMESTAMP
    WHERE catalog.category_marketplace_mapping.mapping_source != 'manual'; -- never overwrite manual mappings
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_auto_map_category ON catalog.categories;
CREATE TRIGGER trigger_auto_map_category
AFTER INSERT OR UPDATE OF name ON catalog.categories
FOR EACH ROW EXECUTE FUNCTION marketplace.auto_map_category_fn();

-- Phase 2: Auto-map brand function (alias → trigram fallback)
CREATE OR REPLACE FUNCTION marketplace.auto_map_brand_fn()
RETURNS TRIGGER AS $$
DECLARE
  v_mbrand_uuid UUID;
  v_confidence  DECIMAL(5,4);
  v_source      VARCHAR(20);
BEGIN
  -- Skip if no marketplace brands exist yet
  IF NOT EXISTS (SELECT 1 FROM marketplace.brands WHERE is_active = true LIMIT 1) THEN
    RETURN NEW;
  END IF;

  -- Phase 3: Exact alias match (case-insensitive)
  SELECT marketplace_brand_uuid INTO v_mbrand_uuid
  FROM marketplace.brand_aliases
  WHERE LOWER(TRIM(alias)) = LOWER(TRIM(NEW.name))
  LIMIT 1;

  IF v_mbrand_uuid IS NOT NULL THEN
    v_confidence := 1.0;
    v_source     := 'alias';
  ELSE
    -- Phase 2: Trigram similarity across name and name_en
    SELECT mb.brand_uuid,
           GREATEST(
             similarity(LOWER(NEW.name), LOWER(mb.name)),
             COALESCE(similarity(LOWER(NEW.name), LOWER(mb.name_en)), 0)
           )
    INTO v_mbrand_uuid, v_confidence
    FROM marketplace.brands mb
    WHERE mb.is_active = true
      AND GREATEST(
            similarity(LOWER(NEW.name), LOWER(mb.name)),
            COALESCE(similarity(LOWER(NEW.name), LOWER(mb.name_en)), 0)
          ) >= 0.3
    ORDER BY GREATEST(
               similarity(LOWER(NEW.name), LOWER(mb.name)),
               COALESCE(similarity(LOWER(NEW.name), LOWER(mb.name_en)), 0)
             ) DESC
    LIMIT 1;

    v_source := 'trigram';
  END IF;

  IF v_mbrand_uuid IS NOT NULL THEN
    INSERT INTO catalog.brand_marketplace_mapping
      (brand_uuid, marketplace_brand_uuid, auto_mapped, confidence, mapping_source, needs_review)
    VALUES (
      NEW.brand_uuid,
      v_mbrand_uuid,
      true,
      v_confidence,
      v_source,
      v_confidence < 0.6
    )
    ON CONFLICT (brand_uuid) DO UPDATE SET
      marketplace_brand_uuid = EXCLUDED.marketplace_brand_uuid,
      auto_mapped            = true,
      confidence             = EXCLUDED.confidence,
      mapping_source         = EXCLUDED.mapping_source,
      needs_review           = EXCLUDED.needs_review,
      updated_at             = CURRENT_TIMESTAMP
    WHERE catalog.brand_marketplace_mapping.mapping_source != 'manual';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_auto_map_brand ON catalog.brands;
CREATE TRIGGER trigger_auto_map_brand
AFTER INSERT OR UPDATE OF name ON catalog.brands
FOR EACH ROW EXECUTE FUNCTION marketplace.auto_map_brand_fn();

-- ============================================
-- MARKETPLACE SEED DATA
-- ============================================

-- Seed 13 canonical marketplace categories
INSERT INTO marketplace.categories (name, name_en, slug, display_order) VALUES
  ('নিত্যপণ্যে',   'Daily Essentials', 'daily-essentials', 1),
  ('ঔষধ',          'Medicine',         'medicine',          2),
  ('ফ্রেশ খাবার',  'Fresh Food',       'fresh-food',        3),
  ('শস্য',         'Grains',           'grains',            4),
  ('গার্মেন্টস',   'Garments',         'garments',          5),
  ('কসমেটিক্স',    'Cosmetics',        'cosmetics',         6),
  ('বই',           'Books',            'books',             7),
  ('নার্সারি',     'Nursery',          'nursery',           8),
  ('ইলেক্ট্রনিক্স','Electronics',      'electronics',       9),
  ('কেমিক্যাল',    'Chemicals',        'chemicals',         10),
  ('হার্ডওয়্যার',  'Hardware',         'hardware',          11),
  ('সার্ভিস',      'Service',          'service',           12),
  ('পশু খাদ্য',    'Animal Feed',      'animal-feed',       13)
ON CONFLICT (slug) DO NOTHING;

-- Seed common English & Bangla aliases → canonical categories
INSERT INTO marketplace.category_aliases (alias, marketplace_category_uuid) VALUES
  -- Daily Essentials
  ('Daily Essentials',   (SELECT category_uuid FROM marketplace.categories WHERE slug = 'daily-essentials')),
  ('Essentials',         (SELECT category_uuid FROM marketplace.categories WHERE slug = 'daily-essentials')),
  ('নিত্যপণ্য',          (SELECT category_uuid FROM marketplace.categories WHERE slug = 'daily-essentials')),
  ('নিত্য প্রয়োজনীয়',  (SELECT category_uuid FROM marketplace.categories WHERE slug = 'daily-essentials')),
  -- Medicine
  ('Medicine',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'medicine')),
  ('Medicines',          (SELECT category_uuid FROM marketplace.categories WHERE slug = 'medicine')),
  ('Pharmacy',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'medicine')),
  ('ওষুধ',               (SELECT category_uuid FROM marketplace.categories WHERE slug = 'medicine')),
  ('ঔষধপত্র',            (SELECT category_uuid FROM marketplace.categories WHERE slug = 'medicine')),
  -- Fresh Food
  ('Fresh Food',         (SELECT category_uuid FROM marketplace.categories WHERE slug = 'fresh-food')),
  ('Fresh Produce',      (SELECT category_uuid FROM marketplace.categories WHERE slug = 'fresh-food')),
  ('Vegetables',         (SELECT category_uuid FROM marketplace.categories WHERE slug = 'fresh-food')),
  ('Fruits',             (SELECT category_uuid FROM marketplace.categories WHERE slug = 'fresh-food')),
  ('সবজি',               (SELECT category_uuid FROM marketplace.categories WHERE slug = 'fresh-food')),
  ('তাজা খাবার',         (SELECT category_uuid FROM marketplace.categories WHERE slug = 'fresh-food')),
  -- Grains
  ('Grains',             (SELECT category_uuid FROM marketplace.categories WHERE slug = 'grains')),
  ('Rice',               (SELECT category_uuid FROM marketplace.categories WHERE slug = 'grains')),
  ('Cereals',            (SELECT category_uuid FROM marketplace.categories WHERE slug = 'grains')),
  ('চাল',                (SELECT category_uuid FROM marketplace.categories WHERE slug = 'grains')),
  ('শস্যদানা',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'grains')),
  -- Garments
  ('Garments',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'garments')),
  ('Clothing',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'garments')),
  ('Fashion',            (SELECT category_uuid FROM marketplace.categories WHERE slug = 'garments')),
  ('পোশাক',              (SELECT category_uuid FROM marketplace.categories WHERE slug = 'garments')),
  ('পোষাক',              (SELECT category_uuid FROM marketplace.categories WHERE slug = 'garments')),
  -- Cosmetics
  ('Cosmetics',          (SELECT category_uuid FROM marketplace.categories WHERE slug = 'cosmetics')),
  ('Beauty',             (SELECT category_uuid FROM marketplace.categories WHERE slug = 'cosmetics')),
  ('Personal Care',      (SELECT category_uuid FROM marketplace.categories WHERE slug = 'cosmetics')),
  ('সৌন্দর্য',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'cosmetics')),
  -- Books
  ('Books',              (SELECT category_uuid FROM marketplace.categories WHERE slug = 'books')),
  ('Stationery',         (SELECT category_uuid FROM marketplace.categories WHERE slug = 'books')),
  ('বই পুস্তক',          (SELECT category_uuid FROM marketplace.categories WHERE slug = 'books')),
  ('স্টেশনারি',          (SELECT category_uuid FROM marketplace.categories WHERE slug = 'books')),
  -- Nursery
  ('Nursery',            (SELECT category_uuid FROM marketplace.categories WHERE slug = 'nursery')),
  ('Plants',             (SELECT category_uuid FROM marketplace.categories WHERE slug = 'nursery')),
  ('Gardening',          (SELECT category_uuid FROM marketplace.categories WHERE slug = 'nursery')),
  ('গাছপালা',            (SELECT category_uuid FROM marketplace.categories WHERE slug = 'nursery')),
  -- Electronics
  ('Electronics',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'electronics')),
  ('Electric',              (SELECT category_uuid FROM marketplace.categories WHERE slug = 'electronics')),
  ('Electric & Electronics',(SELECT category_uuid FROM marketplace.categories WHERE slug = 'electronics')),
  ('Electrical',            (SELECT category_uuid FROM marketplace.categories WHERE slug = 'electronics')),
  ('ইলেকট্রিক',             (SELECT category_uuid FROM marketplace.categories WHERE slug = 'electronics')),
  ('ইলেকট্রনিক্স',          (SELECT category_uuid FROM marketplace.categories WHERE slug = 'electronics')),
  -- Chemicals
  ('Chemicals',          (SELECT category_uuid FROM marketplace.categories WHERE slug = 'chemicals')),
  ('Chemical',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'chemicals')),
  ('রাসায়নিক',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'chemicals')),
  -- Hardware
  ('Hardware',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'hardware')),
  ('Tools',              (SELECT category_uuid FROM marketplace.categories WHERE slug = 'hardware')),
  ('Hardware & Tools',   (SELECT category_uuid FROM marketplace.categories WHERE slug = 'hardware')),
  ('হার্ডওয়্যার সরঞ্জাম',(SELECT category_uuid FROM marketplace.categories WHERE slug = 'hardware')),
  -- Service
  ('Service',            (SELECT category_uuid FROM marketplace.categories WHERE slug = 'service')),
  ('Services',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'service')),
  ('সেবা',               (SELECT category_uuid FROM marketplace.categories WHERE slug = 'service')),
  -- Animal Feed
  ('Animal Feed',        (SELECT category_uuid FROM marketplace.categories WHERE slug = 'animal-feed')),
  ('Pet Food',           (SELECT category_uuid FROM marketplace.categories WHERE slug = 'animal-feed')),
  ('Livestock Feed',     (SELECT category_uuid FROM marketplace.categories WHERE slug = 'animal-feed')),
  ('পশু খাদ্য',          (SELECT category_uuid FROM marketplace.categories WHERE slug = 'animal-feed')),
  ('গবাদি পশুর খাবার',   (SELECT category_uuid FROM marketplace.categories WHERE slug = 'animal-feed'))
ON CONFLICT (alias) DO NOTHING;
