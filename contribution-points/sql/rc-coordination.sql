-- Separately versioned fictional link authority. No accounting or native writes.
BEGIN;
CREATE ROLE scoringbridge_storage NOLOGIN NOINHERIT;
CREATE ROLE scoringbridge_domain_owner NOLOGIN NOINHERIT;
CREATE SCHEMA scoringbridge AUTHORIZATION scoringbridge_storage;
REVOKE ALL ON SCHEMA scoringbridge FROM PUBLIC;
GRANT USAGE ON SCHEMA scoringbridge TO l3_setup,l3_qualification,l3_authority,l3_writer,l3_reader,scoringbridge_domain_owner;
GRANT USAGE ON SCHEMA scoring4 TO scoringbridge_storage;
GRANT SELECT ON scoring4.domains,scoring4.scopes,scoring4.works,scoring4.v5_links TO scoringbridge_storage;
-- PostgreSQL requires UPDATE on a column for SELECT FOR UPDATE; no runtime login inherits this.
GRANT UPDATE (id) ON scoring4.domains TO scoringbridge_storage;
GRANT EXECUTE ON FUNCTION scoring4.scope_heads(text) TO scoringbridge_storage;
SET LOCAL ROLE scoringbridge_storage;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE TABLE scoringbridge.domains (
  domain text PRIMARY KEY, owner_role name NOT NULL UNIQUE
);
CREATE TABLE scoringbridge.qualifications (
  id text PRIMARY KEY, body jsonb NOT NULL
);
CREATE TABLE scoringbridge.consents (
  id text NOT NULL REFERENCES scoringbridge.qualifications, domain text NOT NULL REFERENCES scoringbridge.domains,
  authority name NOT NULL, PRIMARY KEY(id,domain)
);
CREATE TABLE scoringbridge.authorizations (
  id text PRIMARY KEY REFERENCES scoringbridge.qualifications
);
CREATE TABLE scoringbridge.revocations (
  id text NOT NULL REFERENCES scoringbridge.qualifications, authority name NOT NULL, domain text,
  UNIQUE NULLS NOT DISTINCT (id,domain)
);
CREATE TABLE scoringbridge.events (
  id text PRIMARY KEY REFERENCES scoringbridge.qualifications,
  -- No numeric aggregation or substitution of V5 monetary state in the link journal.
  facts jsonb NOT NULL, outcome jsonb NOT NULL
);
CREATE TABLE scoringbridge.current_member (
  member text PRIMARY KEY, tip text NOT NULL REFERENCES scoringbridge.events
);
CREATE INDEX current_link_member_tip_idx ON scoringbridge.current_member(tip,member);

CREATE FUNCTION scoringbridge.ident(x text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$ SELECT coalesce(x ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$',false) $$;
CREATE FUNCTION scoringbridge.hex64(x text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$ SELECT coalesce(x ~ '^[0-9a-f]{64}$',false) $$;
CREATE FUNCTION scoringbridge.keys(j jsonb,k text[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT CASE WHEN jsonb_typeof(j)='object' THEN j ?& k AND (SELECT count(*) FROM jsonb_object_keys(j))=cardinality(k) ELSE false END
$$;
CREATE FUNCTION scoringbridge.ids(j jsonb,b int) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,scoringbridge AS $$
BEGIN
 IF jsonb_typeof(j) IS DISTINCT FROM 'array' OR jsonb_array_length(j)>b THEN RETURN false; END IF;
 RETURN j=(SELECT coalesce(jsonb_agg(k ORDER BY k COLLATE "C"),'[]') FROM (SELECT DISTINCT value#>>'{}' k FROM jsonb_array_elements(j)) a)
   AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(j) WHERE jsonb_typeof(value)<>'string' OR NOT scoringbridge.ident(value#>>'{}'));
END $$;
CREATE FUNCTION scoringbridge.members(p jsonb) RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT array(SELECT k FROM (SELECT 'work:'||jsonb_object_keys(p->'works') k UNION ALL SELECT 'effect:'||jsonb_object_keys(p->'effects')) v ORDER BY k COLLATE "C")
$$;
CREATE FUNCTION scoringbridge.shape(p jsonb) RETURNS void
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,scoringbridge AS $$
DECLARE x record; a text[]; connected int; edge jsonb; resolution jsonb; ekey text; seen text[]:='{}'; previous text COLLATE "C" := '';
BEGIN
 IF NOT scoringbridge.keys(p,ARRAY['version','id','domain_heads','works','effects','edges','resolutions','previous','evidence','completeness','disposition','commands'])
    OR octet_length(p::text)>393216 OR p->>'version' IS DISTINCT FROM 'lts-fictional-connected-closure-v1'
    OR NOT scoringbridge.ident(p->>'id') OR NOT scoringbridge.hex64(p->>'evidence')
    OR p->>'completeness' IS DISTINCT FROM 'complete-finite'
    OR NOT coalesce((p->>'disposition')=ANY(ARRAY['observed-unpriced','held-overlap','held-priority','held-comparison','separate-effects']),false)
    OR NOT scoringbridge.ids(p->'previous',32) OR jsonb_typeof(p->'domain_heads') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p->'works') IS DISTINCT FROM 'object' OR jsonb_typeof(p->'effects') IS DISTINCT FROM 'object'
    OR jsonb_typeof(p->'edges') IS DISTINCT FROM 'array' OR jsonb_typeof(p->'resolutions') IS DISTINCT FROM 'array'
    OR jsonb_typeof(p->'commands') IS DISTINCT FROM 'array' THEN
   RAISE EXCEPTION 'invalid or incomplete finite link contract';
 END IF;
 a:=scoringbridge.members(p);
 IF cardinality(a) NOT BETWEEN 2 AND 64 OR (SELECT count(*) FROM jsonb_object_keys(p->'domain_heads')) NOT BETWEEN 2 AND 16
    OR jsonb_array_length(p->'edges') NOT BETWEEN 1 AND 256 OR jsonb_array_length(p->'resolutions')>128
    OR (SELECT count(*) FROM jsonb_object_keys(p->'effects'))>16 OR jsonb_array_length(p->'commands')>16 THEN
   RAISE EXCEPTION 'linked scope outside finite bounds';
 END IF;
 FOR x IN SELECT * FROM jsonb_each(p->'domain_heads') LOOP
   IF NOT scoringbridge.ident(x.key) OR NOT scoringbridge.keys(x.value,ARRAY['head','support','scopes'])
     OR (x.value->'head'<>'null' AND NOT scoringbridge.ident(x.value->>'head'))
     OR (x.value->'support'<>'null' AND NOT scoringbridge.hex64(x.value->>'support'))
     OR jsonb_typeof(x.value->'scopes') IS DISTINCT FROM 'object'
     OR (SELECT count(*) FROM jsonb_object_keys(x.value->'scopes'))>128 THEN
      RAISE EXCEPTION 'invalid domain predecessor';
   END IF;
 END LOOP;
 FOR x IN SELECT * FROM jsonb_each_text(p->'works') LOOP
   IF NOT scoringbridge.ident(x.key) OR NOT scoringbridge.ident(x.value) THEN RAISE EXCEPTION 'invalid work predecessor'; END IF;
 END LOOP;
 FOR x IN SELECT * FROM jsonb_each(p->'effects') LOOP
   IF NOT scoringbridge.keys(x.value,ARRAY['scope','head','frame_id','policy_id','atoms','semantic_head','visibility_revision'])
     OR NOT (
       (scoringbridge.ident(x.key) AND scoringbridge.ident(x.value->>'scope')
        AND scoringbridge.ident(x.value->>'frame_id') AND scoringbridge.ident(x.value->>'policy_id'))
       OR (scoringbridge.hex64(x.key) AND coalesce((x.value->>'scope') ~ '^fictional:rc:[a-z0-9][a-z0-9:-]{0,80}$',false)
        AND scoringbridge.hex64(x.value->>'frame_id') AND scoringbridge.hex64(x.value->>'policy_id'))
     )
     OR (x.value->'head'<>'null' AND NOT scoringbridge.ident(x.value->>'head'))
     OR jsonb_typeof(x.value->'atoms') IS DISTINCT FROM 'array'
     OR jsonb_array_length(x.value->'atoms') NOT BETWEEN 1 AND 64
     OR (x.value->'semantic_head'<>'null' AND NOT scoringbridge.hex64(x.value->>'semantic_head'))
     OR jsonb_typeof(x.value->'visibility_revision') IS DISTINCT FROM 'number'
     OR NOT coalesce((x.value->>'visibility_revision') ~ '^(0|[1-9][0-9]{0,8})$',false) THEN
      RAISE EXCEPTION 'invalid fractional effect predecessor';
   END IF;
 END LOOP;
 FOR edge IN SELECT value FROM jsonb_array_elements(p->'edges') LOOP
   IF NOT scoringbridge.keys(edge,ARRAY['left','right','kind','evidence'])
      OR NOT coalesce((edge->>'left')=ANY(a) AND (edge->>'right')=ANY(a) AND (edge->>'left') COLLATE "C" < (edge->>'right') COLLATE "C",false)
      OR NOT coalesce((edge->>'kind')=ANY(ARRAY['checked-prerequisite','separate-effect','late-evidence','unresolved-overlap','unresolved-priority','incomparable']),false)
      OR NOT scoringbridge.hex64(edge->>'evidence') THEN RAISE EXCEPTION 'invalid linked evidence edge'; END IF;
   -- Stable by tuple rather than concatenation (fixture IDs themselves may contain : _ -).
   ekey:=jsonb_build_array(edge->>'left',edge->>'right',edge->>'kind',edge->>'evidence')::text;
   IF ekey=ANY(seen) THEN RAISE EXCEPTION 'duplicate linked evidence edge'; END IF;
   seen:=array_append(seen,ekey);
   IF ekey<previous THEN RAISE EXCEPTION 'noncanonical ordered link incidence'; END IF;
   previous:=ekey;
 END LOOP;
 seen:='{}'; previous:='';
 FOR resolution IN SELECT value FROM jsonb_array_elements(p->'resolutions') LOOP
   IF NOT scoringbridge.keys(resolution,ARRAY['left','right','kind','prior_evidence','decision','evidence'])
      OR resolution->>'kind' IS DISTINCT FROM 'unresolved-overlap' OR resolution->>'decision' IS DISTINCT FROM 'distinct-effects'
      OR NOT scoringbridge.hex64(resolution->>'prior_evidence') OR NOT scoringbridge.hex64(resolution->>'evidence')
      OR resolution->>'evidence'=resolution->>'prior_evidence'
      OR NOT EXISTS(SELECT FROM jsonb_array_elements(p->'edges') z WHERE
            (z->>'left',z->>'right',z->>'kind',z->>'evidence') IS NOT DISTINCT FROM
            (resolution->>'left',resolution->>'right',resolution->>'kind',resolution->>'prior_evidence')) THEN
      RAISE EXCEPTION 'no exact resolved overlap evidence';
   END IF;
   ekey:=jsonb_build_array(resolution->>'left',resolution->>'right',resolution->>'kind',resolution->>'prior_evidence')::text;
   IF ekey=ANY(seen) OR ekey<previous THEN RAISE EXCEPTION 'noncanonical or conflicting overlap resolution'; END IF;
   seen:=array_append(seen,ekey); previous:=ekey;
 END LOOP;
 IF p->>'disposition' NOT IN ('held-overlap','held-priority','held-comparison') AND EXISTS(
    SELECT FROM jsonb_array_elements(p->'edges') z WHERE z->>'kind' IN ('unresolved-overlap','unresolved-priority','incomparable')
    AND NOT EXISTS(SELECT FROM jsonb_array_elements(p->'resolutions') q WHERE
     (q->>'left',q->>'right',q->>'kind',q->>'prior_evidence') IS NOT DISTINCT FROM
     (z->>'left',z->>'right',z->>'kind',z->>'evidence'))
 ) THEN RAISE EXCEPTION 'unresolved equivalence, priority, or comparison must stay held'; END IF;
 SELECT count(*) INTO connected FROM (
  WITH RECURSIVE arc(lo,hi) AS (
    SELECT e->>'left',e->>'right' FROM jsonb_array_elements(p->'edges') e
    UNION ALL SELECT e->>'right',e->>'left' FROM jsonb_array_elements(p->'edges') e
  ), reached(key) AS (
    SELECT a[1] UNION SELECT arc.hi FROM reached JOIN arc ON arc.lo=reached.key
  ) SELECT key FROM reached
 ) q;
 IF connected<>cardinality(a) THEN RAISE EXCEPTION 'disconnected bounded population'; END IF;
 IF p->'commands'<>'[]' AND p->>'disposition'<>'separate-effects' THEN
   RAISE EXCEPTION 'held or unpriced links cannot authorize economic commands';
 END IF;
END $$;

CREATE FUNCTION scoringbridge.roots(p jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,scoringbridge AS $$
 SELECT coalesce(jsonb_object_agg(d.id,jsonb_build_object('head',d.head,'support',d.support_head,'scopes',scoring4.scope_heads(d.id))),'{}')
 FROM scoring4.domains d WHERE (p->'domain_heads') ? d.id
$$;
CREATE FUNCTION scoringbridge.enroll(id text,owner_role text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,scoringbridge AS $$
BEGIN
 IF NOT scoringbridge.ident(id) OR NOT EXISTS(SELECT FROM scoring4.domains d WHERE d.id=enroll.id)
    OR NOT coalesce(enroll.owner_role ~ '^rclink_owner_[a-z]{1,20}$',false) OR NOT EXISTS(
    SELECT FROM pg_catalog.pg_roles r WHERE rolname=enroll.owner_role AND r.rolcanlogin AND NOT r.rolsuper
     AND pg_has_role(r.oid,'scoringbridge_domain_owner','MEMBER')) THEN
   RAISE EXCEPTION 'independent registered fictional authority required';
 END IF;
 INSERT INTO scoringbridge.domains VALUES (id,owner_role); RETURN true;
END $$;
CREATE FUNCTION scoringbridge.qualify(p jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,scoringbridge AS $$
BEGIN
 PERFORM scoringbridge.shape(p);
 IF EXISTS(SELECT FROM jsonb_object_keys(p->'domain_heads') k WHERE NOT EXISTS(SELECT FROM scoringbridge.domains d WHERE d.domain=k)) THEN
   RAISE EXCEPTION 'unregistered bounded domain authority';
 END IF;
 INSERT INTO scoringbridge.qualifications VALUES (p->>'id',p); RETURN true;
END $$;
CREATE FUNCTION scoringbridge.consent(p jsonb,d text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,scoringbridge AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM scoringbridge.domains a WHERE a.domain=d AND a.owner_role=session_user)
    OR NOT coalesce(p->'domain_heads' ? d,false) THEN RAISE EXCEPTION 'not enrolled owner for exact domain'; END IF;
 IF NOT EXISTS(SELECT FROM scoringbridge.qualifications a WHERE a.id=p->>'id' AND a.body=p) THEN
   RAISE EXCEPTION 'no exact independent qualification'; END IF;
 INSERT INTO scoringbridge.consents VALUES(p->>'id',d,session_user); RETURN true;
END $$;
CREATE FUNCTION scoringbridge.authorize(p jsonb) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,scoringbridge AS $$
BEGIN
 IF NOT EXISTS(SELECT FROM scoringbridge.qualifications a WHERE a.id=p->>'id' AND a.body=p) THEN
   RAISE EXCEPTION 'no exact independent qualification'; END IF;
 INSERT INTO scoringbridge.authorizations VALUES(p->>'id'); RETURN true;
END $$;
CREATE FUNCTION scoringbridge.revoke(id text,d text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,scoringbridge AS $$
DECLARE planned jsonb; lock_domain text;
BEGIN
 IF NOT ((d IS NULL AND session_user='l3_authority') OR EXISTS(
    SELECT FROM scoringbridge.domains a WHERE a.domain=d AND a.owner_role=session_user)) THEN
    RAISE EXCEPTION 'not authority for revocation';
 END IF;
 SELECT q.body INTO planned FROM scoringbridge.qualifications q WHERE q.id=revoke.id;
 IF NOT FOUND THEN RAISE EXCEPTION 'missing active exact approval'; END IF;
 FOR lock_domain IN SELECT k FROM jsonb_object_keys(planned->'domain_heads') k ORDER BY k COLLATE "C" LOOP
    PERFORM 1 FROM scoring4.domains x WHERE x.id=lock_domain FOR UPDATE;
 END LOOP;
 IF d IS NULL AND session_user='l3_authority' THEN
    PERFORM 1 FROM scoringbridge.authorizations a WHERE a.id=revoke.id FOR UPDATE;
 ELSIF EXISTS(SELECT FROM scoringbridge.domains a WHERE a.domain=d AND a.owner_role=session_user) THEN
    PERFORM 1 FROM scoringbridge.consents a WHERE a.id=revoke.id AND a.domain=d FOR UPDATE;
 ELSE RAISE EXCEPTION 'not authority for revocation'; END IF;
 IF NOT FOUND THEN RAISE EXCEPTION 'missing active exact approval'; END IF;
 INSERT INTO scoringbridge.revocations VALUES(id,session_user,d); RETURN true;
END $$;

CREATE FUNCTION scoringbridge.commit_link(p jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,scoringbridge AS $$
DECLARE key text:=p->>'id'; d text; peer text; e record; actual jsonb; declared text[]; prior jsonb;
 a text[]; expected_domain_set text[]; facts jsonb; res jsonb; r jsonb; changes integer:=0; e_after jsonb:='{}';
BEGIN
 PERFORM scoringbridge.shape(p);
 IF NOT EXISTS(SELECT FROM scoringbridge.qualifications x WHERE x.id=key AND x.body=p) THEN RAISE EXCEPTION 'no exact independent qualification'; END IF;
 FOR d IN SELECT k FROM jsonb_object_keys(p->'domain_heads') k ORDER BY k COLLATE "C" LOOP
   PERFORM 1 FROM scoring4.domains x WHERE x.id=d FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'domain predecessor mismatch'; END IF;
 END LOOP;
 SELECT x.outcome INTO r FROM scoringbridge.events x WHERE x.id=key;
 IF FOUND THEN RETURN r||jsonb_build_object('replay',true,'currentAuthority',false); END IF;
 IF scoringbridge.roots(p) IS DISTINCT FROM p->'domain_heads' THEN RAISE EXCEPTION 'domain predecessor mismatch'; END IF;
 PERFORM 1 FROM scoringbridge.authorizations x WHERE x.id=key FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'no separate exact coordination approval'; END IF;
 FOR d IN SELECT k FROM jsonb_object_keys(p->'domain_heads') k ORDER BY k COLLATE "C" LOOP
   PERFORM 1 FROM scoringbridge.consents c JOIN scoringbridge.domains g ON g.domain=c.domain AND g.owner_role=c.authority
    WHERE c.id=key AND c.domain=d FOR UPDATE OF c;
   IF NOT FOUND THEN RAISE EXCEPTION 'missing exact domain approval'; END IF;
 END LOOP;
 IF EXISTS(SELECT FROM scoringbridge.revocations x WHERE x.id=key) THEN RAISE EXCEPTION 'exact approval revoked'; END IF;
 a:=scoringbridge.members(p);
 IF EXISTS(SELECT FROM jsonb_each_text(p->'works') w LEFT JOIN scoring4.works x ON x.work=w.key
           WHERE x.head IS DISTINCT FROM w.value) THEN RAISE EXCEPTION 'work predecessor mismatch'; END IF;
 IF EXISTS(SELECT FROM scoring4.v5_links x
           WHERE (p->'domain_heads') ? x.domain AND ((p->'works' ? x.w_left) <> (p->'works' ? x.w_right))) THEN
    RAISE EXCEPTION 'incomplete registered V5 dependency';
 END IF;
 SELECT coalesce(jsonb_agg(tip ORDER BY tip COLLATE "C"),'[]') INTO actual FROM (
    SELECT DISTINCT tip FROM scoringbridge.current_member x WHERE x.member=ANY(a)
 ) p0;
 IF actual IS DISTINCT FROM p->'previous' THEN RAISE EXCEPTION 'linked predecessor mismatch'; END IF;
 FOR peer IN SELECT value FROM jsonb_array_elements_text(actual) LOOP
   SELECT q.body INTO STRICT prior FROM scoringbridge.qualifications q WHERE q.id=peer;
   IF EXISTS(SELECT FROM scoringbridge.revocations r0 WHERE r0.id=peer) THEN
     RAISE EXCEPTION 'previous group approval withdrawn; require explicit restoration contract';
   END IF;
   IF NOT scoringbridge.members(prior)<@a OR NOT ((p->'edges') @> (prior->'edges'))
     OR NOT ((p->'resolutions') @> (prior->'resolutions')) THEN
     RAISE EXCEPTION 'successor omits a prior linked closure or evidence edge';
   END IF;
 END LOOP;
 FOR res IN SELECT value FROM jsonb_array_elements(p->'resolutions') LOOP
   IF NOT EXISTS(SELECT FROM scoringbridge.qualifications old_q
       CROSS JOIN LATERAL jsonb_array_elements(old_q.body->'edges') z
       WHERE p->'previous' ? old_q.id
       AND (z->>'left',z->>'right',z->>'kind',z->>'evidence') IS NOT DISTINCT FROM
       (res->>'left',res->>'right',res->>'kind',res->>'prior_evidence')) THEN
     RAISE EXCEPTION 'overlap resolution requires exact published predecessor evidence';
   END IF;
 END LOOP;
 SELECT array(SELECT DISTINCT x.domain COLLATE "C" FROM scoring4.works x WHERE p->'works' ? x.work ORDER BY 1) INTO declared;
 -- Ledger integration defined by the exact same DB's canonical fractional lane. A missing lane is a hard refusal,
 -- not permission to accept tags, infer a measurement, or fall back to the original V5 integer ledger.
 IF p->'effects' <> '{}' THEN
   IF to_regprocedure('scoringbridge.commit_fractional(jsonb)') IS NULL THEN
      RAISE EXCEPTION 'canonical fractional lane is unavailable'; END IF;
   SELECT x.domains,x.command_count,x.effects_after INTO expected_domain_set,changes,e_after FROM scoringbridge.commit_fractional(p) x;
   SELECT array(SELECT DISTINCT v COLLATE "C" FROM unnest(declared||expected_domain_set) v ORDER BY 1) INTO declared;
 ELSIF p->'commands'<>'[]' THEN RAISE EXCEPTION 'no exact enrolled command population'; END IF;
 SELECT array(SELECT k FROM jsonb_object_keys(p->'domain_heads') k ORDER BY k COLLATE "C") INTO expected_domain_set;
 IF declared IS DISTINCT FROM expected_domain_set THEN RAISE EXCEPTION 'missing or unrelated domain in linked closure'; END IF;
 SELECT coalesce(jsonb_object_agg(v.work,jsonb_build_object('domain',v.domain,'scope',v.scope,'original',v.original,'head',v.head,
      'policy',v.current_doc->'policy','comparison',v.current_doc->'comparison','source',v.current_doc->'source',
      'support',v.current_doc->'support','roles',v.current_doc->'roles','routes',v.current_doc->'routes')),'{}') INTO facts
 FROM scoring4.works v WHERE p->'works' ? v.work;
 r:=jsonb_build_object('status','committed','transition',key,'replay',false,'memberCount',cardinality(a),'disposition',p->>'disposition',
       'economicCommands',changes,'officialPoints',null,'posting',false,'currentAuthority',false);
 INSERT INTO scoringbridge.events VALUES(key,jsonb_build_object('works',facts,'effects',e_after),r);
 INSERT INTO scoringbridge.current_member SELECT m,key FROM unnest(a) m
 ON CONFLICT(member) DO UPDATE SET tip=excluded.tip;
 RETURN r;
END $$;

CREATE FUNCTION scoringbridge.current(k text) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,scoringbridge AS $$
DECLARE row record; state text; p jsonb;
BEGIN
 SELECT q.id,q.body,e.outcome,e.facts INTO row FROM scoringbridge.current_member m JOIN scoringbridge.events e ON e.id=m.tip
 JOIN scoringbridge.qualifications q ON q.id=e.id WHERE m.member=k;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','no-linked-record','officialPoints',null,'posting',false); END IF;
 p:=row.body;
 state:=CASE WHEN scoringbridge.roots(p) IS DISTINCT FROM p->'domain_heads' THEN 'held-stale'
         WHEN EXISTS(SELECT FROM scoringbridge.revocations x WHERE x.id=row.id) THEN 'held-withdrawn'
         ELSE 'fictional-current' END;
 IF state='fictional-current' AND (row.facts->'effects') <> '{}' THEN
   IF NOT scoringbridge.fractional_current(row.facts->'effects') THEN state:='held-stale'; END IF;
 END IF;
 -- Metadata only: current private link evidence is never economic publication authority or a fabricated audience grant.
 RETURN jsonb_build_object('status',state,'transition',row.id,'memberCount',(row.outcome->'memberCount'),
   'disposition',p->>'disposition','officialPoints',null,'posting',false,'currentAuthority',false);
END $$;

GRANT EXECUTE ON FUNCTION scoringbridge.enroll(text,text) TO l3_setup;
GRANT EXECUTE ON FUNCTION scoringbridge.qualify(jsonb) TO l3_qualification;
GRANT EXECUTE ON FUNCTION scoringbridge.authorize(jsonb) TO l3_authority;
GRANT EXECUTE ON FUNCTION scoringbridge.consent(jsonb,text) TO scoringbridge_domain_owner;
GRANT EXECUTE ON FUNCTION scoringbridge.revoke(text,text) TO scoringbridge_domain_owner,l3_authority;
GRANT EXECUTE ON FUNCTION scoringbridge.commit_link(jsonb) TO l3_writer;
GRANT EXECUTE ON FUNCTION scoringbridge.current(text) TO l3_reader;
COMMIT;
