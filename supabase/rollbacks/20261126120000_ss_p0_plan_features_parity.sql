-- Rollback P0 Group A: restore prior plan_features and pro workforce capabilities.

DELETE FROM public.plan_features
WHERE plan_key = 'enterprise' AND feature_key = 'accounting_documents';

DELETE FROM public.features
WHERE key = 'accounting_documents'
  AND NOT EXISTS (SELECT 1 FROM public.plan_features pf WHERE pf.feature_key = 'accounting_documents')
  AND NOT EXISTS (SELECT 1 FROM public.workspace_feature_overrides wfo WHERE wfo.feature_key = 'accounting_documents');

-- Restore legacy free extra rows (fleet, workforce) and prior pro business clone baseline
INSERT INTO public.plan_features (plan_key, feature_key)
SELECT 'free', k
FROM unnest(ARRAY['fleet', 'workforce']) AS k
ON CONFLICT (plan_key, feature_key) DO NOTHING;

INSERT INTO public.plan_features (plan_key, feature_key)
SELECT 'pro', pf.feature_key
FROM public.plan_features pf
WHERE pf.plan_key = 'business'
ON CONFLICT (plan_key, feature_key) DO NOTHING;

INSERT INTO public.plan_capabilities (plan_key, capability_key, enabled, limit_value, config) VALUES
  ('pro', 'workforce.enabled', true, NULL, '{}'::jsonb),
  ('pro', 'workforce.max_people', true, 0, '{}'::jsonb),
  ('pro', 'workforce.scheduling', true, NULL, '{}'::jsonb),
  ('pro', 'workforce.certifications', true, NULL, '{}'::jsonb)
ON CONFLICT (plan_key, capability_key) DO UPDATE
SET enabled = EXCLUDED.enabled,
    limit_value = EXCLUDED.limit_value;
