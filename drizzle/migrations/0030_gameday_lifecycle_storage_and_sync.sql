ALTER TABLE public.games
  ADD COLUMN game_type text NOT NULL DEFAULT 'official',
  ADD COLUMN trashed_at timestamptz,
  ADD COLUMN trashed_by uuid,
  ADD COLUMN lifecycle_revision integer NOT NULL DEFAULT 0;
ALTER TABLE public.games
  ADD CONSTRAINT games_game_type_check CHECK (game_type IN ('official','scrimmage','test')),
  ADD CONSTRAINT games_lifecycle_revision_check CHECK (lifecycle_revision >= 0);
COMMENT ON COLUMN public.games.game_type IS 'Orthogonal classification: official, scrimmage or test. Legacy rows safely default to official.';
COMMENT ON COLUMN public.games.trashed_at IS 'Soft-delete timestamp; status and all child events remain unchanged for exact restoration.';
COMMENT ON COLUMN public.games.lifecycle_revision IS 'Server-owned revision incremented by lifecycle changes to reject stale offline operations.';
CREATE INDEX games_analytics_eligibility_idx ON public.games (team_id, game_date, id) WHERE status='final' AND trashed_at IS NULL;
CREATE INDEX games_trashed_history_idx ON public.games (team_id, trashed_at) WHERE trashed_at IS NOT NULL;
ALTER TABLE public.game_share_links ADD COLUMN include_scrimmages boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.game_share_links.include_scrimmages IS 'Separate explicit coach consent to include finalized scrimmages in public season aggregates. Test games are never included.';
REVOKE DELETE ON public.games FROM authenticated;

CREATE FUNCTION public.revoke_ineligible_game_shares()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NEW.trashed_at IS NOT NULL OR NEW.game_type='test' OR NEW.status<>'final' THEN DELETE FROM public.game_share_links WHERE game_id=NEW.id; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER games_revoke_ineligible_shares AFTER UPDATE OF status,game_type,trashed_at ON public.games FOR EACH ROW EXECUTE FUNCTION public.revoke_ineligible_game_shares();

CREATE FUNCTION public.guard_trashed_game_children()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _game uuid;
BEGIN
 _game:=CASE WHEN TG_OP='DELETE' THEN OLD.game_id ELSE NEW.game_id END;
 IF EXISTS(SELECT 1 FROM public.games WHERE id=_game AND trashed_at IS NOT NULL) THEN RAISE EXCEPTION 'Restore the game before changing its events or substitutions'; END IF;
 RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER game_events_guard_trashed BEFORE INSERT OR UPDATE OR DELETE ON public.game_events FOR EACH ROW EXECUTE FUNCTION public.guard_trashed_game_children();
CREATE TRIGGER substitutions_guard_trashed BEFORE INSERT OR UPDATE OR DELETE ON public.substitutions FOR EACH ROW EXECUTE FUNCTION public.guard_trashed_game_children();

CREATE FUNCTION public.set_game_lifecycle(_game uuid,_action text,_game_type text DEFAULT NULL)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _current public.games%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT public.is_game_coach(_game) THEN RAISE EXCEPTION 'Only team coaches can change this game'; END IF;
 SELECT * INTO _current FROM public.games WHERE id=_game FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Game not found'; END IF;
 IF _action='trash' THEN
  UPDATE public.games SET trashed_at=now(),trashed_by=auth.uid(),lifecycle_revision=lifecycle_revision+1 WHERE id=_game;
  DELETE FROM public.game_share_links WHERE game_id=_game;
 ELSIF _action='restore' THEN
  IF _current.trashed_at IS NULL THEN RAISE EXCEPTION 'Game is not in Trash'; END IF;
  UPDATE public.games SET trashed_at=NULL,trashed_by=NULL,lifecycle_revision=lifecycle_revision+1 WHERE id=_game;
 ELSIF _action='reclassify' THEN
  IF _game_type NOT IN ('official','scrimmage','test') THEN RAISE EXCEPTION 'Choose Official, Scrimmage or Test'; END IF;
  IF _current.game_type=_game_type THEN RETURN true; END IF;
  UPDATE public.games SET game_type=_game_type,lifecycle_revision=lifecycle_revision+1 WHERE id=_game;
 ELSIF _action='finalize' THEN
  IF _current.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'Restore the game before finalizing it'; END IF;
  UPDATE public.games SET status='final',ended_at=COALESCE(ended_at,now()),lifecycle_revision=lifecycle_revision+1 WHERE id=_game;
 ELSIF _action='reopen' THEN
  IF _current.trashed_at IS NOT NULL THEN RAISE EXCEPTION 'Restore the game before reopening it'; END IF;
  UPDATE public.games SET status='live',ended_at=NULL,lifecycle_revision=lifecycle_revision+1 WHERE id=_game;
 ELSE RAISE EXCEPTION 'Unknown game lifecycle action'; END IF;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.set_game_lifecycle(uuid,text,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.set_game_lifecycle(uuid,text,text) TO authenticated;

CREATE FUNCTION public.apply_game_queue_op(_kind text,_payload jsonb,_expected_revision integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _game_id uuid; _game public.games%ROWTYPE; _patch jsonb; _allowed text[]; _applied boolean:=false;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required'; END IF;
 _game_id:=CASE WHEN _kind='update_game' THEN (_payload->>'id')::uuid ELSE (_payload->>'game_id')::uuid END;
 IF _game_id IS NULL THEN RETURN jsonb_build_object('status','rejected','reason','missing_game'); END IF;
 SELECT * INTO _game FROM public.games WHERE id=_game_id FOR UPDATE;
 IF NOT FOUND OR NOT public.is_game_coach(_game_id) THEN RAISE EXCEPTION 'Only team coaches can sync this game'; END IF;
 IF _game.trashed_at IS NOT NULL OR _game.lifecycle_revision<>COALESCE(_expected_revision,0) THEN RETURN jsonb_build_object('status','conflict','revision',_game.lifecycle_revision); END IF;
 IF _kind='insert_event' THEN
  INSERT INTO public.game_events SELECT v.* FROM (SELECT (jsonb_populate_record(NULL::public.game_events,_payload)).*) v ON CONFLICT(id) DO NOTHING;
  _applied:=true;
 ELSIF _kind='update_event' THEN
  UPDATE public.game_events e SET game_id=v.game_id,quarter=v.quarter,clock_seconds=v.clock_seconds,player_id=v.player_id,x=v.x,y=v.y,event_type=v.event_type,result=v.result,points=v.points,zone=v.zone,current_lineup=v.current_lineup,related_event_id=v.related_event_id,context=v.context,created_at=v.created_at
   FROM (SELECT (jsonb_populate_record(NULL::public.game_events,to_jsonb(e)||_payload)).*) v WHERE e.id=(_payload->>'id')::uuid AND e.game_id=_game_id;
  _applied:=FOUND;
 ELSIF _kind='delete_event' THEN
  DELETE FROM public.game_events WHERE id=(_payload->>'id')::uuid AND game_id=_game_id;
  _applied:=true;
 ELSIF _kind='insert_sub' THEN
  INSERT INTO public.substitutions SELECT v.* FROM (SELECT (jsonb_populate_record(NULL::public.substitutions,_payload)).*) v ON CONFLICT(id) DO NOTHING;
  _applied:=true;
 ELSIF _kind='update_game' THEN
  _allowed:=ARRAY['quarter','clock_seconds','team_score','opp_score','status','ended_at','stat_tracking_config','rules_config','tracking_history','tracking_coverage_override','period_minutes','overtime_minutes'];
  IF (_payload->>'status') IS NOT NULL AND (_payload->>'status') NOT IN ('live','final') THEN RETURN jsonb_build_object('status','rejected','reason','invalid_status'); END IF;
  SELECT COALESCE(jsonb_object_agg(key,value),'{}'::jsonb) INTO _patch FROM jsonb_each(_payload-'id') WHERE key=ANY(_allowed);
  UPDATE public.games g SET quarter=v.quarter,clock_seconds=v.clock_seconds,team_score=v.team_score,opp_score=v.opp_score,status=v.status,ended_at=v.ended_at,stat_tracking_config=v.stat_tracking_config,rules_config=v.rules_config,tracking_history=v.tracking_history,tracking_coverage_override=v.tracking_coverage_override,period_minutes=v.period_minutes,overtime_minutes=v.overtime_minutes,lifecycle_revision=g.lifecycle_revision+CASE WHEN g.status<>'final' AND v.status='final' THEN 1 ELSE 0 END
   FROM (SELECT (jsonb_populate_record(NULL::public.games,to_jsonb(g)||_patch)).*) v WHERE g.id=_game_id;
  _applied:=FOUND;
 ELSE RETURN jsonb_build_object('status','rejected','reason','unknown_kind'); END IF;
 RETURN jsonb_build_object('status',CASE WHEN _applied THEN 'applied' ELSE 'conflict' END,'revision',_game.lifecycle_revision);
END $$;
REVOKE ALL ON FUNCTION public.apply_game_queue_op(text,jsonb,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.apply_game_queue_op(text,jsonb,integer) TO authenticated;
