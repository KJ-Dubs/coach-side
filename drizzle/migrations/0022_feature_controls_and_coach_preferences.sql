CREATE TABLE public.feature_controls (
  key text PRIMARY KEY,
  status text NOT NULL DEFAULT 'off',
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feature_controls_status_valid CHECK (
    (key = 'ai_enhancements_master' AND status IN ('off', 'on')) OR
    (key <> 'ai_enhancements_master' AND status IN ('off', 'beta', 'on'))
  )
);
GRANT SELECT ON public.feature_controls TO authenticated;
GRANT ALL ON public.feature_controls TO service_role;
ALTER TABLE public.feature_controls ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.feature_control_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feature_key text NOT NULL REFERENCES public.feature_controls(key) ON DELETE CASCADE,
  team_id uuid REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id uuid,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT feature_control_grants_one_target CHECK (
    (team_id IS NOT NULL AND user_id IS NULL) OR
    (team_id IS NULL AND user_id IS NOT NULL)
  ),
  CONSTRAINT feature_control_grants_not_ai_master CHECK (feature_key <> 'ai_enhancements_master')
);
CREATE UNIQUE INDEX feature_control_grants_team_unique ON public.feature_control_grants(feature_key, team_id) WHERE team_id IS NOT NULL;
CREATE UNIQUE INDEX feature_control_grants_user_unique ON public.feature_control_grants(feature_key, user_id) WHERE user_id IS NOT NULL;
CREATE INDEX feature_control_grants_user_idx ON public.feature_control_grants(user_id, feature_key);
CREATE INDEX feature_control_grants_team_idx ON public.feature_control_grants(team_id, feature_key);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feature_control_grants TO authenticated;
GRANT ALL ON public.feature_control_grants TO service_role;
ALTER TABLE public.feature_control_grants ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.feature_control_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feature_key text NOT NULL,
  action text NOT NULL,
  status text,
  target_team_id uuid,
  target_user_id uuid,
  actor_user_id uuid,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX feature_control_audit_created_idx ON public.feature_control_audit(created_at DESC);
GRANT SELECT, INSERT ON public.feature_control_audit TO authenticated;
GRANT ALL ON public.feature_control_audit TO service_role;
ALTER TABLE public.feature_control_audit ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.coach_experience_preferences (
  user_id uuid PRIMARY KEY,
  interface_mode text NOT NULL DEFAULT 'expanded' CHECK (interface_mode IN ('simplified', 'expanded')),
  hidden_nav_keys text[] NOT NULL DEFAULT '{}'::text[],
  hidden_feature_keys text[] NOT NULL DEFAULT '{}'::text[],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.coach_experience_preferences TO authenticated;
GRANT ALL ON public.coach_experience_preferences TO service_role;
ALTER TABLE public.coach_experience_preferences ENABLE ROW LEVEL SECURITY;

INSERT INTO public.feature_controls(key, status) VALUES
  ('ai_enhancements_master', 'off'),
  ('ai_play_search', 'off'),
  ('playmaker_shortcuts', 'off'),
  ('enhanced_discovery', 'off'),
  ('ai_practice_generation', 'off'),
  ('play_discussions', 'off'),
  ('rotation_planner', 'off');

CREATE POLICY "Signed-in users can read rollout states"
ON public.feature_controls FOR SELECT TO authenticated USING (true);
CREATE POLICY "Owners can insert rollout states"
ON public.feature_controls FOR INSERT TO authenticated WITH CHECK ((select public.is_app_admin()));
CREATE POLICY "Owners can update rollout states"
ON public.feature_controls FOR UPDATE TO authenticated
USING ((select public.is_app_admin())) WITH CHECK ((select public.is_app_admin()));
CREATE POLICY "Owners can delete rollout states"
ON public.feature_controls FOR DELETE TO authenticated USING ((select public.is_app_admin()));

CREATE POLICY "Owners can read beta grants"
ON public.feature_control_grants FOR SELECT TO authenticated USING ((select public.is_app_admin()));
CREATE POLICY "Owners can insert beta grants"
ON public.feature_control_grants FOR INSERT TO authenticated
WITH CHECK ((select public.is_app_admin()) AND (created_by = (select auth.uid()) OR created_by IS NULL));
CREATE POLICY "Owners can update beta grants"
ON public.feature_control_grants FOR UPDATE TO authenticated
USING ((select public.is_app_admin())) WITH CHECK ((select public.is_app_admin()));
CREATE POLICY "Owners can delete beta grants"
ON public.feature_control_grants FOR DELETE TO authenticated USING ((select public.is_app_admin()));

CREATE POLICY "Owners can read feature audit"
ON public.feature_control_audit FOR SELECT TO authenticated USING ((select public.is_app_admin()));
CREATE POLICY "Owners can insert feature audit"
ON public.feature_control_audit FOR INSERT TO authenticated
WITH CHECK ((select public.is_app_admin()) AND actor_user_id = (select auth.uid()));

CREATE POLICY "Coaches can read their own experience preferences"
ON public.coach_experience_preferences FOR SELECT TO authenticated
USING ((select auth.uid()) = user_id);
CREATE POLICY "Coaches can create their own experience preferences"
ON public.coach_experience_preferences FOR INSERT TO authenticated
WITH CHECK ((select auth.uid()) = user_id);
CREATE POLICY "Coaches can update their own experience preferences"
ON public.coach_experience_preferences FOR UPDATE TO authenticated
USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.my_feature_controls(_team_id uuid DEFAULT NULL)
RETURNS TABLE(feature_key text, status text, rollout_enabled boolean, ai_master_enabled boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  WITH master AS (
    SELECT EXISTS (
      SELECT 1 FROM public.feature_controls
      WHERE key = 'ai_enhancements_master' AND status = 'on'
    ) AS enabled
  )
  SELECT c.key, c.status,
    CASE
      WHEN c.key = 'ai_enhancements_master' THEN c.status = 'on'
      WHEN c.status = 'off' THEN false
      WHEN c.key IN ('ai_play_search', 'ai_practice_generation') AND NOT master.enabled THEN false
      WHEN c.status = 'on' THEN true
      ELSE EXISTS (
        SELECT 1 FROM public.feature_control_grants g
        WHERE g.feature_key = c.key AND (
          g.user_id = (select auth.uid()) OR
          (_team_id IS NOT NULL AND g.team_id = _team_id)
        )
      )
    END AS rollout_enabled,
    master.enabled
  FROM public.feature_controls c CROSS JOIN master
  ORDER BY c.key;
$$;
REVOKE EXECUTE ON FUNCTION public.my_feature_controls(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.my_feature_controls(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.feature_control_enabled(_feature_key text, _team_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT COALESCE((
    SELECT rollout_enabled FROM public.my_feature_controls(_team_id)
    WHERE feature_key = _feature_key
  ), false);
$$;
REVOKE EXECUTE ON FUNCTION public.feature_control_enabled(text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.feature_control_enabled(text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.set_feature_control(_feature_key text, _status text)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Owner access required'; END IF;
  IF _feature_key = 'ai_enhancements_master' AND _status NOT IN ('off', 'on') THEN
    RAISE EXCEPTION 'AI master switch must be on or off';
  END IF;
  IF _feature_key <> 'ai_enhancements_master' AND _status NOT IN ('off', 'beta', 'on') THEN
    RAISE EXCEPTION 'Invalid feature status';
  END IF;
  UPDATE public.feature_controls
    SET status = _status, updated_by = (select auth.uid()), updated_at = now()
    WHERE key = _feature_key;
  IF NOT FOUND THEN RAISE EXCEPTION 'Unknown feature control'; END IF;
  INSERT INTO public.feature_control_audit(feature_key, action, status, actor_user_id)
    VALUES (_feature_key, 'status_changed', _status, (select auth.uid()));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.set_feature_control(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_feature_control(text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.add_feature_control_grant(_feature_key text, _team_id uuid DEFAULT NULL, _user_id uuid DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE new_id uuid;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Owner access required'; END IF;
  IF _feature_key = 'ai_enhancements_master' THEN RAISE EXCEPTION 'AI master does not accept beta grants'; END IF;
  IF (_team_id IS NULL) = (_user_id IS NULL) THEN RAISE EXCEPTION 'Choose exactly one team or account'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.feature_controls WHERE key = _feature_key) THEN
    RAISE EXCEPTION 'Unknown feature control';
  END IF;
  INSERT INTO public.feature_control_grants(feature_key, team_id, user_id, created_by)
    VALUES (_feature_key, _team_id, _user_id, (select auth.uid())) RETURNING id INTO new_id;
  INSERT INTO public.feature_control_audit(feature_key, action, target_team_id, target_user_id, actor_user_id)
    VALUES (_feature_key, 'beta_grant_added', _team_id, _user_id, (select auth.uid()));
  RETURN new_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.add_feature_control_grant(text, uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.add_feature_control_grant(text, uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.remove_feature_control_grant(_grant_id uuid)
RETURNS void
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = public
AS $$
DECLARE old_grant public.feature_control_grants%ROWTYPE;
BEGIN
  IF NOT public.is_app_admin() THEN RAISE EXCEPTION 'Owner access required'; END IF;
  DELETE FROM public.feature_control_grants WHERE id = _grant_id RETURNING * INTO old_grant;
  IF NOT FOUND THEN RAISE EXCEPTION 'Beta grant not found'; END IF;
  INSERT INTO public.feature_control_audit(feature_key, action, target_team_id, target_user_id, actor_user_id)
    VALUES (old_grant.feature_key, 'beta_grant_removed', old_grant.team_id, old_grant.user_id, (select auth.uid()));
END;
$$;
REVOKE EXECUTE ON FUNCTION public.remove_feature_control_grant(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.remove_feature_control_grant(uuid) TO authenticated, service_role;
