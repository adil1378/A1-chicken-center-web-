-- ==============================================================================
-- A1 Chicken Center — Phase 4 Database Migration: Step 5 Forward Catalog View Metadata
-- Migration: 20261120000005_catalog_view_category_metadata.sql
-- Description: Forward-only migration updating public_catalog_items view to expose
--              category display metadata (tagline, icon_name, display_order)
--              without modifying previously executed migrations.
-- ==============================================================================

DROP VIEW IF EXISTS public.public_catalog_items;

CREATE VIEW public.public_catalog_items
WITH (security_barrier = true) AS
SELECT 
    p.id AS product_id,
    p.category_id,
    c.name AS category_name,
    c.tagline AS category_tagline,
    c.icon_name AS category_icon_name,
    c.display_order AS category_display_order,
    p.name AS product_name,
    p.description,
    p.culinary_use,
    p.image_src,
    p.unit_type,
    p.default_weight,
    p.is_catch_weight,
    p.pieces_per_unit,
    -- Strictly whitelist approved customization keys to prevent internal data leakage
    pg_catalog.jsonb_build_object(
        'supportsPieceSize', COALESCE((p.customizations->>'supportsPieceSize')::boolean, false),
        'pieceSizes', COALESCE(p.customizations->'pieceSizes', '[]'::jsonb),
        'supportsSkinOption', COALESCE((p.customizations->>'supportsSkinOption')::boolean, false),
        'skinOptions', COALESCE(p.customizations->'skinOptions', '[]'::jsonb),
        'supportsKeema', COALESCE((p.customizations->>'supportsKeema')::boolean, false),
        'keemaOptions', COALESCE(p.customizations->'keemaOptions', '[]'::jsonb),
        'supportsCleaningStyle', COALESCE((p.customizations->>'supportsCleaningStyle')::boolean, false),
        'cleaningOptions', COALESCE(p.customizations->'cleaningOptions', '[]'::jsonb),
        'customNotesAllowed', COALESCE((p.customizations->>'customNotesAllowed')::boolean, true)
    ) AS customizations,
    p.display_order,
    pr.price_per_unit,
    pr.currency,
    pr.pricing_unit,
    COALESCE(av.status, 'unconfirmed'::public.availability_status_enum) AS availability_status
FROM public.products p
JOIN public.categories c ON p.category_id = c.id
LEFT JOIN public.product_price_history pr 
    ON p.id = pr.product_id 
    AND p.unit_type = pr.pricing_unit 
    AND pr.is_current = true
LEFT JOIN public.product_availability_logs av 
    ON p.id = av.product_id 
    AND av.is_current = true
WHERE p.is_active = true AND c.is_active = true;

ALTER VIEW public.public_catalog_items OWNER TO postgres;
GRANT SELECT ON public.public_catalog_items TO anon, authenticated;
