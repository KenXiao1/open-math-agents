-- Same-db bridge into the one canonical fractional journal. No writes in native schemas.
BEGIN;
GRANT USAGE ON SCHEMA scoringrc TO scoringbridge_storage;
GRANT SELECT ON scoringrc.effects,scoringrc.linked_effects,scoringrc.atom_interlock TO scoringbridge_storage;
GRANT INSERT,UPDATE(group_id,allow_current) ON scoringrc.linked_effects TO scoringbridge_storage;
GRANT EXECUTE ON FUNCTION scoringrc.lock_effects(text[]),scoringrc.apply_many(jsonb,text) TO scoringbridge_storage;
SET LOCAL ROLE scoringbridge_storage;

-- A pinned scorer scope is distinct from the existing integer scope in scoring4.
CREATE TABLE scoringbridge.effect_domains (
  effect_id text PRIMARY KEY,
  domain text NOT NULL REFERENCES scoringbridge.domains(domain)
);

CREATE FUNCTION scoringbridge.enroll_effect_domain(effect_id text,domain_id text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,scoringbridge AS $$
 INSERT INTO effect_domains(effect_id,domain)
 SELECT e.id,d.domain FROM scoringrc.effects e JOIN scoringbridge.domains d ON d.domain=$2
 WHERE e.id=$1 AND e.scope ~ '^fictional:rc:[a-z0-9][a-z0-9:-]{0,80}$'
   AND scoringbridge.hex64(e.id) AND scoringbridge.hex64(e.frame_id) AND scoringbridge.hex64(e.policy_id)
 RETURNING true
$$;
GRANT EXECUTE ON FUNCTION scoringbridge.enroll_effect_domain(text,text) TO l3_setup;

CREATE FUNCTION scoringbridge.effect_set(ids text[]) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,scoringbridge AS $$
 SELECT coalesce(jsonb_object_agg(e.id,jsonb_build_object('scope',e.scope,'head',e.head,'frame_id',e.frame_id,
      'policy_id',e.policy_id,'atoms',array(
        SELECT v.atom FROM (
          SELECT unnest(e.enrolled_atoms) AS atom
          UNION
          SELECT a.atom::text FROM scoringrc.atom_interlock a
          WHERE a.lane='exact-rc' AND a.canonical_owner=e.id
        ) v ORDER BY v.atom COLLATE "C"
      ),'semantic_head',e.semantic_head,'visibility_revision',e.visibility_revision)),'{}')
 FROM scoringrc.effects e WHERE e.id=ANY(ids)
$$;
CREATE FUNCTION scoringbridge.fractional_current(expected jsonb) RETURNS boolean
LANGUAGE sql STABLE SET search_path=pg_catalog,scoringbridge AS $$
 SELECT scoringbridge.effect_set(array(SELECT jsonb_object_keys(expected)))=expected
$$;

CREATE FUNCTION scoringbridge.commit_fractional(p jsonb)
RETURNS TABLE(domains text[],command_count integer,effects_after jsonb)
LANGUAGE plpgsql SET search_path=pg_catalog,scoringbridge AS $$
DECLARE ids text[]; actual jsonb; tid text:=p->>'id'; outp jsonb;
BEGIN
 ids:=array(SELECT k FROM jsonb_object_keys(p->'effects') k ORDER BY k COLLATE "C");
 PERFORM scoringrc.lock_effects(ids);
 actual:=scoringbridge.effect_set(ids);
 IF actual IS DISTINCT FROM p->'effects' THEN RAISE EXCEPTION 'exact fractional effect or visibility predecessor mismatch'; END IF;
 IF EXISTS(SELECT FROM scoringrc.effects e LEFT JOIN scoring4.scopes s ON s.id=e.scope
     LEFT JOIN scoringbridge.effect_domains b ON b.effect_id=e.id
     WHERE e.id=ANY(ids) AND NOT coalesce((p->'domain_heads') ? coalesce(s.domain,b.domain),false)) THEN
    RAISE EXCEPTION 'fractional effect lacks exact enrolled source scope';
 END IF;
 IF EXISTS(SELECT FROM scoringrc.linked_effects e LEFT JOIN scoringbridge.current_member m ON m.member='effect:'||e.effect_id
     WHERE e.effect_id=ANY(ids) AND (e.group_id IS DISTINCT FROM m.tip OR NOT (p->'previous' ? e.group_id))) THEN
    RAISE EXCEPTION 'incompatible fractional and linked predecessors';
 END IF;
 IF EXISTS(SELECT FROM scoringbridge.current_member m LEFT JOIN scoringrc.linked_effects e ON e.effect_id=substr(m.member,8)
    WHERE m.member IN (SELECT 'effect:'||id FROM unnest(ids) id) AND e.effect_id IS NULL) THEN
    RAISE EXCEPTION 'missing canonical fractional coordination fence';
 END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(p->'commands') c WHERE NOT coalesce((c->>'effect_id')=ANY(ids),false)
       OR c->>'domain_transition_id' IS DISTINCT FROM tid) THEN RAISE EXCEPTION 'command not bound to exact linked effect population'; END IF;
 -- The ordinary ledger read continues fail-closed. A linked economic commit is not joint publication authority.
 INSERT INTO scoringrc.linked_effects(effect_id,group_id,allow_current) SELECT id,tid,false FROM unnest(ids) id
 ON CONFLICT(effect_id) DO UPDATE SET group_id=excluded.group_id,allow_current=false;
 outp:=CASE WHEN p->'commands'='[]' THEN '[]' ELSE scoringrc.apply_many(p->'commands',tid) END;
 IF EXISTS(SELECT FROM jsonb_array_elements(outp) r WHERE r->'posted' IS DISTINCT FROM 'false'::jsonb OR
      r->'official_points' IS DISTINCT FROM 'null'::jsonb) THEN RAISE EXCEPTION 'incompatible economic effect authority'; END IF;
 domains:=array(SELECT DISTINCT coalesce(s.domain,b.domain) COLLATE "C"
 FROM scoringrc.effects e LEFT JOIN scoring4.scopes s ON s.id=e.scope
 LEFT JOIN scoringbridge.effect_domains b ON b.effect_id=e.id WHERE e.id=ANY(ids) ORDER BY 1);
 command_count:=jsonb_array_length(outp);
 effects_after:=scoringbridge.effect_set(ids);
 RETURN NEXT;
END $$;
COMMIT;
