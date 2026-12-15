INSERT INTO public.feature_controls(key, status) VALUES ('ai_playmaker', 'off')
ON CONFLICT (key) DO NOTHING;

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
      WHEN c.key IN ('ai_play_search', 'ai_practice_generation', 'ai_playmaker') AND NOT master.enabled THEN false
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