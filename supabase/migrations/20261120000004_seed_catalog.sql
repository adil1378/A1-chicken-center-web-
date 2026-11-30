-- ==============================================================================
-- A1 Chicken Center — Phase 4 Database Migration: Step 4 Seed Catalog Data
-- Migration: 20261120000004_seed_catalog.sql
-- Description: Seeds the verified 7 categories and 12 products from Phase 3 
--              (products.ts) with unconfirmed pricing and availability.
-- ==============================================================================

-- 1. Insert Categories (7 Verified Categories)
INSERT INTO public.categories (id, name, tagline, icon_name, display_order, is_active) VALUES
('curry-cut', 'Curry Cut Chicken', 'Portioned bone-in pieces for homestyle gravies and curries', 'Utensils', 1, true),
('boneless', 'Boneless Chicken', 'Tender breast meat, tikka cubes, and freshly minced keema', 'Sparkles', 2, true),
('legs-drumsticks', 'Legs & Drumsticks', 'Juicy bone-in dark meat cuts for biryanis, roasts, and grills', 'Flame', 3, true),
('lollipop-wings', 'Lollipop & Wings', 'Specialty cut wings and party lollipops ready for cooking', 'Feather', 4, true),
('whole-chicken', 'Whole Dressed Chicken', 'Clean dressed whole carcass for roasting or custom cutting', 'Layers', 5, true),
('country-chicken', 'Country / Desi Chicken', 'Traditional chicken cuts with firm texture suited for slow cooking', 'Flame', 6, true),
('eggs', 'Farm Fresh Eggs', 'Table eggs in convenient packs and trays', 'Egg', 7, true)
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    tagline = EXCLUDED.tagline,
    icon_name = EXCLUDED.icon_name,
    display_order = EXCLUDED.display_order,
    is_active = EXCLUDED.is_active;

-- 2. Insert Products (12 Verified Products, unconfirmed packaging values kept NULL)
INSERT INTO public.products (
    id, category_id, name, description, culinary_use, image_src, 
    unit_type, default_weight, is_catch_weight, pieces_per_unit, 
    customizations, display_order, is_active
) VALUES
-- 1. Curry Cut Skinless
(
    'curry-cut-skinless', 'curry-cut', 'Curry Cut Chicken (Skinless)',
    'Bone-in chicken cut into even pieces without skin. Balanced mix of breast, leg, and back portions for rich curries.',
    'Home Chicken Curry, Tariwala Chicken, Korma, Handi',
    '/assets/images/diced-cubes.jpg',
    'kg', 1.00, true, NULL,
    '{"supportsPieceSize": true, "pieceSizes": ["Small (Curry)", "Medium (Standard)", "Large (Biryani)"], "supportsSkinOption": false, "supportsKeema": false, "customNotesAllowed": true}'::jsonb,
    1, true
),
-- 2. Curry Cut With Skin
(
    'curry-cut-with-skin', 'curry-cut', 'Curry Cut Chicken (With Skin)',
    'Traditional bone-in chicken cut with skin intact, helping retain juiciness and natural poultry fat during slow braising.',
    'Slow-Cooked Stews, Traditional Village Curries, Broths',
    '/assets/images/diced-cubes.jpg',
    'kg', 1.00, true, NULL,
    '{"supportsPieceSize": true, "pieceSizes": ["Small (Curry)", "Medium (Standard)", "Large (Biryani)"], "supportsSkinOption": false, "supportsKeema": false, "customNotesAllowed": true}'::jsonb,
    2, true
),
-- 3. Boneless Breast Fillet
(
    'boneless-breast-fillet', 'boneless', 'Boneless Breast Fillet',
    'Skinless, boneless whole breast fillets trimmed clean. Lean protein cut suited for pan cooking, slicing, or mincing.',
    'Grilled Chicken, Tandoori Tikka, Stir-Fries, Meal Prep',
    '/assets/images/boneless-breast.jpg',
    'kg', 1.00, true, NULL,
    '{"supportsPieceSize": true, "pieceSizes": ["Medium (Standard)", "Small (Curry)", "Large (Biryani)"], "supportsSkinOption": false, "supportsKeema": true, "keemaOptions": ["Regular Cut (Not Minced)", "Fine Keema (Minced)", "Coarse Keema"], "customNotesAllowed": true}'::jsonb,
    3, true
),
-- 4. Boneless Cubes (Tikka Cut)
(
    'boneless-cubes-tikka', 'boneless', 'Boneless Chicken Cubes (Tikka Cut)',
    'Bite-sized cubes cut from tender boneless breast meat. Sized consistently for skewers, quick stir-fries, and pasta.',
    'Chicken Tikka, Kebabs, Pasta, Fried Rice, Stir-Fry',
    '/assets/images/boneless-breast.jpg',
    'kg', 0.50, true, NULL,
    '{"supportsPieceSize": true, "pieceSizes": ["Small (Curry)", "Medium (Standard)"], "supportsSkinOption": false, "supportsKeema": false, "customNotesAllowed": true}'::jsonb,
    4, true
),
-- 5. Chicken Drumsticks
(
    'chicken-drumsticks', 'legs-drumsticks', 'Chicken Drumsticks',
    'Plump bone-in drumsticks with tender dark meat that holds moisture and absorbs rich marinades during cooking.',
    'Dum Biryani, Tandoori Drumsticks, Fried Chicken, Slow Gravies',
    '/assets/images/drumstick-cut.jpg',
    'kg', 1.00, true, NULL,
    '{"supportsSkinOption": true, "skinOptions": ["Skin Off", "Skin On"], "supportsPieceSize": false, "supportsKeema": false, "customNotesAllowed": true}'::jsonb,
    5, true
),
-- 6. Whole Chicken Leg Quarters
(
    'whole-leg-quarters', 'legs-drumsticks', 'Whole Chicken Leg Quarters',
    'Combined drumstick and thigh quarters on the bone. Can be kept whole for roasting or separated upon request.',
    'Slow Roasts, Biryani Quarters, Tandoori Chicken',
    '/assets/images/drumstick-cut.jpg',
    'kg', 1.00, true, NULL,
    '{"supportsSkinOption": true, "skinOptions": ["Skin Off", "Skin On"], "supportsPieceSize": true, "pieceSizes": ["Large (Biryani)", "Medium (Standard)"], "supportsKeema": false, "customNotesAllowed": true}'::jsonb,
    6, true
),
-- 7. Chicken Lollipop
(
    'chicken-lollipop', 'lollipop-wings', 'Chicken Lollipop (Cut & Shaped)',
    'Winglets cut and french-trimmed with meat pulled to one end to form the classic handle for frying or grilling.',
    'Indo-Chinese Chicken Lollipop, Barbecue, Crispy Appetizers',
    NULL,
    'kg', 0.50, true, NULL,
    '{"supportsSkinOption": false, "supportsPieceSize": false, "supportsKeema": false, "customNotesAllowed": true}'::jsonb,
    7, true
),
-- 8. Chicken Wings
(
    'chicken-wings', 'lollipop-wings', 'Chicken Wings',
    'Bone-in whole chicken wings including drumette and wingette. Great for baking, frying, or broths.',
    'Hot Wings, Barbecue Grills, Soup Broths, Crispy Wings',
    NULL,
    'kg', 1.00, true, NULL,
    '{"supportsPieceSize": true, "pieceSizes": ["Medium (Standard)", "Small (Curry)"], "supportsSkinOption": true, "skinOptions": ["Skin On", "Skin Off"], "supportsKeema": false, "customNotesAllowed": true}'::jsonb,
    8, true
),
-- 9. Whole Dressed Chicken
(
    'whole-dressed-chicken', 'whole-chicken', 'Whole Dressed Chicken',
    'Whole chicken carcass dressed with organs removed upon request. Suited for full bird roasting, tandoori, or home portioning.',
    'Whole Oven Roasting, Rotisserie, Tandoori Murgh, Broths',
    '/assets/images/whole-dressed-center.jpg',
    'kg', 1.00, true, NULL,
    '{"supportsCleaningStyle": true, "cleaningOptions": ["Standard Whole Bird Dressing", "Cut into Halves", "Portioned into 4 Quarters"], "supportsSkinOption": true, "skinOptions": ["Skin Off", "Skin On"], "supportsPieceSize": false, "supportsKeema": false, "customNotesAllowed": true}'::jsonb,
    9, true
),
-- 10. Country / Desi Chicken
(
    'country-desi-chicken', 'country-chicken', 'Country / Desi Chicken',
    'Country / Desi style chicken cuts offering firm muscle texture suited for traditional curry preparations and slow-simmered broths.',
    'Country Chicken Curry, Nati Koli Saaru, Traditional Soups',
    NULL,
    'kg', 1.00, true, NULL,
    '{"supportsPieceSize": true, "pieceSizes": ["Small (Curry)", "Medium (Standard)", "Large (Biryani)"], "supportsSkinOption": true, "skinOptions": ["Skin Off", "Skin On"], "supportsKeema": false, "customNotesAllowed": true}'::jsonb,
    10, true
),
-- 11. Farm Fresh Brown Eggs (pieces_per_unit NULL until confirmed by shop)
(
    'farm-fresh-brown-eggs', 'eggs', 'Farm Fresh Brown Eggs',
    'Farm-fresh brown table eggs in convenient trays for family cooking and everyday kitchen recipes.',
    'Boiled Eggs, Omelettes, Curries, Baking, Everyday Breakfast',
    NULL,
    'tray', NULL, false, NULL,
    '{"supportsPieceSize": false, "supportsSkinOption": false, "supportsKeema": false, "supportsCleaningStyle": false, "customNotesAllowed": false}'::jsonb,
    11, true
),
-- 12. Farm Fresh White Eggs (pieces_per_unit NULL until confirmed by shop)
(
    'farm-fresh-white-eggs', 'eggs', 'Farm Fresh White Eggs',
    'Farm-fresh white table eggs in protective packs for breakfast and home cooking recipes.',
    'Breakfast Cooking, Poached Eggs, Scrambles, Baking',
    NULL,
    'pack', NULL, false, NULL,
    '{"supportsPieceSize": false, "supportsSkinOption": false, "supportsKeema": false, "supportsCleaningStyle": false, "customNotesAllowed": false}'::jsonb,
    12, true
)
ON CONFLICT (id) DO UPDATE SET
    category_id = EXCLUDED.category_id,
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    culinary_use = EXCLUDED.culinary_use,
    image_src = EXCLUDED.image_src,
    unit_type = EXCLUDED.unit_type,
    default_weight = EXCLUDED.default_weight,
    is_catch_weight = EXCLUDED.is_catch_weight,
    pieces_per_unit = EXCLUDED.pieces_per_unit,
    customizations = EXCLUDED.customizations,
    display_order = EXCLUDED.display_order,
    is_active = EXCLUDED.is_active;

-- 3. Initialize Initial Availability Status (System-Seeded, actor_type = 'system', updated_by = NULL)
INSERT INTO public.product_availability_logs (
    product_id, status, internal_notes, reason_code, effective_from, effective_to, is_current, recorded_by_type, updated_by
)
SELECT 
    p.id, 'unconfirmed'::public.availability_status_enum, 'Initial catalog seed awaiting store counter confirmation', 'INITIAL_CATALOG_SEED',
    pg_catalog.now(), NULL, true, 'system'::public.audit_actor_type_enum, NULL
FROM public.products p
ON CONFLICT (product_id) WHERE (is_current = true) DO NOTHING;

-- 4. Initialize Initial Price Records (System-Seeded, actor_type = 'system', updated_by = NULL)
INSERT INTO public.product_price_history (
    product_id, pricing_unit, price_per_unit, currency, reason_for_change, effective_from, effective_to, is_current, recorded_by_type, updated_by
)
SELECT 
    p.id, p.unit_type, NULL, 'INR', 'Initial catalog seed awaiting daily counter pricing',
    pg_catalog.now(), NULL, true, 'system'::public.audit_actor_type_enum, NULL
FROM public.products p
ON CONFLICT (product_id, pricing_unit) WHERE (is_current = true) DO NOTHING;
