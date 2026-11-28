-- P0 Group A: Sync public.plan_features (+ accounting_documents feature) & Pro workforce capability flags
-- with packages/authz/catalog.json as canonical source of truth.
-- Local-first; non-destructive; corresponding rollback in supabase/rollbacks/20261126120000_ss_p0_plan_features_parity.sql.

INSERT INTO public.features (key)
VALUES ('accounting_documents')
ON CONFLICT (key) DO NOTHING;

-- Remove non-canonical plan_features rows for the 4 commercial plans
DELETE FROM public.plan_features
WHERE plan_key IN ('free', 'pro', 'business', 'enterprise')
  AND NOT (
    (plan_key = 'free' AND feature_key IN (
      'core', 'crm', 'sales', 'catalog', 'quotes', 'projects', 'service', 'settings'
    ))
    OR (plan_key = 'pro' AND feature_key IN (
      'core', 'crm', 'sales', 'catalog', 'quotes', 'projects', 'service', 'settings', 'team', 'audit'
    ))
    OR (plan_key = 'business' AND feature_key IN (
      'core', 'crm', 'sales', 'catalog', 'quotes', 'projects', 'service', 'settings',
      'inventory', 'fleet', 'ssp', 'workforce', 'finance', 'reports', 'automation',
      'team', 'audit', 'api'
    ))
    OR (plan_key = 'enterprise' AND feature_key IN (
      'core', 'crm', 'sales', 'catalog', 'quotes', 'projects', 'service', 'settings',
      'inventory', 'fleet', 'ssp', 'workforce', 'finance', 'accounting_documents',
      'reports', 'automation', 'team', 'audit', 'api', 'ai', 'branches'
    ))
  );

-- Seed exact canonical plan_features for free / pro / business / enterprise
INSERT INTO public.plan_features (plan_key, feature_key)
SELECT v.plan_key, v.feature_key
FROM (
  VALUES
    -- free (8)
    ('free', 'core'), ('free', 'crm'), ('free', 'sales'), ('free', 'catalog'),
    ('free', 'quotes'), ('free', 'projects'), ('free', 'service'), ('free', 'settings'),
    -- pro (10)
    ('pro', 'core'), ('pro', 'crm'), ('pro', 'sales'), ('pro', 'catalog'),
    ('pro', 'quotes'), ('pro', 'projects'), ('pro', 'service'), ('pro', 'settings'),
    ('pro', 'team'), ('pro', 'audit'),
    -- business (18)
    ('business', 'core'), ('business', 'crm'), ('business', 'sales'), ('business', 'catalog'),
    ('business', 'quotes'), ('business', 'projects'), ('business', 'service'), ('business', 'settings'),
    ('business', 'inventory'), ('business', 'fleet'), ('business', 'ssp'), ('business', 'workforce'),
    ('business', 'finance'), ('business', 'reports'), ('business', 'automation'),
    ('business', 'team'), ('business', 'audit'), ('business', 'api'),
    -- enterprise (21)
    ('enterprise', 'core'), ('enterprise', 'crm'), ('enterprise', 'sales'), ('enterprise', 'catalog'),
    ('enterprise', 'quotes'), ('enterprise', 'projects'), ('enterprise', 'service'), ('enterprise', 'settings'),
    ('enterprise', 'inventory'), ('enterprise', 'fleet'), ('enterprise', 'ssp'), ('enterprise', 'workforce'),
    ('enterprise', 'finance'), ('enterprise', 'accounting_documents'), ('enterprise', 'reports'),
    ('enterprise', 'automation'), ('enterprise', 'team'), ('enterprise', 'audit'),
    ('enterprise', 'api'), ('enterprise', 'ai'), ('enterprise', 'branches')
) AS v(plan_key, feature_key)
ON CONFLICT (plan_key, feature_key) DO NOTHING;

-- Fix Pro workforce capabilities inherited when 20261122160000 cloned business into pro
-- (20261122170000 intended workforce off for Pro).
INSERT INTO public.plan_capabilities (plan_key, capability_key, enabled, limit_value, config) VALUES
  ('pro', 'workforce.enabled', false, NULL, '{}'::jsonb),
  ('pro', 'workforce.max_people', false, 0, '{}'::jsonb),
  ('pro', 'workforce.scheduling', false, NULL, '{}'::jsonb),
  ('pro', 'workforce.certifications', false, NULL, '{}'::jsonb)
ON CONFLICT (plan_key, capability_key) DO UPDATE
SET enabled = EXCLUDED.enabled,
    limit_value = EXCLUDED.limit_value;
