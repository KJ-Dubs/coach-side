ALTER TABLE public.game_share_links ADD COLUMN include_season_stats boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.game_share_links.include_season_stats IS 'Explicit coach consent for public team aggregate season history; individual historical data is never included.';
CREATE FUNCTION public.set_game_share_season(_game uuid, _include boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_game_coach(_game) OR _include IS NULL THEN RAISE EXCEPTION 'Only game coaches can change season sharing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM games WHERE id=_game AND status='final') THEN RAISE EXCEPTION 'Only completed games can be shared'; END IF;
 UPDATE game_share_links SET include_season_stats=_include WHERE game_id=_game;
 IF NOT FOUND THEN RAISE EXCEPTION 'Create the game link first'; END IF;
 RETURN _include;
END $$;
REVOKE ALL ON FUNCTION public.set_game_share_season(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_game_share_season(uuid,boolean) TO authenticated;
CREATE FUNCTION public.public_game_report_access(_token text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE WHEN r IS NULL THEN NULL ELSE r || jsonb_build_object('includeSeasonStats', l.include_season_stats) END
 FROM game_share_links l JOIN games g ON g.id=l.game_id CROSS JOIN LATERAL (SELECT public.public_game_report(_token) r) s
 WHERE l.token=_token AND g.status='final' AND length(_token) BETWEEN 16 AND 80;
$$;
REVOKE ALL ON FUNCTION public.public_game_report_access(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_game_report_access(text) TO anon,authenticated;
CREATE FUNCTION public.game_report_season_source(_token text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE selected games%ROWTYPE; selected_season text;
BEGIN
 SELECT g.* INTO selected FROM game_share_links l JOIN games g ON g.id=l.game_id WHERE l.token=_token AND l.include_season_stats AND g.status='final' AND length(_token) BETWEEN 16 AND 80;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT season INTO selected_season FROM teams WHERE id=selected.team_id;
 IF selected_season IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('selected',selected.id,'team',selected.team_id,
 'games',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',g.id,'team_id',g.team_id,'opponent',g.opponent,'game_date',g.game_date,'status',g.status,'periods',g.periods,'quarter',g.quarter,'period_minutes',g.period_minutes,'team_score',g.team_score,'opp_score',g.opp_score,'clock_seconds',0,'starting_five','[]'::jsonb,'stat_tracking_config',g.stat_tracking_config,'tracking_history',g.tracking_history,'tracking_coverage_override',g.tracking_coverage_override) ORDER BY g.game_date,g.id) FROM games g JOIN teams t ON t.id=g.team_id WHERE g.team_id=selected.team_id AND g.status='final' AND t.season=selected_season),'[]'::jsonb),
 'events',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'game_id',e.game_id,'quarter',e.quarter,'event_type',e.event_type,'x',e.x,'y',e.y,'zone',e.zone,'result',e.result,'points',e.points,'player_id',NULL,'context',jsonb_build_object('shot_value',e.context->'shot_value'),'created_at',e.created_at)) FROM game_events e JOIN games g ON g.id=e.game_id JOIN teams t ON t.id=g.team_id WHERE g.team_id=selected.team_id AND g.status='final' AND t.season=selected_season),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.game_report_season_source(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.game_report_season_source(text) TO service_role;