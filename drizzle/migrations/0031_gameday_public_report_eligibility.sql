CREATE OR REPLACE FUNCTION public.set_game_share(_game uuid,_action text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _tok text;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_game_coach(_game) THEN RAISE EXCEPTION 'Only team coaches can share this game'; END IF;
 IF _action='revoke' THEN DELETE FROM public.game_share_links WHERE game_id=_game; RETURN NULL; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.games WHERE id=_game AND status='final' AND trashed_at IS NULL AND game_type<>'test') THEN RAISE EXCEPTION 'Only completed, non-trashed Official or Scrimmage games can be shared'; END IF;
 IF _action='ensure' THEN SELECT token INTO _tok FROM public.game_share_links WHERE game_id=_game; IF _tok IS NOT NULL THEN RETURN _tok; END IF; END IF;
 IF _action NOT IN ('ensure','rotate') THEN RAISE EXCEPTION 'Unknown share action'; END IF;
 _tok:=replace(replace(rtrim(encode(extensions.gen_random_bytes(24),'base64'),'='),'+','-'),'/','_');
 INSERT INTO public.game_share_links(game_id,token,created_by) VALUES(_game,_tok,auth.uid())
 ON CONFLICT(game_id) DO UPDATE SET token=EXCLUDED.token,created_by=EXCLUDED.created_by,created_at=now(),include_season_stats=false,include_scrimmages=false;
 RETURN _tok;
END $$;

CREATE OR REPLACE FUNCTION public.set_game_share_season(_game uuid,_include boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_game_coach(_game) OR _include IS NULL THEN RAISE EXCEPTION 'Only game coaches can change season sharing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.games WHERE id=_game AND status='final' AND trashed_at IS NULL AND game_type<>'test') THEN RAISE EXCEPTION 'This game cannot be shared'; END IF;
 UPDATE public.game_share_links SET include_season_stats=_include WHERE game_id=_game;
 IF NOT FOUND THEN RAISE EXCEPTION 'Create the game link first'; END IF;
 RETURN _include;
END $$;

CREATE FUNCTION public.set_game_share_scrimmages(_game uuid,_include boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_game_coach(_game) OR _include IS NULL THEN RAISE EXCEPTION 'Only game coaches can change scrimmage sharing'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.games WHERE id=_game AND status='final' AND trashed_at IS NULL AND game_type<>'test') THEN RAISE EXCEPTION 'This game cannot be shared'; END IF;
 UPDATE public.game_share_links SET include_scrimmages=_include WHERE game_id=_game;
 IF NOT FOUND THEN RAISE EXCEPTION 'Create the game link first'; END IF;
 RETURN _include;
END $$;
REVOKE ALL ON FUNCTION public.set_game_share_scrimmages(uuid,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_game_share_scrimmages(uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.public_game_report(_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE _g public.games%ROWTYPE;
BEGIN
 IF _token IS NULL OR length(_token) NOT BETWEEN 16 AND 80 THEN RETURN NULL; END IF;
 SELECT g.* INTO _g FROM public.game_share_links l JOIN public.games g ON g.id=l.game_id WHERE l.token=_token AND g.status='final' AND g.trashed_at IS NULL AND g.game_type<>'test';
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object(
 'game',jsonb_build_object('id',_g.id,'team_id',_g.team_id,'opponent',_g.opponent,'game_date',_g.game_date,'periods',_g.periods,'period_minutes',_g.period_minutes,'status',_g.status,'team_score',_g.team_score,'opp_score',_g.opp_score,'quarter',_g.quarter,'clock_seconds',0,'starting_five','[]'::jsonb,'home_away',_g.home_away,'game_type',_g.game_type,'trashed_at',NULL,'stat_tracking_config',_g.stat_tracking_config,'tracking_history',(SELECT COALESCE(jsonb_agg(h-'changed_by'),'[]'::jsonb) FROM jsonb_array_elements(COALESCE(_g.tracking_history,'[]'::jsonb)) h),'tracking_coverage_override',_g.tracking_coverage_override),
 'team',(SELECT jsonb_build_object('name',t.name,'season',t.season) FROM public.teams t WHERE t.id=_g.team_id),
 'players',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',p.id,'team_id',p.team_id,'jersey',p.jersey,'name',p.name) ORDER BY p.jersey) FROM public.players p WHERE p.team_id=_g.team_id),'[]'::jsonb),
 'events',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'game_id',e.game_id,'quarter',e.quarter,'clock_seconds',e.clock_seconds,'player_id',e.player_id,'x',e.x,'y',e.y,'event_type',e.event_type,'result',e.result,'points',e.points,'zone',e.zone,'current_lineup','[]'::jsonb,'related_event_id',e.related_event_id,'context',COALESCE(e.context,'{}'::jsonb),'created_at',e.created_at) ORDER BY e.created_at) FROM public.game_events e WHERE e.game_id=_g.id),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.public_game_report_access(_token text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT CASE WHEN r IS NULL THEN NULL ELSE r||jsonb_build_object('includeSeasonStats',l.include_season_stats,'includeScrimmages',l.include_scrimmages) END
 FROM public.game_share_links l JOIN public.games g ON g.id=l.game_id CROSS JOIN LATERAL(SELECT public.public_game_report(_token) r) s
 WHERE l.token=_token AND g.status='final' AND g.trashed_at IS NULL AND g.game_type<>'test' AND length(_token) BETWEEN 16 AND 80;
$$;

CREATE OR REPLACE FUNCTION public.game_report_season_source(_token text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE selected public.games%ROWTYPE; selected_season text; _include_scrimmages boolean;
BEGIN
 SELECT g.* INTO selected FROM public.game_share_links l JOIN public.games g ON g.id=l.game_id WHERE l.token=_token AND l.include_season_stats AND g.status='final' AND g.trashed_at IS NULL AND g.game_type<>'test' AND length(_token) BETWEEN 16 AND 80;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT l.include_scrimmages INTO _include_scrimmages FROM public.game_share_links l WHERE l.token=_token;
 SELECT season INTO selected_season FROM public.teams WHERE id=selected.team_id;
 IF selected_season IS NULL THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('selected',selected.id,'team',selected.team_id,
 'games',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',g.id,'team_id',g.team_id,'opponent',g.opponent,'game_date',g.game_date,'status',g.status,'periods',g.periods,'quarter',g.quarter,'period_minutes',g.period_minutes,'team_score',g.team_score,'opp_score',g.opp_score,'clock_seconds',0,'starting_five','[]'::jsonb,'game_type',g.game_type,'trashed_at',NULL,'stat_tracking_config',g.stat_tracking_config,'tracking_history',g.tracking_history,'tracking_coverage_override',g.tracking_coverage_override) ORDER BY g.game_date,g.id) FROM public.games g JOIN public.teams t ON t.id=g.team_id WHERE g.team_id=selected.team_id AND g.status='final' AND g.trashed_at IS NULL AND t.season=selected_season AND (g.game_type='official' OR (_include_scrimmages AND g.game_type='scrimmage'))),'[]'::jsonb),
 'events',COALESCE((SELECT jsonb_agg(jsonb_build_object('id',e.id,'game_id',e.game_id,'quarter',e.quarter,'event_type',e.event_type,'x',e.x,'y',e.y,'zone',e.zone,'result',e.result,'points',e.points,'player_id',NULL,'context',jsonb_build_object('shot_value',e.context->'shot_value'),'created_at',e.created_at)) FROM public.game_events e JOIN public.games g ON g.id=e.game_id JOIN public.teams t ON t.id=g.team_id WHERE g.team_id=selected.team_id AND g.status='final' AND g.trashed_at IS NULL AND t.season=selected_season AND (g.game_type='official' OR (_include_scrimmages AND g.game_type='scrimmage'))),'[]'::jsonb));
END $$;
