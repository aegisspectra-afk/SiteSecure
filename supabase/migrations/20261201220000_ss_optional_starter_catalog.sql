-- Optional starter catalog: new workspaces no longer auto-seed SS-* products.
-- Categories / quote-terms defaults still seed via seed_workspace_defaults_base + seed_quote_terms_b7.
-- Starter products are loaded only when the API explicitly calls seed_starter_catalog
-- (onboarding "להתחיל עם קטלוג" or POST /catalog/starter).
--
-- Existing workspace products are NOT modified or deleted.
--
-- Rollback: supabase/rollbacks/rollback_20261201220000_ss_optional_starter_catalog.sql

CREATE OR REPLACE FUNCTION public.seed_workspace_defaults(p_workspace_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  PERFORM public.seed_workspace_defaults_base(p_workspace_id);
  -- Intentionally NOT calling seed_starter_catalog here (optional onboarding choice).
  PERFORM public.seed_quote_terms_b7(p_workspace_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.seed_workspace_defaults(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.seed_workspace_defaults(uuid) TO service_role;
