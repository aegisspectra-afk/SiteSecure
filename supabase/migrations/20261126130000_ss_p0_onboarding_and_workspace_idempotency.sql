-- SITE SECURE Phase 0: Server-persisted onboarding draft, workspace onboarding completion,
-- legacy workspace backfill, and idempotent workspace creation.
-- Rollback: supabase/rollbacks/20261126130000_ss_p0_onboarding_and_workspace_idempotency.sql

-- 1) Pre-workspace onboarding draft persisted on user profile (RLS: owner self-update only).
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS onboarding_draft jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_onboarding_draft_is_object'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_onboarding_draft_is_object
      CHECK (jsonb_typeof(onboarding_draft) = 'object');
  END IF;
END $$;

-- 2) Workspace onboarding completion, metadata, creator ownership, and idempotency key.
-- Add onboarding_completed_at without default first so existing workspaces backfill from created_at.
ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS onboarding_metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL;

ALTER TABLE public.workspaces
  ADD COLUMN IF NOT EXISTS idempotency_key text;

-- Legacy safety backfill: every existing workspace is considered already onboarded.
UPDATE public.workspaces
SET onboarding_completed_at = COALESCE(created_at, now())
WHERE onboarding_completed_at IS NULL;

-- Non-onboarding inserts (legacy RPC/SQL) continue defaulting to completed immediately.
ALTER TABLE public.workspaces
  ALTER COLUMN onboarding_completed_at SET DEFAULT now();

-- Backfill created_by from earliest active owner membership where unambiguous.
UPDATE public.workspaces w
SET created_by = sub.user_id
FROM (
  SELECT DISTINCT ON (workspace_id) workspace_id, user_id
  FROM public.workspace_memberships
  WHERE role_key = 'owner' AND status = 'active'
  ORDER BY workspace_id, created_at ASC
) sub
WHERE w.id = sub.workspace_id
  AND w.created_by IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'workspaces_onboarding_metadata_is_object'
  ) THEN
    ALTER TABLE public.workspaces
      ADD CONSTRAINT workspaces_onboarding_metadata_is_object
      CHECK (jsonb_typeof(onboarding_metadata) = 'object');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'workspaces_idempotency_key_len'
  ) THEN
    ALTER TABLE public.workspaces
      ADD CONSTRAINT workspaces_idempotency_key_len
      CHECK (idempotency_key IS NULL OR char_length(idempotency_key) BETWEEN 8 AND 100);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS workspaces_created_by_idempotency_key_uidx
  ON public.workspaces (created_by, idempotency_key)
  WHERE created_by IS NOT NULL AND idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS workspaces_incomplete_created_by_idx
  ON public.workspaces (created_by, created_at DESC)
  WHERE onboarding_completed_at IS NULL;

-- 3) Protect created_by, idempotency_key, and onboarding_completed_at from direct client-side mutation.
CREATE OR REPLACE FUNCTION public.protect_workspace_onboarding_system_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (
    NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
    OR NEW.onboarding_completed_at IS DISTINCT FROM OLD.onboarding_completed_at
  ) THEN
    IF NOT public.ss_is_trusted_backend()
       AND current_user NOT IN ('postgres', 'supabase_admin')
       AND auth.uid() IS NOT NULL THEN
      RAISE EXCEPTION 'cannot change workspace onboarding system fields from a client session'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.protect_workspace_onboarding_system_fields() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.protect_workspace_onboarding_system_fields() TO service_role;

DROP TRIGGER IF EXISTS workspaces_protect_onboarding_system ON public.workspaces;
CREATE TRIGGER workspaces_protect_onboarding_system
  BEFORE UPDATE ON public.workspaces
  FOR EACH ROW EXECUTE FUNCTION public.protect_workspace_onboarding_system_fields();

-- 4) Atomic, idempotent workspace creation RPC (v2, service_role only) + backward-compatible 2-arg create_workspace.
CREATE OR REPLACE FUNCTION public.create_workspace_v2(
  p_name text,
  p_plan_key text DEFAULT 'free'::text,
  p_idempotency_key text DEFAULT NULL,
  p_onboarding boolean DEFAULT false,
  p_onboarding_metadata jsonb DEFAULT '{}'::jsonb,
  p_user_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_id uuid;
  v_existing_id uuid;
  v_uid uuid;
  v_plan text;
  v_feature text;
  v_meta jsonb;
  v_idem text;
  v_onboarding_meta jsonb;
BEGIN
  IF auth.uid() IS NOT NULL THEN
    v_uid := auth.uid();
    v_meta := COALESCE(auth.jwt() -> 'app_metadata', '{}'::jsonb);
  ELSIF public.ss_is_trusted_backend() AND p_user_id IS NOT NULL THEN
    v_uid := p_user_id;
    SELECT COALESCE(u.raw_app_meta_data, '{}'::jsonb)
    INTO v_meta
    FROM auth.users u
    WHERE u.id = v_uid;
    IF v_meta IS NULL THEN
      RAISE EXCEPTION 'UNAUTHENTICATED';
    END IF;
  ELSE
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF COALESCE(v_meta ->> 'workforce_only', '') IN ('true', 't', '1')
     OR COALESCE(v_meta ->> 'provisioned_via', '') = 'workforce' THEN
    RAISE EXCEPTION 'WORKFORCE_USER_CANNOT_CREATE_WORKSPACE';
  END IF;

  IF p_name IS NULL OR length(trim(p_name)) < 2 THEN
    RAISE EXCEPTION 'INVALID_NAME';
  END IF;

  v_plan := COALESCE(NULLIF(p_plan_key, ''), 'free');
  -- Self-service workspaces always start on Free. Other plans are platform-provisioned.
  IF v_plan <> 'free' THEN
    RAISE EXCEPTION 'INVALID_PLAN';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.plans WHERE key = v_plan) THEN
    RAISE EXCEPTION 'INVALID_PLAN';
  END IF;

  v_idem := NULLIF(trim(COALESCE(p_idempotency_key, '')), '');
  IF v_idem IS NOT NULL AND (char_length(v_idem) < 8 OR char_length(v_idem) > 100) THEN
    RAISE EXCEPTION 'INVALID_IDEMPOTENCY_KEY';
  END IF;

  v_onboarding_meta := CASE
    WHEN p_onboarding_metadata IS NULL OR jsonb_typeof(p_onboarding_metadata) <> 'object'
      THEN '{}'::jsonb
    ELSE p_onboarding_metadata
  END;

  IF v_idem IS NOT NULL OR p_onboarding IS TRUE THEN
    -- Serialize concurrent workspace creation / retries from the same user.
    PERFORM pg_advisory_xact_lock(hashtext('create_workspace:' || v_uid::text));
  END IF;

  -- Idempotent replay by (created_by, idempotency_key).
  IF v_idem IS NOT NULL THEN
    SELECT w.id
    INTO v_existing_id
    FROM public.workspaces w
    WHERE w.created_by = v_uid
      AND w.idempotency_key = v_idem
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      UPDATE public.profiles
      SET last_workspace_id = v_existing_id
      WHERE id = v_uid;
      RETURN v_existing_id;
    END IF;
  END IF;

  -- Onboarding creation reuses any active incomplete workspace owned by this user.
  IF p_onboarding IS TRUE THEN
    SELECT w.id
    INTO v_existing_id
    FROM public.workspaces w
    JOIN public.workspace_memberships wm ON wm.workspace_id = w.id
    WHERE wm.user_id = v_uid
      AND wm.role_key = 'owner'
      AND wm.status = 'active'
      AND w.status = 'active'
      AND w.onboarding_completed_at IS NULL
    ORDER BY w.created_at DESC
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      UPDATE public.workspaces
      SET name = trim(p_name),
          onboarding_metadata = COALESCE(onboarding_metadata, '{}'::jsonb) || v_onboarding_meta,
          idempotency_key = COALESCE(idempotency_key, v_idem),
          created_by = COALESCE(created_by, v_uid)
      WHERE id = v_existing_id;

      UPDATE public.profiles
      SET last_workspace_id = v_existing_id
      WHERE id = v_uid;

      RETURN v_existing_id;
    END IF;
  END IF;

  INSERT INTO public.workspaces (
    name,
    created_by,
    idempotency_key,
    onboarding_completed_at,
    onboarding_metadata
  )
  VALUES (
    trim(p_name),
    v_uid,
    v_idem,
    CASE WHEN p_onboarding THEN NULL ELSE now() END,
    v_onboarding_meta
  )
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

REVOKE ALL ON FUNCTION public.create_workspace_v2(text, text, text, boolean, jsonb, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_workspace_v2(text, text, text, boolean, jsonb, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.create_workspace(p_name text, p_plan_key text DEFAULT 'free'::text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  RETURN public.create_workspace_v2(p_name, p_plan_key, NULL, false, '{}'::jsonb, auth.uid());
END;
$function$;

REVOKE ALL ON FUNCTION public.create_workspace(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_workspace(text, text) TO authenticated, service_role;
