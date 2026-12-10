-- Generated V5 core overlay. Fictional disposable review only; never install on operational databases.
begin; set local role scoring4_storage;
-- V5 append-only, domain-scoped, fictional population evolution.
create table scoring4.v5_links (
  domain text not null references scoring4.domains,
  w_left text not null references scoring4.works,
  w_right text not null references scoring4.works,
  kind text not null check(kind in ('checked-prerequisite','overlap-review','priority-contender')),
  evidence text not null check(evidence ~ '^[0-9a-f]{64}$'),
  introduced text not null references scoring4.commands,
  primary key(domain,w_left,w_right,kind),
  check (w_left collate "C" < w_right collate "C")
);
create index v5_links_right on scoring4.v5_links(domain,w_right);
create table scoring4.v5_holds (
 id text primary key,
 work text not null references scoring4.works,
 atoms jsonb not null,
 reason text not null,
 evidence text not null,
 opened text not null references scoring4.commands,
 resolved text references scoring4.commands
);
create index v5_holds_open_work on scoring4.v5_holds(work) where resolved is null;
create table scoring4.v5_routes (
 work text not null references scoring4.works,
 route text not null,
 seal text not null,
 atoms jsonb not null,
 introduced text not null references scoring4.commands,
 invalidated text references scoring4.commands,
 primary key(work,route)
);
create table scoring4.v5_population_cuts (
 command text primary key references scoring4.commands,
 domain text not null references scoring4.domains,
 predecessor text not null references scoring4.commands,
 cut text not null check(cut ~ '^[0-9a-f]{64}$'),
 checkpoint jsonb not null,
 prior_members jsonb not null,
 unique(domain,cut)
);

create function scoring4.v5_id_list(j jsonb, max_items int) returns text[]
language plpgsql immutable set search_path=pg_catalog,scoring4 as $$
declare s text[]; a jsonb;
begin
 if jsonb_typeof(j) is distinct from 'array' or jsonb_array_length(j)>max_items then
  raise exception 'invalid bounded identity set';
 end if;
 s:=scoring4.arr(j);
 if to_jsonb(s)<>j or (select count(distinct value) from jsonb_array_elements(j))<>cardinality(s) then
  raise exception 'identity set must be unique and ordered';
 end if;
 for a in select value from jsonb_array_elements(j) loop perform scoring4.require_id(a); end loop;
 return s;
end $$;

create function scoring4.v5_shape_expansion(p jsonb) returns void
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare cp jsonb:=p->'supportCheckpoint'; q jsonb; new_scopes text[]; new_people text[]; retired text[]; seen text[]:='{}'; bucket text[]:='{}';
begin
 if not scoring4.keys(cp,array['cut','predecessor','complete','evidence','coverageByWork','introducedScopes','participants','links','holds','resolveHolds']) then
  raise exception 'invalid V5 expansion checkpoint';
 end if;
 new_scopes:=scoring4.v5_id_list(cp->'introducedScopes',32);
 new_people:=scoring4.v5_id_list(cp->'participants',64);
 retired:=scoring4.v5_id_list(cp->'resolveHolds',128);
 for q in select to_jsonb(id) from unnest(new_scopes) id loop
   if p->'scopePredecessors'->(q#>>'{}') is distinct from 'null'::jsonb then
    raise exception 'novel scope must have an explicit null predecessor';
   end if;
 end loop;
 if jsonb_typeof(cp->'links') is distinct from 'array' or jsonb_array_length(cp->'links')>128 or
   jsonb_typeof(cp->'holds') is distinct from 'array' or jsonb_array_length(cp->'holds')>128 then
  raise exception 'unbounded or malformed expansion relationships';
 end if;
 for q in select value from jsonb_array_elements(cp->'links') loop
  if not scoring4.keys(q,array['left','right','kind','evidence']) or
      q->>'kind' not in ('checked-prerequisite','overlap-review','priority-contender') or
      (q->>'left') collate "C" >= (q->>'right') collate "C" then
   raise exception 'invalid ordered linkage';
  end if;
  perform scoring4.require_id(q->'left'); perform scoring4.require_id(q->'right');perform scoring4.require_hex(q->'evidence');
  if (concat(q->>'left','/',q->>'right','/',q->>'kind'))=any(seen) then raise exception 'duplicate enrolled link'; end if;
  seen:=array_append(seen,concat(q->>'left','/',q->>'right','/',q->>'kind'));
  if not (cp->'coverageByWork' ? (q->>'left')) or not (cp->'coverageByWork' ? (q->>'right')) then
    raise exception 'expansion omits an exact link endpoint';
  end if;
  if q->>'kind' in ('overlap-review','priority-contender') and
     exists(select from unnest(array[q->>'left',q->>'right']) endpoint where not exists(
       select from jsonb_array_elements(cp->'holds') h where h->>'work'=endpoint and
        h->>'reason'=case q->>'kind' when 'overlap-review' then 'overlap' else 'priority' end)) then
    raise exception 'contender or overlap link lacks a paired exact hold';
  end if;
 end loop;
 for q in select value from jsonb_array_elements(cp->'holds') loop
  if not scoring4.keys(q,array['id','work','atoms','reason','evidence']) or
     q->>'reason' not in ('scope-uncertain','overlap','priority','dependency-unresolved') then
   raise exception 'invalid independently bounded hold';
  end if;
  perform scoring4.require_id(q->'id');perform scoring4.require_id(q->'work');perform scoring4.require_hex(q->'evidence');
  perform scoring4.require_set(q->'atoms');
  if q->>'id'=any(bucket) or q->>'id'=any(retired) or q->'atoms'='[]'::jsonb or
    not coalesce(scoring4.arr(q->'atoms')<@scoring4.arr(cp->'coverageByWork'->(q->>'work')->'reserved'),false) then
    raise exception 'hold is duplicated, contradictory, empty, missing, or out of exact scope';
  end if;
  bucket:=array_append(bucket,q->>'id');
 end loop;
end $$;

create function scoring4.v5_require_link_closure(p jsonb) returns void
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare changed text[];
begin
 changed:=array(select value->>'work' from jsonb_array_elements(p->'changes'));
 -- A connected registered component must all occur in a change envelope.  One
 -- adjacency cut suffices: if a longer connected path is missing an endpoint,
 -- it necessarily has a first edge crossing this exact set boundary.
 if exists(select from scoring4.v5_links e where e.domain=p->>'domain' and
          ((e.w_left=any(changed)) <> (e.w_right=any(changed)))) then
    raise exception 'incomplete registered linked-work predecessor closure';
 end if;
end $$;

create function scoring4.v5_before_expansion(p jsonb) returns void
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare cp jsonb:=p->'supportCheckpoint'; c jsonb;
begin
 perform scoring4.v5_require_link_closure(p);
 if p->>'predecessor' is null then raise exception 'expansion requires an authorized enrolled predecessor';end if;
 -- Bound both neighborhood queries and the preserved whole prior member frame.
 -- Exceeding a named fixture bound never silently drops an unseen dependency.
 if (select count(*) from scoring4.works x where x.domain=p->>'domain')+
    (select count(*) from jsonb_array_elements(p->'changes') c2 where not exists(
     select from scoring4.works x where x.work=c2->>'work'))>1024
    or (select count(*) from scoring4.scopes x where x.domain=p->>'domain')+jsonb_array_length(cp->'introducedScopes')>128
    or (select count(*) from scoring4.v5_links x where x.domain=p->>'domain')+jsonb_array_length(cp->'links')>4096 then
   raise exception 'linked population exceeds the bounded review envelope';
 end if;
 if exists(select from jsonb_array_elements_text(cp->'introducedScopes') s where exists(select from scoring4.scopes z where z.id=s)) then
   raise exception 'introduced scope is already enrolled';
 end if;
 if exists(select from jsonb_array_elements_text(cp->'participants') who where
    not exists(select from jsonb_array_elements(p->'changes') x cross join lateral jsonb_array_elements(x->'roles') r where r->>'participant'=who)) then
   raise exception 'introduced participant is not an exact factual member';
 end if;
 if exists(select from jsonb_array_elements_text(cp->'participants') who where exists(select from scoring4.participants z where z.id=who)) then
   raise exception 'introduced participant already has an immutable identity';
 end if;
 if exists(select from jsonb_array_elements_text(cp->'resolveHolds') key where not exists(
    select from scoring4.v5_holds h join scoring4.works w on w.work=h.work
    where h.id=key and h.resolved is null and w.domain=p->>'domain' and cp->'coverageByWork' ? w.work
     and cp->'complete'='true'::jsonb and cp->'coverageByWork'->w.work->'unresolved' = '[]'::jsonb)) then
   raise exception 'hold resolution lacks exact affected predecessor and complete evidence';
 end if;
 if not (cp->'complete')::boolean and exists(
  select from jsonb_each(cp->'coverageByWork') x where x.value->'unresolved' is distinct from x.value->'reserved') then
   raise exception 'incomplete scope must withhold every affected reservation without declaring it false';
 end if;
end $$;

create function scoring4.v5_after_expansion(p jsonb, old_members jsonb) returns void
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare cp jsonb:=p->'supportCheckpoint'; cid text:=p->>'id'; d text:=p->>'domain';
begin
 insert into scoring4.v5_population_cuts values(cid,d,p->>'predecessor',cp->>'cut',cp,old_members);
 insert into scoring4.v5_links(domain,w_left,w_right,kind,evidence,introduced)
 select d,q->>'left',q->>'right',q->>'kind',q->>'evidence',cid
 from jsonb_array_elements(cp->'links') q;
 insert into scoring4.v5_holds(id,work,atoms,reason,evidence,opened)
 select q->>'id',q->>'work',q->'atoms',q->>'reason',q->>'evidence',cid
 from jsonb_array_elements(cp->'holds') q;
 -- Mathematical support may still be true as observed. The active dispute
 -- fences previously priced economics independently, not the proposition.
 update scoring4.works w set economic_valid=false
 where exists (select from scoring4.v5_holds h where h.work=w.work and h.opened=cid and
    scoring4.arr(h.atoms) && scoring4.arr(w.current_doc->'valuation'->'valued'));
 update scoring4.v5_holds set resolved=cid
 where id in (select jsonb_array_elements_text(cp->'resolveHolds'));
 -- Clearing one contest never reactivates the historical economic grant.
end $$;

create function scoring4.v5_route_guard() returns trigger
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare q jsonb; old_route scoring4.v5_routes%rowtype;
begin
 if tg_op='UPDATE' and old.head=new.head then return null;end if;
 for q in select value from jsonb_array_elements(new.current_doc->'routes') loop
   select * into old_route from scoring4.v5_routes r where r.work=new.work and r.route=q->>'id';
   if found then
      if old_route.seal<>q->>'seal' or old_route.atoms<>q->'atoms' or
          (old_route.invalidated is not null and q->>'status' in ('supported','partial','display-withdrawn')) then
        raise exception 'immutable route history or permanent invalidation requires a new exact checked route';
      end if;
      if q->>'status'='invalidated' and old_route.invalidated is null then
        update scoring4.v5_routes r set invalidated=new.head where r.work=new.work and r.route=q->>'id';
      end if;
   else
      insert into scoring4.v5_routes values(new.work,q->>'id',q->>'seal',q->'atoms',new.head,
          case when q->>'status'='invalidated' then new.head else null end);
   end if;
 end loop;
 return null;
end $$;
create trigger v5_route_guard after insert or update on scoring4.works for each row execute function scoring4.v5_route_guard();

-- V5 preserves independently priced effect-level authority and its prior breaks.
-- This is derived serving state, not another accounting journal.
create table scoring4.v5_effect_authority(
 work text not null references scoring4.works,
 atom text not null references scoring4.reservations deferrable initially deferred,
 current_ok boolean not null,
 last_decision text not null references scoring4.commands,
 primary key(work,atom)
);
create index v5_atom_movements on scoring4.movements(work,atom,participant) where atom is not null;

create function scoring4.v5_sync_effect_authority() returns trigger
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare k text; a text; va jsonb; su jsonb; good boolean; has_hold boolean;
begin
 if new.original_doc->'rule'->>'kind' is distinct from 'separable' then return null;end if;
 select z.body->>'kind' into strict k from scoring4.commands z where z.id=new.head;
 va:=new.current_doc->'valuation'; su:=new.current_doc->'support';
 for a in select jsonb_array_elements_text(su->'reserved') loop
  has_hold:=exists(select from scoring4.v5_holds h where h.work=new.work and h.resolved is null and h.atoms ? a);
  good:= coalesce(va->'valued' ? a,false) and su->'supported' ? a and not has_hold;
  if (tg_op='INSERT' and k in ('book','expand')) or
    (tg_op='UPDATE' and old.head<>new.head and k='reprice') then
    -- Exact separately approved book or complete reprice may establish or
    -- explicitly reaffirm. A support document cannot set true below.
    insert into scoring4.v5_effect_authority values(new.work,a,good,new.head)
    on conflict(work,atom) do update set current_ok=excluded.current_ok,last_decision=excluded.last_decision;
  elsif not good then
    update scoring4.v5_effect_authority f set current_ok=false,last_decision=new.head
      where f.work=new.work and f.atom=a and f.current_ok;
  end if;
 end loop;
 return null;
end $$;
create trigger v5_effect_state after insert or update on scoring4.works for each row execute function scoring4.v5_sync_effect_authority();

create function scoring4.v5_projection_effects() returns trigger
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare r scoring4.works%rowtype; a text; su jsonb; j jsonb; orig jsonb; expected jsonb; va jsonb; values_by_atom jsonb; out jsonb:='[]'; f scoring4.v5_effect_authority%rowtype; status text; has_hold boolean;
begin
 select * into strict r from scoring4.works w where w.work=new.work and w.domain=new.domain and w.scope=new.scope;
 if r.current_doc->>'visibility' is distinct from 'true' or r.head is distinct from new.doc->>'head' then
   raise exception 'cannot project effect outside exact current visible work';
 end if;
 if r.original_doc->'rule'->>'kind' is distinct from 'separable' then return new; end if;
 su:=r.current_doc->'support';
 va:=r.current_doc->'valuation';
 values_by_atom:=va->'effectAllocations';
 for a in select jsonb_array_elements_text(su->'reserved') loop
  select * into strict f from scoring4.v5_effect_authority p where p.work=r.work and p.atom=a;
  has_hold:=exists(select from scoring4.v5_holds h where h.work=r.work and h.resolved is null and h.atoms ? a);
  select coalesce(jsonb_object_agg(who,to_jsonb(amount::text)),'{}') into j from
   (select m.participant who,sum(m.minor) amount from scoring4.movements m
    where m.work=r.work and m.scope=r.scope and m.atom=a group by m.participant having sum(m.minor)<>0) per_atom;
  select coalesce(jsonb_object_agg(key,to_jsonb(value)),'{}') into expected from
     jsonb_each_text(coalesce(values_by_atom->a,'{}'::jsonb));
  if j is distinct from expected then raise exception 'per-effect amounts do not reconcile to exact journal';end if;
  select coalesce(jsonb_object_agg(key,to_jsonb(value)),'{}') into orig from
     jsonb_each_text(coalesce(r.original_doc->'valuation'->'effectAllocations'->a,'{}'::jsonb));
  status:=case
     when has_hold then 'disputed'
     when su->'unresolved' ? a then 'support-unresolved'
     when not (su->'supported' ? a) then 'not-currently-supported'
     when not coalesce(va->'valued' ? a,false) then 'unpriced'
     when not f.current_ok then 'reaffirmation-required'
     when scoring4.total(expected)<>scoring4.rule_value(r.current_doc->'rule',array[a],scoring4.arr(su->'reserved')) then 'allocation-unresolved'
     else 'current' end;
  out:=out||jsonb_build_array(jsonb_build_object('atom',a,'status',status,'historical',orig,'actual',j,
                    'current',case when status='current' then j else null end,'lastDecision',f.last_decision));
 end loop;
 new.doc:=new.doc||jsonb_build_object('effectEntitlements',out);
 return new;
end $$;
create trigger v5_effect_project before insert on scoring4.projected for each row execute function scoring4.v5_projection_effects();

create function scoring4.v5_person_mapped_amounts(j jsonb, who text) returns jsonb
language sql immutable set search_path=pg_catalog,scoring4 as $$
 select case when j='null'::jsonb then j when j ? who then jsonb_build_object(who,j->who) else '{}'::jsonb end;
$$;

create function scoring4.v5_person_effects(raw jsonb, who text) returns jsonb
language sql immutable set search_path=pg_catalog,scoring4 as $$
 select case when who is null or not (raw ? 'effectEntitlements') then raw
 else jsonb_set(raw,'{effectEntitlements}',(
  select coalesce(jsonb_agg(x||jsonb_build_object(
   'current',scoring4.v5_person_mapped_amounts(x->'current',who),
   'actual',scoring4.v5_person_mapped_amounts(x->'actual',who),
   'historical',scoring4.v5_person_mapped_amounts(x->'historical',who)) order by n),'[]')
  from jsonb_array_elements(raw->'effectEntitlements') with ordinality t(x,n)
 )) end;
$$;

create or replace function scoring4.shape_change(c jsonb) returns void
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare k text; v jsonb; s text; va jsonb; seen_routes text[]:='{}'; roles jsonb[]:='{}'; efx text; emap jsonb; recombined jsonb;
begin
 if not scoring4.keys(c,array['scope','work','workPredecessor','economicGroup','category','policy','comparison','source','support','roles',
                          'rule','valuation','allocations','visibility','routes']) then raise exception 'invalid change keys'; end if;
 foreach k in array array['scope','work','economicGroup'] loop perform scoring4.require_id(c->k); end loop;
 perform scoring4.require_id(c->'workPredecessor',true);
 foreach k in array array['policy','comparison','source'] loop perform scoring4.require_hex(c->k); end loop;
 if jsonb_typeof(c->'category') is distinct from 'string' or not ((c->>'category') ~ '^[A-F][0-9]{2}$')
    or jsonb_typeof(c->'visibility') is distinct from 'boolean' then raise exception 'invalid category or visibility';end if;
 perform scoring4.coverage(c->'support');
 if jsonb_typeof(c->'roles') is distinct from 'array' or jsonb_array_length(c->'roles')>128 then raise exception 'invalid contributor role population'; end if;
 for v in select value from jsonb_array_elements(c->'roles') loop
  if not scoring4.keys(v,array['participant','role','atoms','evidence']) or
    jsonb_typeof(v->'role') is distinct from 'string' or v->>'role' not in
    ('author','earlier-author','original-author','subsequent-improver','formalizer','researcher','adapter','reviewer','verifier','integrator','submitter','observer') then
     raise exception 'invalid factual role';
  end if;
  perform scoring4.require_id(v->'participant');perform scoring4.require_hex(v->'evidence');
  perform scoring4.require_set(v->'atoms');
  if not scoring4.arr(v->'atoms')<@scoring4.arr(c->'support'->'reserved') or v=any(roles) then raise exception 'duplicate or out of scope factual role';end if;
  if not exists(select 1 from scoring4.participants p where p.id=v->>'participant') then raise exception 'unknown factual contributor'; end if;
  roles:=array_append(roles,v);
 end loop;
 if jsonb_typeof(c->'routes') is distinct from 'array' or jsonb_array_length(c->'routes')>128 then raise exception 'invalid route summary population'; end if;
 for v in select value from jsonb_array_elements(c->'routes') loop
  if not scoring4.keys(v,array['id','status','atoms','seal']) or
    jsonb_typeof(v->'status') is distinct from 'string' or v->>'status' not in ('supported','partial','unsupported','unresolved','invalidated','display-withdrawn') then
   raise exception 'invalid current route summary';
  end if;
  perform scoring4.require_id(v->'id');perform scoring4.require_hex(v->'seal');perform scoring4.require_set(v->'atoms');
  if not scoring4.arr(v->'atoms')<@scoring4.arr(c->'support'->'reserved') or v->>'id'=any(seen_routes) then raise exception 'duplicate or nonmember support route';end if;
  seen_routes:=array_append(seen_routes,v->>'id');
 end loop;
 va:=c->'valuation';
 if va<>'null'::jsonb then
  if not scoring4.keys(va,array['valued','minor','measurement','effectAllocations']) then raise exception 'invalid valuation keys';end if;
  perform scoring4.require_hex(va->'measurement'); perform scoring4.require_set(va->'valued'); perform scoring4.require_minor(va->'minor');
  if not scoring4.arr(va->'valued')<@scoring4.arr(c->'support'->'reserved') then raise exception 'valued effects exceed original exact reservation';end if;
  if scoring4.rule_value(c->'rule',scoring4.arr(va->'valued'),scoring4.arr(c->'support'->'reserved')) is distinct from (va->>'minor')::numeric then
    raise exception 'no exact same-frame policy value';
  end if;
 elsif c->'rule'<>'null'::jsonb then
  -- A pinned rule may exist before a valuation; verify shape and a defined zero endpoint.
  if scoring4.rule_value(c->'rule','{}'::text[],scoring4.arr(c->'support'->'reserved')) is distinct from 0 then raise exception 'no exact rule baseline';end if;
 end if;
 if jsonb_typeof(c->'allocations') is distinct from 'object' or (select count(*) from jsonb_object_keys(c->'allocations'))>64 then raise exception 'invalid allocation map'; end if;
 for s,v in select key,value from jsonb_each(c->'allocations') loop
  perform scoring4.require_id(to_jsonb(s)); perform scoring4.require_minor(v,true);
  if not exists(select 1 from scoring4.participants p where p.id=s) then raise exception 'unknown allocated person';end if;
 end loop;
 if va<>'null'::jsonb and c->'rule'->>'kind'='separable' then
  emap:=va->'effectAllocations';
  if jsonb_typeof(emap) is distinct from 'object' or
      array(select x from jsonb_object_keys(emap) x order by x collate "C") <> scoring4.arr(va->'valued') then
    raise exception 'separable valuation requires exact original per-effect allocation boundaries';
  end if;
  for efx,emap in select key,value from jsonb_each(va->'effectAllocations') loop
   if jsonb_typeof(emap) is distinct from 'object' or (select count(*) from jsonb_object_keys(emap))>64 then raise exception 'invalid per-effect allocation map';end if;
   for s,v in select key,value from jsonb_each(emap) loop perform scoring4.require_id(to_jsonb(s));perform scoring4.require_minor(v,true);end loop;
   if c->'allocations'<>'{}'::jsonb and scoring4.total(emap) is distinct from scoring4.rule_value(c->'rule',array[efx],scoring4.arr(c->'support'->'reserved')) then
    raise exception 'per-effect amount exceeds or omits independently established amount';
   end if;
  end loop;
  select coalesce(jsonb_object_agg(who,amount),'{}') into recombined from
    (select person.key who,sum(person.value::numeric) amount from jsonb_each(va->'effectAllocations') aa
     cross join lateral jsonb_each_text(aa.value) person group by person.key) t;
  if recombined<>c->'allocations' then raise exception 'per-effect allocations do not match exact aggregate';end if;
 elsif va<>'null'::jsonb and va->'effectAllocations'<>'null'::jsonb then raise exception 'inseparable effect has no inferred allocation';end if;
 if va='null'::jsonb and c->'allocations'<>'{}'::jsonb then raise exception 'unpriced cannot allocate';end if;
 if va<>'null'::jsonb and c->'allocations'<>'{}'::jsonb and scoring4.total(c->'allocations')<>(va->>'minor')::numeric then
   raise exception 'allocations must sum to exact authorized value';
 end if;
end
$$;
create function scoring4.shape_change(c jsonb, v5_new_people text[]) returns void
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare k text; v jsonb; s text; va jsonb; seen_routes text[]:='{}'; roles jsonb[]:='{}'; efx text; emap jsonb; recombined jsonb;
begin
 if not scoring4.keys(c,array['scope','work','workPredecessor','economicGroup','category','policy','comparison','source','support','roles',
                          'rule','valuation','allocations','visibility','routes']) then raise exception 'invalid change keys'; end if;
 foreach k in array array['scope','work','economicGroup'] loop perform scoring4.require_id(c->k); end loop;
 perform scoring4.require_id(c->'workPredecessor',true);
 foreach k in array array['policy','comparison','source'] loop perform scoring4.require_hex(c->k); end loop;
 if jsonb_typeof(c->'category') is distinct from 'string' or not ((c->>'category') ~ '^[A-F][0-9]{2}$')
    or jsonb_typeof(c->'visibility') is distinct from 'boolean' then raise exception 'invalid category or visibility';end if;
 perform scoring4.coverage(c->'support');
 if jsonb_typeof(c->'roles') is distinct from 'array' or jsonb_array_length(c->'roles')>128 then raise exception 'invalid contributor role population'; end if;
 for v in select value from jsonb_array_elements(c->'roles') loop
  if not scoring4.keys(v,array['participant','role','atoms','evidence']) or
    jsonb_typeof(v->'role') is distinct from 'string' or v->>'role' not in
    ('author','earlier-author','original-author','subsequent-improver','formalizer','researcher','adapter','reviewer','verifier','integrator','submitter','observer') then
     raise exception 'invalid factual role';
  end if;
  perform scoring4.require_id(v->'participant');perform scoring4.require_hex(v->'evidence');
  perform scoring4.require_set(v->'atoms');
  if not scoring4.arr(v->'atoms')<@scoring4.arr(c->'support'->'reserved') or v=any(roles) then raise exception 'duplicate or out of scope factual role';end if;
  if not exists(select 1 from scoring4.participants p where p.id=v->>'participant') and not ((v->>'participant')=any(v5_new_people)) then raise exception 'unknown factual contributor'; end if;
  roles:=array_append(roles,v);
 end loop;
 if jsonb_typeof(c->'routes') is distinct from 'array' or jsonb_array_length(c->'routes')>128 then raise exception 'invalid route summary population'; end if;
 for v in select value from jsonb_array_elements(c->'routes') loop
  if not scoring4.keys(v,array['id','status','atoms','seal']) or
    jsonb_typeof(v->'status') is distinct from 'string' or v->>'status' not in ('supported','partial','unsupported','unresolved','invalidated','display-withdrawn') then
   raise exception 'invalid current route summary';
  end if;
  perform scoring4.require_id(v->'id');perform scoring4.require_hex(v->'seal');perform scoring4.require_set(v->'atoms');
  if not scoring4.arr(v->'atoms')<@scoring4.arr(c->'support'->'reserved') or v->>'id'=any(seen_routes) then raise exception 'duplicate or nonmember support route';end if;
  seen_routes:=array_append(seen_routes,v->>'id');
 end loop;
 va:=c->'valuation';
 if va<>'null'::jsonb then
  if not scoring4.keys(va,array['valued','minor','measurement','effectAllocations']) then raise exception 'invalid valuation keys';end if;
  perform scoring4.require_hex(va->'measurement'); perform scoring4.require_set(va->'valued'); perform scoring4.require_minor(va->'minor');
  if not scoring4.arr(va->'valued')<@scoring4.arr(c->'support'->'reserved') then raise exception 'valued effects exceed original exact reservation';end if;
  if scoring4.rule_value(c->'rule',scoring4.arr(va->'valued'),scoring4.arr(c->'support'->'reserved')) is distinct from (va->>'minor')::numeric then
    raise exception 'no exact same-frame policy value';
  end if;
 elsif c->'rule'<>'null'::jsonb then
  -- A pinned rule may exist before a valuation; verify shape and a defined zero endpoint.
  if scoring4.rule_value(c->'rule','{}'::text[],scoring4.arr(c->'support'->'reserved')) is distinct from 0 then raise exception 'no exact rule baseline';end if;
 end if;
 if jsonb_typeof(c->'allocations') is distinct from 'object' or (select count(*) from jsonb_object_keys(c->'allocations'))>64 then raise exception 'invalid allocation map'; end if;
 for s,v in select key,value from jsonb_each(c->'allocations') loop
  perform scoring4.require_id(to_jsonb(s)); perform scoring4.require_minor(v,true);
  if not exists(select 1 from scoring4.participants p where p.id=s) and not (s=any(v5_new_people)) then raise exception 'unknown allocated person';end if;
 end loop;
 if va<>'null'::jsonb and c->'rule'->>'kind'='separable' then
  emap:=va->'effectAllocations';
  if jsonb_typeof(emap) is distinct from 'object' or
      array(select x from jsonb_object_keys(emap) x order by x collate "C") <> scoring4.arr(va->'valued') then
    raise exception 'separable valuation requires exact original per-effect allocation boundaries';
  end if;
  for efx,emap in select key,value from jsonb_each(va->'effectAllocations') loop
   if jsonb_typeof(emap) is distinct from 'object' or (select count(*) from jsonb_object_keys(emap))>64 then raise exception 'invalid per-effect allocation map';end if;
   for s,v in select key,value from jsonb_each(emap) loop perform scoring4.require_id(to_jsonb(s));perform scoring4.require_minor(v,true);end loop;
   if c->'allocations'<>'{}'::jsonb and scoring4.total(emap) is distinct from scoring4.rule_value(c->'rule',array[efx],scoring4.arr(c->'support'->'reserved')) then
    raise exception 'per-effect amount exceeds or omits independently established amount';
   end if;
  end loop;
  select coalesce(jsonb_object_agg(who,amount),'{}') into recombined from
    (select person.key who,sum(person.value::numeric) amount from jsonb_each(va->'effectAllocations') aa
     cross join lateral jsonb_each_text(aa.value) person group by person.key) t;
  if recombined<>c->'allocations' then raise exception 'per-effect allocations do not match exact aggregate';end if;
 elsif va<>'null'::jsonb and va->'effectAllocations'<>'null'::jsonb then raise exception 'inseparable effect has no inferred allocation';end if;
 if va='null'::jsonb and c->'allocations'<>'{}'::jsonb then raise exception 'unpriced cannot allocate';end if;
 if va<>'null'::jsonb and c->'allocations'<>'{}'::jsonb and scoring4.total(c->'allocations')<>(va->>'minor')::numeric then
   raise exception 'allocations must sum to exact authorized value';
 end if;
end
$$;
create or replace function scoring4.shape(p jsonb) returns void
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare s text; h jsonb; c jsonb;
begin
 if not scoring4.keys(p,array['id','kind','domain','predecessor','scopePredecessors','changes','supportCheckpoint','authorityBasis']) or octet_length(p::text)>393216 then
  raise exception 'invalid transition document';
 end if;
 perform scoring4.require_id(p->'id');perform scoring4.require_id(p->'domain');
 perform scoring4.require_id(p->'predecessor',true);perform scoring4.require_hex(p->'authorityBasis');
 if jsonb_typeof(p->'kind') is distinct from 'string' or p->>'kind' not in ('book','support','reprice','ownership','withdraw','restore-display','expand') then
  raise exception 'invalid transition kind';
 end if;
 if jsonb_typeof(p->'scopePredecessors') is distinct from 'object' or (select count(*) from jsonb_object_keys(p->'scopePredecessors')) not between 1 and 32
    or jsonb_typeof(p->'changes') is distinct from 'array' or jsonb_array_length(p->'changes') not between 1 and 128 then
  raise exception 'invalid affected population size';
 end if;
 if (select count(distinct value->>'work') from jsonb_array_elements(p->'changes'))<>jsonb_array_length(p->'changes') then raise exception 'duplicate or absent work identity';end if;
 for s,h in select key,value from jsonb_each(p->'scopePredecessors') loop
   perform scoring4.require_id(to_jsonb(s)); perform scoring4.require_id(h,true);
 end loop;
 if p->>'kind'='expand' then
  perform scoring4.v5_shape_expansion(p);
  for c in select value from jsonb_array_elements(p->'changes') loop
     perform scoring4.shape_change(c,scoring4.v5_id_list(p->'supportCheckpoint'->'participants',64));
  end loop;
 else
  for c in select value from jsonb_array_elements(p->'changes') loop perform scoring4.shape_change(c);end loop;
 end if;
 if exists(select value->>'scope' from jsonb_array_elements(p->'changes') except select jsonb_object_keys(p->'scopePredecessors'))
  or exists(select jsonb_object_keys(p->'scopePredecessors') except select value->>'scope' from jsonb_array_elements(p->'changes')) then
  raise exception 'scope predecessors must exactly cover changed works';
 end if;
 h:=p->'supportCheckpoint';
 if p->>'kind' in ('book','support','expand') then
  if (p->>'kind'<>'expand' and not scoring4.keys(h,array['cut','predecessor','complete','evidence','coverageByWork'])) or
   jsonb_typeof(h->'complete') is distinct from 'boolean' or jsonb_typeof(h->'coverageByWork') is distinct from 'object' then
   raise exception 'support change requires exact committed population';
  end if;
  perform scoring4.require_hex(h->'cut');perform scoring4.require_hex(h->'predecessor',true);
  perform scoring4.require_hex(h->'evidence');
  if h->'coverageByWork' is distinct from
     (select jsonb_object_agg(value->>'work',value->'support') from jsonb_array_elements(p->'changes')) then
   raise exception 'support checkpoint does not match exact affected coverage';
  end if;
  if not (h->>'complete')::boolean and exists(select from jsonb_array_elements(p->'changes') where value->'support'->'supported'<>'[]'::jsonb) then
   raise exception 'cannot certify affected coverage in incomplete checkpoint';
  end if;
 elsif h<>'null'::jsonb then raise exception 'unrelated transition cannot replace support checkpoint';
 end if;
end
$$;
create or replace function scoring4.apply(p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,scoring4 as $$
declare
 cid text:=p->>'id'; kind text:=p->>'kind'; group_id text:=p->>'domain';
 g scoring4.domains%rowtype; a scoring4.works%rowtype; prior scoring4.commands%rowtype;
 c jsonb; checkpoint jsonb:=p->'supportCheckpoint'; calc jsonb:='[]'; result jsonb;
 s text; w text; atom text; guard bigint; phead text; item record;
 before_alloc jsonb; booked_alloc jsonb; present boolean; next_support text; heads jsonb; before_detail jsonb; next_detail jsonb; economy_reconciled boolean; old_members jsonb; is_new boolean; pending_movements jsonb:='[]';
begin
 perform scoring4.shape(p);
 -- One exact authority/recovery boundary per independently enrolled domain.
 select * into g from scoring4.domains where id=group_id for update;
 if not found then raise exception 'unknown correction domain';end if;
 if current_setting('transaction_isolation') <> 'read committed' then
   raise exception 'writer requires pinned read committed lock-and-recheck isolation';
 end if;
 select * into prior from scoring4.commands where id=cid;
 if found then
  if prior.body<>p then raise exception 'command identity collision';end if;
  return prior.outcome||'{"replay":true}'::jsonb;
 end if;
 if not exists(select from scoring4.authorizations where id=cid and domain=group_id and body=p and active) then raise exception 'no exact active authority';end if;
 if g.head is distinct from p->>'predecessor' then raise exception 'domain predecessor mismatch';end if;
 for s in select jsonb_object_keys(p->'scopePredecessors') order by 1 loop
   select sh.head into phead from scoring4.scopes sh where sh.id=s and sh.domain=group_id;
   if not found then
    if kind<>'expand' or not (checkpoint->'introducedScopes' ? s) then
      raise exception 'scope predecessor mismatch';
    end if;
   elsif phead is distinct from p->'scopePredecessors'->>s then
     raise exception 'scope predecessor mismatch';
   end if;
 end loop;
 next_support:=g.support_head;
 if kind in ('book','support','expand') then
  if g.support_head is distinct from checkpoint->>'predecessor' or checkpoint->>'cut' is not distinct from g.support_head or
    exists(select from scoring4.commands z where z.domain=group_id and z.body->'supportCheckpoint'->>'cut'=checkpoint->>'cut') then
   raise exception 'support predecessor mismatch or reused cut';
  end if;
  next_support:=checkpoint->>'cut';
  if kind='support' and exists(
   select w2.work from scoring4.works w2 where w2.domain=group_id except select value->>'work' from jsonb_array_elements(p->'changes')
  ) then raise exception 'support checkpoint omits enrolled work'; end if;
  if kind='book' and exists(select from scoring4.works w2 where w2.domain=group_id) then
    raise exception 'initial cohort already enrolled; new dependencies need fresh cohort review';
  end if;
 end if;
 if kind='expand' then
  perform scoring4.v5_before_expansion(p);
  select coalesce(jsonb_object_agg(w2.work,jsonb_build_object('head',w2.head,'scope',w2.scope,
         'reserved',w2.current_doc->'support'->'reserved')),'{}') into old_members
     from scoring4.works w2 where w2.domain=group_id;
  insert into scoring4.scopes(id,domain)
    select id,group_id from jsonb_array_elements_text(checkpoint->'introducedScopes') id order by id collate "C";
  insert into scoring4.participants(id)
    select id from jsonb_array_elements_text(checkpoint->'participants') id order by id collate "C";
 end if;
 if kind in ('support','reprice','ownership') then
  perform scoring4.v5_require_link_closure(p);
 end if;
 if kind in ('reprice','ownership') and exists(
    select from scoring4.v5_holds h where h.resolved is null
        and h.work in (select value->>'work' from jsonb_array_elements(p->'changes'))) then
   raise exception 'active independent overlap/priority/dependency hold requires distinct resolution before economic authority';
 end if;
 if kind='reprice' and exists(
  select w2.work from scoring4.works w2 where w2.domain=group_id
    and w2.economic_group in (select value->>'economicGroup' from jsonb_array_elements(p->'changes'))
   except select value->>'work' from jsonb_array_elements(p->'changes')
 ) then raise exception 'incomplete affected entitlement closure';end if;
 -- Permanently reserve exact atoms across independent domains. All hash locks in
 -- deterministic numeric order; collisions only serialize distinct IDs, never join them.
 if kind in ('book','expand') then
  if exists(select 1 from jsonb_array_elements(p->'changes') ch
   cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z
   where kind='book' or not exists(select from scoring4.works we where we.work=ch->>'work')
   group by z having count(*)>1) then raise exception 'duplicate reservation in proposed cohort';end if;
  for guard in select distinct hashtextextended('scoring4-atom:'||z,45011) from jsonb_array_elements(p->'changes') ch
   cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z
   where kind='book' or not exists(select from scoring4.works we where we.work=ch->>'work')
   order by 1 loop perform pg_advisory_xact_lock(guard);end loop;
  if exists(select from jsonb_array_elements(p->'changes') ch
   cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z join scoring4.reservations r on r.atom=z
   where kind='book' or not exists(select from scoring4.works we where we.work=ch->>'work')) then
   raise exception 'canonical effect already reserved';
  end if;
 end if;
 for c in select value from jsonb_array_elements(p->'changes') order by (value->>'scope') collate "C",(value->>'work') collate "C" loop
  s:=c->>'scope';w:=c->>'work';
  select * into a from scoring4.works aq where aq.work=w;
  present:=found;
  if (c->>'workPredecessor') is distinct from a.head or (present and (a.scope<>s or a.domain<>group_id)) then raise exception 'work predecessor mismatch';end if;
  before_alloc:=coalesce(a.current_doc->'allocations','{}');
  booked_alloc:=c->'allocations';
  if kind='book' or (kind='expand' and not present) then
   if present then raise exception 'initial booking requires new exact work';end if;
   if kind='expand' and (c->'valuation'<>'null'::jsonb or booked_alloc<>'{}'::jsonb) then
     raise exception 'new expansion is factual/unpriced and cannot book monetary value';
   end if;
   if c->'valuation'<>'null'::jsonb and not scoring4.arr(c->'valuation'->'valued')<@scoring4.arr(c->'support'->'supported') then
    raise exception 'valuation lacks independently supported exact effect coverage';
   end if;
  else
   if not present then raise exception 'prior work required';end if;
   if c->>'economicGroup'<>a.economic_group or
      c->>'category'<>a.current_doc->>'category' or c->>'policy'<>a.current_doc->>'policy' or
      c->>'comparison'<>a.current_doc->>'comparison' or c->'rule'<>a.current_doc->'rule' or
      c->'support'->'reserved'<>a.current_doc->'support'->'reserved' then
    raise exception 'immutable original lineage or comparison changed';
   end if;
   if kind not in ('support','expand') and (c->'roles'<>a.current_doc->'roles' or c->'routes'<>a.current_doc->'routes' or c->'source'<>a.current_doc->'source' or c->'support'<>a.current_doc->'support') then
     raise exception 'non-support transition cannot substitute factual inputs';
   end if;
   if kind in ('support','expand') and not ((c->'roles') @> (a.current_doc->'roles')) then
     raise exception 'current support cannot silently remove established factual provenance';
   end if;
   if kind not in ('withdraw','restore-display') and c->'visibility'<>a.current_doc->'visibility' then
     raise exception 'accounting or support cannot lift or add withdrawal';
   end if;
   if kind not in ('reprice','ownership') and (booked_alloc<>before_alloc or c->'valuation'<>a.current_doc->'valuation') then
    raise exception 'support and visibility do not authorize economic movement';
   end if;
   if kind in ('reprice','ownership') then
    if c->'valuation'='null'::jsonb or scoring4.total(booked_alloc)<>(c->'valuation'->>'minor')::numeric or
      not scoring4.arr(c->'valuation'->'valued')<@scoring4.arr(c->'support'->'supported') or
      c->'support'->'unresolved'<>'[]'::jsonb then
     raise exception 'valuation or allocation lacks complete independently supported effect coverage';
    end if;
    if kind='ownership' and not a.economic_valid then raise exception 'ownership-only action cannot reaffirm a materially interrupted entitlement';end if;
    if kind='ownership' and (((c->'valuation')-'effectAllocations')<>((a.current_doc->'valuation')-'effectAllocations') or scoring4.total(booked_alloc)<>scoring4.total(before_alloc)) then
     raise exception 'ownership-only correction must conserve actual journal value';
    end if;
   end if;
   if kind='withdraw' and (c->>'visibility'<>'false' or a.current_doc->>'visibility'<>'true') then raise exception 'not an actual visibility withdrawal';end if;
   if kind='restore-display' and (c->>'visibility'<>'true' or a.current_doc->>'visibility'<>'false' or c->'support'->'supported'='[]'::jsonb
       or c->'support'->'unresolved'<>'[]'::jsonb) then raise exception 'display restoration lacks current independent support';end if;
  end if;
  calc:=calc||jsonb_build_array(jsonb_build_object('scope',s,'work',w,'prior',a.head,'actualBeforeMinor',scoring4.total(before_alloc),
    'effectiveMinor',scoring4.total(booked_alloc),'movement',before_alloc<>booked_alloc or
      coalesce(a.current_doc->'valuation'->'effectAllocations','null')<>coalesce(c->'valuation'->'effectAllocations','null'),'coverage',c->'support'));
 end loop;
 result:=jsonb_build_object('status','committed','replay',false,'domain',group_id,'head',cid,'seq',g.seq+1,'posting',false,'works',calc);
 insert into scoring4.commands values(cid,group_id,g.seq+1,p,result);
 for c in select value from jsonb_array_elements(p->'changes') order by (value->>'scope') collate "C",(value->>'work') collate "C" loop
   s:=c->>'scope';w:=c->>'work';
   select aq.current_doc->'allocations',aq.current_doc->'valuation'->'effectAllocations',aq.economic_valid
      into before_alloc,before_detail,economy_reconciled from scoring4.works aq where aq.work=w;
   is_new:=not found;
   before_alloc:=coalesce(before_alloc,'{}');
   booked_alloc:=c->'allocations';
   if kind in ('book','reprice') or (kind='expand' and is_new) then
    economy_reconciled := c->'valuation'<>'null'::jsonb and
         scoring4.arr(c->'valuation'->'valued')<@scoring4.arr(c->'support'->'supported') and
         c->'support'->'unresolved'='[]'::jsonb;
   elsif kind in ('support','expand') and (not (scoring4.arr(c->'valuation'->'valued')<@scoring4.arr(c->'support'->'supported'))
       or c->'support'->'unresolved'<>'[]'::jsonb) then
    -- Lose standing authority on a material support break. New support alone
    -- is not a new allocation approval, even with exact endpoint equality.
    economy_reconciled:=false;
   end if;
   if kind='book' or (kind='expand' and is_new) then
    insert into scoring4.works values(w,s,group_id,c->>'economicGroup',cid,cid,c,c,economy_reconciled);
    insert into scoring4.reservations(atom,scope,work,first_cmd) select z,s,w,cid from jsonb_array_elements_text(c->'support'->'reserved') z;
   else
    update scoring4.works aq set head=cid,current_doc=c,economic_valid=economy_reconciled where aq.work=w;
   end if;
   if c->'rule'->>'kind'='separable' then
    next_detail:=c->'valuation'->'effectAllocations';
    for item in
     with previous as (select key atom_id,value j from jsonb_each(case when jsonb_typeof(before_detail)='object' then before_detail else '{}'::jsonb end)),
       successor as (select key atom_id,value j from jsonb_each(case when jsonb_typeof(next_detail)='object' then next_detail else '{}'::jsonb end)),
       changed as (select atom_id,coalesce(o.j,'{}') oj,coalesce(n.j,'{}') nj
         from previous o full join successor n using(atom_id) where coalesce(o.j,'{}')<>coalesce(n.j,'{}'))
     select * from (
       select atom_id, d.key person,-d.value::bigint amount,1 phase from changed cross join lateral jsonb_each_text(oj) d
       union all select atom_id, d.key,d.value::bigint,2 from changed cross join lateral jsonb_each_text(nj) d
     ) q order by phase,atom_id collate "C",person collate "C"
    loop
     pending_movements:=pending_movements||jsonb_build_array(jsonb_build_array(item.phase,s,w,item.person,item.amount,item.atom_id));
    end loop;
   elsif before_alloc<>booked_alloc then
    -- Bundled entitlement: reverse exact effective people/amounts, never spread over atoms.
    for item in select * from (select key person,-value::bigint amount,1 phase from jsonb_each_text(before_alloc)
       union all select key,value::bigint,2 from jsonb_each_text(booked_alloc)) q order by phase,person collate "C" loop
     pending_movements:=pending_movements||jsonb_build_array(jsonb_build_array(item.phase,s,w,item.person,item.amount,null));
    end loop;
   end if;
   insert into scoring4.dirty values(w) on conflict do nothing;
   update scoring4.scopes sh set head=cid where sh.id=s;
 end loop;
 -- All negative legs across the multi-work population precede all replacements.
 -- Actual persistence is one ACID command; no negative intermediate is served.
 insert into scoring4.movements(command,leg,scope,work,participant,minor,atom)
 select cid,row_number() over(order by (z->>0)::int,(z->>1) collate "C",(z->>2) collate "C",
              (z->>5) collate "C" nulls first,(z->>3) collate "C"),z->>1,z->>2,z->>3,(z->>4)::bigint,z->>5
 from jsonb_array_elements(pending_movements) z;
 if kind='expand' then perform scoring4.v5_after_expansion(p,old_members);end if;
 update scoring4.domains d set head=cid,seq=g.seq+1,support_head=next_support where d.id=group_id;
 return result;
end
$$;
create or replace function scoring4.person_record(raw jsonb,person_id text) returns jsonb
language sql immutable set search_path=pg_catalog,scoring4 as $$
 select scoring4.v5_person_effects(case when person_id is null then raw else
   raw || jsonb_build_object(
    'contributors',coalesce((select jsonb_agg(x) from jsonb_array_elements(raw->'contributors') x where x->>'participant'=person_id),'[]'),
    'movementHistory',coalesce((select jsonb_agg(x) from jsonb_array_elements(raw->'movementHistory') x where x->>'participant'=person_id),'[]'),
    'economic',(raw->'economic') || jsonb_build_object(
      'historical',case when raw->'economic'->'historical' ? person_id then jsonb_build_object(person_id,raw->'economic'->'historical'->person_id) else '{}'::jsonb end,
      'actual',case when raw->'economic'->'actual' ? person_id then jsonb_build_object(person_id,raw->'economic'->'actual'->person_id) else '{}'::jsonb end,
      'authorizedCurrent',case when raw->'economic'->'authorizedCurrent'='null'::jsonb then null
            when raw->'economic'->'authorizedCurrent' ? person_id then jsonb_build_object(person_id,raw->'economic'->'authorizedCurrent'->person_id) else '{}'::jsonb end)
   ) end,person_id);
$$;
commit;
