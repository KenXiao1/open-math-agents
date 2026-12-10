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
