-- Rollback for 20261126130000_ss_p0_onboarding_and_workspace_idempotency.sql

-- 1) Restore standalone 2-arg create_workspace RPC and remove v2.
CREATE OR REPLACE FUNCTION public.create_workspace(p_name text, p_plan_key text DEFAULT 'free'::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
  v_uid uuid := auth.uid();
  v_plan text;
  v_feature text;
  v_meta jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  v_meta := COALESCE(auth.jwt() -> 'app_metadata', '{}'::jsonb);
  IF COALESCE(v_meta ->> 'workforce_only', '') IN ('true', 't', '1')
     OR COALESCE(v_meta ->> 'provisioned_via', '') = 'workforce' THEN
    RAISE EXCEPTION 'WORKFORCE_USER_CANNOT_CREATE_WORKSPACE';
  END IF;

  IF p_name IS NULL OR length(trim(p_name)) < 2 THEN
    RAISE EXCEPTION 'INVALID_NAME';
  END IF;

  v_plan := COALESCE(NULLIF(p_plan_key, ''), 'free');
  IF v_plan <> 'free' THEN
    RAISE EXCEPTION 'INVALID_PLAN';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plans WHERE key = v_plan) THEN
    RAISE EXCEPTION 'INVALID_PLAN';
  END IF;

  INSERT INTO public.workspaces (name)
  VALUES (trim(p_name))
  RETURNING id INTO v_id;

  INSERT INTO public.workspace_settings (workspace_id) VALUES (v_id);
  INSERT INTO public.workspace_counters (workspace_id, kind, last_value)
  VALUES
    (v_id, 'site', 0),
    (v_id, 'quote', 0),
    (v_id, 'job', 0),
    (v_id, 'warranty', 0),
    (v_id, 'ft', 0);

  INSERT INTO public.workspace_memberships (workspace_id, user_id, role_key)
  VALUES (v_id, v_uid, 'owner');

  INSERT INTO public.subscriptions (workspace_id, plan_key, status)
  VALUES (v_id, v_plan, 'active');

  IF v_plan = 'free' THEN
    FOREACH v_feature IN ARRAY ARRAY['fleet', 'ssp', 'workforce']::text[]
    LOOP
      IF EXISTS (
        SELECT 1
        FROM public.plan_features pf
        WHERE pf.plan_key = v_plan
          AND pf.feature_key = v_feature
      ) THEN
        IF NOT EXISTS (
          SELECT 1 FROM public.features f WHERE f.key = v_feature
        ) THEN
          RAISE EXCEPTION 'PRODUCT_DEFAULTS_UNAVAILABLE';
        END IF;

        INSERT INTO public.workspace_feature_overrides (workspace_id, feature_key, enabled)
        VALUES (v_id, v_feature, false);
      END IF;
    END LOOP;
  END IF;

  PERFORM public.seed_workspace_defaults(v_id);

  UPDATE public.profiles
  SET last_workspace_id = v_id
  WHERE id = v_uid;

  RETURN v_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_workspace(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_workspace(text, text) TO authenticated, service_role;

DROP FUNCTION IF EXISTS public.create_workspace_v2(text, text, text, boolean, jsonb, uuid);
DROP FUNCTION IF EXISTS public.create_workspace_v2(text, text, text, boolean, jsonb);

-- 2) Drop onboarding protection trigger & function.
DROP TRIGGER IF EXISTS workspaces_protect_onboarding_system ON public.workspaces;
DROP FUNCTION IF EXISTS public.protect_workspace_onboarding_system_fields();

-- 3) Drop indexes and constraints.
DROP INDEX IF EXISTS public.workspaces_incomplete_created_by_idx;
DROP INDEX IF EXISTS public.workspaces_created_by_idempotency_key_uidx;

ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_idempotency_key_len;
ALTER TABLE public.workspaces DROP CONSTRAINT IF EXISTS workspaces_onboarding_metadata_is_object;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_onboarding_draft_is_object;

-- 4) Remove added columns.
ALTER TABLE public.workspaces
  DROP COLUMN IF EXISTS idempotency_key,
  DROP COLUMN IF EXISTS created_by,
  DROP COLUMN IF EXISTS onboarding_metadata,
  DROP COLUMN IF EXISTS onboarding_completed_at;

ALTER TABLE public.profiles
  DROP COLUMN IF EXISTS onboarding_draft;
