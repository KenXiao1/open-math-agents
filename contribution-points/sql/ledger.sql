-- Fictional V4 successor. Install only in the owned, isolated qualification database.
-- No calls into any native awarding, priority resolver or publication functions.
begin;
create role scoring4_storage nologin noinherit;
create schema scoring4 authorization scoring4_storage;
revoke all on schema scoring4 from public;
grant usage on schema scoring4 to l3_setup,l3_qualification,l3_authority,l3_writer,l3_projection,l3_reader;
set local role scoring4_storage;
alter default privileges revoke execute on functions from public;

create table scoring4.domains (
 id text primary key check (id ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$'),
 head text, support_head text,
 seq bigint not null default 0,
 projected_seq bigint not null default 0 check(projected_seq between 0 and seq)
);
create table scoring4.scopes (
 id text primary key check (id ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$'),
 domain text not null references scoring4.domains,
 head text, unique (domain,id)
);
create table scoring4.participants (
 id text primary key check (id ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$')
);
create table scoring4.singleton (
 id integer primary key check(id=1), key_hex text not null check (key_hex ~ '^[0-9a-f]{64}$')
);
create table scoring4.qualifications (id text primary key, domain text not null references scoring4.domains, body jsonb not null);
create table scoring4.authorizations (
 id text primary key references scoring4.qualifications, domain text not null references scoring4.domains,
 body jsonb not null, active boolean not null default true
);
create table scoring4.revocations (id text primary key references scoring4.authorizations);
create table scoring4.commands (
 id text primary key, domain text not null references scoring4.domains, seq bigint not null,
 body jsonb not null, outcome jsonb not null, unique(domain,seq)
);
create table scoring4.works (
 work text primary key, scope text not null, domain text not null, economic_group text not null,
 original text not null references scoring4.commands, head text not null references scoring4.commands,
 current_doc jsonb not null, original_doc jsonb not null, economic_valid boolean not null,
 foreign key(domain,scope) references scoring4.scopes(domain,id), unique(scope,work)
);
create index work_domain_econ on scoring4.works(domain,economic_group,work);
create table scoring4.reservations (
 atom text primary key, scope text not null, work text not null,
 first_cmd text not null references scoring4.commands, foreign key(scope,work) references scoring4.works(scope,work)
);
create table scoring4.movements (
 command text not null references scoring4.commands, leg integer not null,
 scope text not null, work text not null, participant text not null references scoring4.participants,
 minor bigint not null check (minor <> 0), atom text references scoring4.reservations(atom), primary key(command,leg),
 foreign key(scope,work) references scoring4.works(scope,work)
);
create index active_reconciliation on scoring4.movements(scope,work,participant);
create index reservation_work on scoring4.reservations(scope,work,atom);
create table scoring4.dirty (work text primary key references scoring4.works);
create table scoring4.projected (
 domain text not null references scoring4.domains, scope text not null, work text primary key,
 doc jsonb not null, foreign key(scope,work) references scoring4.works(scope,work)
);
create index current_domain_scope on scoring4.projected(domain,scope,work);
create index current_domain on scoring4.projected(domain,work);
create table scoring4.members (
 domain text not null references scoring4.domains, scope text not null,
 participant text not null references scoring4.participants, work text not null references scoring4.projected on delete cascade,
 primary key(domain,participant,work)
);
create index current_scoped_member on scoring4.members(domain,scope,participant,work);
create table scoring4.publication_events (
 domain text not null references scoring4.domains, seq bigint not null,
 head text not null references scoring4.commands, scope_heads jsonb not null, primary key(domain,seq)
);

create function scoring4.new_domain(x text) returns boolean
language sql security definer set search_path=pg_catalog,scoring4 as $$
 insert into scoring4.domains(id) values(x) returning true;
$$;
create function scoring4.new_scope(x text,g text) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoring4 as $$
begin
 perform 1 from scoring4.domains where id=g and seq=0 for update;
 if not found then raise exception 'cannot alter enrolled scope population after first transition'; end if;
 insert into scoring4.scopes(id,domain) values(x,g);
 return true;
end
$$;
create function scoring4.new_participant(x text) returns boolean
language sql security definer set search_path=pg_catalog,scoring4 as $$
 insert into scoring4.participants values(x) on conflict do nothing returning true;
$$;
create function scoring4.configure_cursor(x text) returns boolean
language sql security definer set search_path=pg_catalog,scoring4 as $$
 insert into scoring4.singleton values(1,x) returning true;
$$;
create function scoring4.arr(j jsonb) returns text[]
language sql immutable set search_path=pg_catalog,scoring4 as $$
 select array(select f #>> '{}' from jsonb_array_elements(j) f order by (f #>> '{}') collate "C");
$$;
create function scoring4.total(j jsonb) returns numeric
language sql immutable set search_path=pg_catalog,scoring4 as $$
 select coalesce(sum(value::numeric),0) from jsonb_each_text(j);
$$;
create function scoring4.keys(j jsonb, expect text[]) returns boolean
language sql immutable set search_path=pg_catalog,scoring4 as $$
 select case when jsonb_typeof(j)='object' then j ?& expect and (select count(*) from jsonb_object_keys(j))=cardinality(expect) else false end;
$$;
create function scoring4.require_id(j jsonb, nullable boolean default false) returns void
language plpgsql immutable set search_path=pg_catalog,scoring4 as $$
begin
 if nullable and j='null'::jsonb then return; end if;
 if jsonb_typeof(j) is distinct from 'string' or not ((j#>>'{}') ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$') then
  raise exception 'invalid fictional identity';
 end if;
end
$$;
create function scoring4.require_hex(j jsonb, nullable boolean default false) returns void
language plpgsql immutable set search_path=pg_catalog,scoring4 as $$
begin
 if nullable and j='null'::jsonb then return; end if;
 if jsonb_typeof(j) is distinct from 'string' or not ((j#>>'{}') ~ '^[0-9a-f]{64}$') then
  raise exception 'invalid evidence seal';
 end if;
end
$$;
create function scoring4.require_set(j jsonb, max_items int default 128) returns void
language plpgsql immutable set search_path=pg_catalog,scoring4 as $$
declare x jsonb;
begin
 if jsonb_typeof(j) is distinct from 'array' or jsonb_array_length(j)>max_items
    or (select count(distinct value) from jsonb_array_elements(j))<>jsonb_array_length(j)
    or to_jsonb(scoring4.arr(j))<>j then raise exception 'invalid ordered effect set';end if;
 for x in select value from jsonb_array_elements(j) loop perform scoring4.require_hex(x); end loop;
end
$$;
create function scoring4.coverage(su jsonb) returns void
language plpgsql immutable set search_path=pg_catalog,scoring4 as $$
declare sa text[]; ua text[]; pa text[]; ra text[];
begin
 if not scoring4.keys(su,array['reserved','supported','unsupported','unresolved','coverage_digest']) then raise exception 'invalid coverage keys';end if;
 perform scoring4.require_set(su->'reserved');
 perform scoring4.require_set(su->'supported');
 perform scoring4.require_set(su->'unsupported');
 perform scoring4.require_set(su->'unresolved');
 perform scoring4.require_hex(su->'coverage_digest');
 sa:=scoring4.arr(su->'supported');ua:=scoring4.arr(su->'unsupported');pa:=scoring4.arr(su->'unresolved');ra:=scoring4.arr(su->'reserved');
 if cardinality(ra)=0 or (sa&&ua) or (sa&&pa) or (ua&&pa) or not (ra @> (sa||ua||pa) and ra <@ (sa||ua||pa)) then
  raise exception 'coverage must exactly partition original reservations';
 end if;
end
$$;
create function scoring4.require_minor(j jsonb, positive boolean default false) returns void
language plpgsql immutable set search_path=pg_catalog,scoring4 as $$
begin
 if jsonb_typeof(j) is distinct from 'number' or not (j::text ~ case when positive then '^[1-9][0-9]{0,11}$' else '^(0|[1-9][0-9]{0,11})$' end) then
  raise exception 'invalid fictional minor units';
 end if;
end
$$;
create function scoring4.rule_value(p_rule jsonb,p_target text[],p_reserved text[]) returns numeric
language plpgsql immutable set search_path=pg_catalog,scoring4 as $$
declare a jsonb; names jsonb[]:='{}'; fx text[]; seen_atoms text[]:='{}'; acc numeric:=0; match numeric:=null;
begin
 if not scoring4.keys(p_rule,array['kind','currency','evidence','entries']) or
   p_rule->>'kind' not in ('separable','exact-set','sealed-endpoint') or p_rule->>'currency' <> 'fictional-minor-v1' or
   jsonb_typeof(p_rule->'entries') is distinct from 'array' or jsonb_array_length(p_rule->'entries') not between 1 and 128 then
  raise exception 'invalid pinned value rule';
 end if;
 perform scoring4.require_hex(p_rule->'evidence');
 for a in select value from jsonb_array_elements(p_rule->'entries') loop
  if not scoring4.keys(a,array['atoms','minor']) then raise exception 'invalid valuation entry'; end if;
  perform scoring4.require_set(a->'atoms');
  perform scoring4.require_minor(a->'minor');
  fx:=scoring4.arr(a->'atoms');
  if a->'atoms'=any(names) or not fx<@p_reserved then raise exception 'value rule has duplicate or out of scope effect set'; end if;
  names:=array_append(names,a->'atoms');
  if p_rule->>'kind'='separable' then
   if cardinality(fx)<>1 then raise exception 'independent valuations must be singleton';end if;
   seen_atoms:=seen_atoms||fx;
   if fx<@p_target then acc:=acc+(a->>'minor')::numeric; end if;
  else
   if cardinality(fx)=0 and a->>'minor'<>'0' then raise exception 'empty baseline must have zero increment';end if;
   if p_rule->>'kind'='sealed-endpoint' and fx<>'{}'::text[] and fx<>p_reserved then raise exception 'sealed imported endpoint cannot infer residual values';end if;
   if fx=p_target then match:=(a->>'minor')::numeric;end if;
  end if;
 end loop;
 if p_rule->>'kind'='separable' then
  if not (p_reserved<@seen_atoms and seen_atoms<@p_reserved) then raise exception 'no original complete separability evidence';end if;
  return acc;
 end if;
 if not '[]'::jsonb=any(names) then raise exception 'zero endpoint is not sealed';end if;
 return match;
end
$$;
create function scoring4.shape_change(c jsonb) returns void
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
    ('author','earlier-author','formalizer','researcher','adapter','reviewer','verifier','integrator','submitter','observer') then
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
create function scoring4.shape(p jsonb) returns void
language plpgsql set search_path=pg_catalog,scoring4 as $$
declare s text; h jsonb; c jsonb;
begin
 if not scoring4.keys(p,array['id','kind','domain','predecessor','scopePredecessors','changes','supportCheckpoint','authorityBasis']) or octet_length(p::text)>393216 then
  raise exception 'invalid transition document';
 end if;
 perform scoring4.require_id(p->'id');perform scoring4.require_id(p->'domain');
 perform scoring4.require_id(p->'predecessor',true);perform scoring4.require_hex(p->'authorityBasis');
 if jsonb_typeof(p->'kind') is distinct from 'string' or p->>'kind' not in ('book','support','reprice','ownership','withdraw','restore-display') then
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
 for c in select value from jsonb_array_elements(p->'changes') loop perform scoring4.shape_change(c); end loop;
 if exists(select value->>'scope' from jsonb_array_elements(p->'changes') except select jsonb_object_keys(p->'scopePredecessors'))
  or exists(select jsonb_object_keys(p->'scopePredecessors') except select value->>'scope' from jsonb_array_elements(p->'changes')) then
  raise exception 'scope predecessors must exactly cover changed works';
 end if;
 h:=p->'supportCheckpoint';
 if p->>'kind' in ('book','support') then
  if not scoring4.keys(h,array['cut','predecessor','complete','evidence','coverageByWork']) or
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
create function scoring4.qualify(p jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoring4 as $$
declare n int;
begin
 perform scoring4.shape(p);
 insert into scoring4.qualifications values(p->>'id',p->>'domain',p) on conflict do nothing;
 get diagnostics n = row_count;
 if n=0 and not exists(select from scoring4.qualifications where id=p->>'id' and body=p) then raise exception 'qualification identity collision';end if;
 return n=1;
end
$$;
create function scoring4.approve(p jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoring4 as $$
declare n int;
begin
 if not exists(select from scoring4.qualifications where id=p->>'id' and body=p) then raise exception 'no exact independent qualification';end if;
 insert into scoring4.authorizations (id,domain,body) values(p->>'id',p->>'domain',p) on conflict do nothing;
 get diagnostics n = row_count;
 return n=1;
end
$$;
create function scoring4.revoke(p_id text) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoring4 as $$
begin
 perform 1 from scoring4.domains d join scoring4.authorizations a on a.domain=d.id where a.id=p_id for update of d;
 if not found then return false; end if;
 update scoring4.authorizations set active=false where id=p_id and active;
 if not found then return false; end if;
 insert into scoring4.revocations values(p_id);
 return true;
end
$$;
create function scoring4.apply(p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,scoring4 as $$
declare
 cid text:=p->>'id'; kind text:=p->>'kind'; group_id text:=p->>'domain';
 g scoring4.domains%rowtype; a scoring4.works%rowtype; prior scoring4.commands%rowtype;
 c jsonb; checkpoint jsonb:=p->'supportCheckpoint'; calc jsonb:='[]'; result jsonb;
 s text; w text; atom text; guard bigint; phead text; item record;
 before_alloc jsonb; booked_alloc jsonb; present boolean; next_support text; heads jsonb; before_detail jsonb; next_detail jsonb; economy_reconciled boolean; pending_movements jsonb:='[]';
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
   if not found or phead is distinct from p->'scopePredecessors'->>s then raise exception 'scope predecessor mismatch';end if;
 end loop;
 next_support:=g.support_head;
 if kind in ('book','support') then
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
 if kind='reprice' and exists(
  select w2.work from scoring4.works w2 where w2.domain=group_id
    and w2.economic_group in (select value->>'economicGroup' from jsonb_array_elements(p->'changes'))
   except select value->>'work' from jsonb_array_elements(p->'changes')
 ) then raise exception 'incomplete affected entitlement closure';end if;
 -- Permanently reserve exact atoms across independent domains. All hash locks in
 -- deterministic numeric order; collisions only serialize distinct IDs, never join them.
 if kind='book' then
  if exists(select 1 from jsonb_array_elements(p->'changes') ch
   cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z group by z having count(*)>1) then raise exception 'duplicate reservation in proposed cohort';end if;
  for guard in select distinct hashtextextended('scoring4-atom:'||z,45011) from jsonb_array_elements(p->'changes') ch
   cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z order by 1 loop perform pg_advisory_xact_lock(guard);end loop;
  if exists(select from jsonb_array_elements(p->'changes') ch
   cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z join scoring4.reservations r on r.atom=z) then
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
  if kind='book' then
   if present then raise exception 'initial booking requires new exact work';end if;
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
   if kind<>'support' and (c->'roles'<>a.current_doc->'roles' or c->'routes'<>a.current_doc->'routes' or c->'source'<>a.current_doc->'source' or c->'support'<>a.current_doc->'support') then
     raise exception 'non-support transition cannot substitute factual inputs';
   end if;
   if kind='support' and not ((c->'roles') @> (a.current_doc->'roles')) then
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
   before_alloc:=coalesce(before_alloc,'{}');
   booked_alloc:=c->'allocations';
   if kind in ('book','reprice') then
    economy_reconciled := c->'valuation'<>'null'::jsonb and
         scoring4.arr(c->'valuation'->'valued')<@scoring4.arr(c->'support'->'supported') and
         c->'support'->'unresolved'='[]'::jsonb;
   elsif kind='support' and (not (scoring4.arr(c->'valuation'->'valued')<@scoring4.arr(c->'support'->'supported'))
       or c->'support'->'unresolved'<>'[]'::jsonb) then
    -- Lose standing authority on a material support break. New support alone
    -- is not a new allocation approval, even with exact endpoint equality.
    economy_reconciled:=false;
   end if;
   if kind='book' then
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
 update scoring4.domains d set head=cid,seq=g.seq+1,support_head=next_support where d.id=group_id;
 return result;
end
$$;
create table scoring4.publication_grants (
 domain text not null references scoring4.domains, seq bigint not null,
 head text not null references scoring4.commands, scope_heads jsonb not null, primary key(domain,seq)
);
create function scoring4.scope_heads(group_id text) returns jsonb
language sql stable set search_path=pg_catalog,scoring4 as $$
 select coalesce(jsonb_object_agg(id,head),'{}') from scoring4.scopes where domain=group_id;
$$;
create function scoring4.authorize_publication(group_id text,p_head text,p_heads jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoring4 as $$
declare g scoring4.domains%rowtype;
begin
 select * into g from scoring4.domains where id=group_id for update;
 if not found or p_head is null or p_head is distinct from g.head or p_heads is distinct from scoring4.scope_heads(group_id) then
  raise exception 'publication authority requires exact whole cohort cut';
 end if;
 insert into scoring4.publication_grants values(group_id,g.seq,p_head,p_heads) on conflict do nothing;
 return found;
end
$$;
create function scoring4.project(group_id text,p_head text,p_heads jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,scoring4 as $$
declare g scoring4.domains%rowtype; a scoring4.works%rowtype; j jsonb; e jsonb; su jsonb; va jsonb; journal jsonb;
 cur boolean; priced boolean; c jsonb; supported text; value_before jsonb; value_now jsonb; movement_json jsonb; count_done integer:=0;
begin
 select * into g from scoring4.domains where id=group_id for update;
 if not found or p_head is null or p_head is distinct from g.head or p_heads is distinct from scoring4.scope_heads(group_id)
   or not exists(select from scoring4.publication_grants pg where pg.domain=group_id and pg.seq=g.seq and pg.head=p_head and pg.scope_heads=p_heads) then
  raise exception 'no exact current publication authority for whole cohort';
 end if;
 if g.seq=g.projected_seq then return jsonb_build_object('status','current','head',g.head,'seq',g.seq,'works',0,'posting',false);end if;
 for a in select w.* from scoring4.dirty t join scoring4.works w using(work) where w.domain=group_id order by w.work collate "C" loop
  c:=a.current_doc; su:=c->'support';va:=c->'valuation';
  select coalesce(jsonb_object_agg(participant,to_jsonb(amount::text)),'{}') into j from
   (select m.participant,sum(m.minor) amount from scoring4.movements m where m.scope=a.scope and m.work=a.work group by m.participant having sum(m.minor)<>0) amounts;
  if j is distinct from (select coalesce(jsonb_object_agg(key,to_jsonb(value)),'{}') from jsonb_each_text(c->'allocations')) then
    raise exception 'committed movements and effective record do not reconcile';
  end if;
  if scoring4.arr(su->'reserved') is distinct from
     array(select r.atom from scoring4.reservations r where r.scope=a.scope and r.work=a.work order by r.atom collate "C") then
    raise exception 'original reservation set does not reconcile';
  end if;
  delete from scoring4.projected p where p.work=a.work;
  if c->>'visibility'='true' then
   supported:=case when su->'unresolved'<>'[]'::jsonb then 'unresolved'
            when su->'supported'='[]'::jsonb then 'unsupported'
            when su->'supported'=su->'reserved' then 'supported' else 'partial' end;
   priced:=a.economic_valid and va<>'null'::jsonb and va->'valued'=su->'supported' and su->'unresolved'='[]'::jsonb;
   cur:=priced and scoring4.total(c->'allocations')=(va->>'minor')::numeric;
   select coalesce(jsonb_agg(jsonb_build_object('action',h.body->>'kind','command',h.id,'watermark',h.seq) order by h.seq),'[]') into journal from
     (select z.* from scoring4.commands z where z.domain=group_id and exists(select from jsonb_array_elements(z.body->'changes') x where x->>'work'=a.work)
       order by z.seq desc limit 64) h;
   select coalesce(jsonb_object_agg(key,to_jsonb(value)),'{}') into e from jsonb_each_text(a.original_doc->'allocations');
   value_before:=a.original_doc->'valuation';
   value_now:=c->'valuation';
   select coalesce(jsonb_agg(jsonb_build_object('command',r.command,'participant',r.participant,
       'atom',r.atom,'minor',r.minor::text) order by r.seq,r.leg),'[]') into movement_json from
    (select m.*,z.seq from scoring4.movements m join scoring4.commands z on z.id=m.command where m.work=a.work and m.scope=a.scope
       order by z.seq desc,m.leg desc limit 256) r;

   insert into scoring4.projected values(group_id,a.scope,a.work,jsonb_build_object('work',a.work,'scope',a.scope,'category',c->>'category',
     'head',a.head,'originalCommand',a.original,'support',su,'source',c->>'source',
     'mathematicalSupport',supported,'recognitionStatus',case when su->'supported'<>'[]'::jsonb then 'recognized-supported-effects' else 'not-currently-recognized' end,
     'valuationStatus',case when va='null'::jsonb then 'unpriced' when priced then 'priced-in-fixture' else 'counterfactual-held' end,
     'allocationStatus',case when cur then 'authorized-fictional' when j<>'{}'::jsonb then 'current-allocation-held' else 'unresolved' end,
     'reaffirmationRequired',not a.economic_valid and va<>'null'::jsonb,'accountingStatus',case when cur and j<>'{}'::jsonb then 'effective-fictional' when cur then 'reconciled-zero' else 'historical-journal-preserved' end,
     'publicationStatus','current-authorized-fictional','economic',jsonb_build_object('historical',e,'actual',j,
       'authorizedCurrent',case when cur then j else null end, 'valued',case when va='null'::jsonb then null else va->'valued' end,
       'regime',c->'rule'->>'kind','policy',c->>'policy','comparison',c->>'comparison'),
     'contributors',c->'roles','routes',c->'routes','journal',journal,'journalWindow',64,'movementHistory',movement_json,'movementWindow',256,
     'calculation',case when value_before<>'null'::jsonb and value_now<>'null'::jsonb then
      jsonb_build_object('unit','fictional-minor-v1','before',jsonb_build_object('n',value_before->>'minor','d','1'),
       'after',jsonb_build_object('n',value_now->>'minor','d','1'),
       'delta',jsonb_build_object('n',((value_now->>'minor')::numeric-(value_before->>'minor')::numeric)::text,'d','1'))
      else null end, 'officialPoints',null,'posting',false));
   insert into scoring4.members
   select group_id,a.scope,who,a.work from
     (select x->>'participant' who from jsonb_array_elements(c->'roles') x
       union select m.participant from scoring4.movements m where m.scope=a.scope and m.work=a.work and m.minor>0) au;
  end if;
  count_done:=count_done+1;
 end loop;
 delete from scoring4.dirty t using scoring4.works a2 where t.work=a2.work and a2.domain=group_id;
 insert into scoring4.publication_events values(group_id,g.seq,p_head,p_heads);
 update scoring4.domains set projected_seq=g.seq where id=group_id;
 return jsonb_build_object('status','current','head',g.head,'seq',g.seq,'works',count_done,'posting',false);
end
$$;
-- Fixed-size inner digest and a distinct outside domain protect the full JSON
-- cursor context; the independent runtime password is never used as a key.
create function scoring4.cursor_mac(x jsonb) returns text
language sql stable set search_path=pg_catalog,scoring4 as $$
 select encode(sha256(convert_to('fixture-v4-outer', 'UTF8')||decode(key_hex,'hex')||
   sha256(convert_to('fixture-v4-inner:'||x::text,'UTF8')||decode(key_hex,'hex'))),'hex')
 from scoring4.singleton where id=1;
$$;
create function scoring4.person_record(raw jsonb,person_id text) returns jsonb
language sql immutable set search_path=pg_catalog,scoring4 as $$
 select case when person_id is null then raw else
   raw || jsonb_build_object(
    'contributors',coalesce((select jsonb_agg(x) from jsonb_array_elements(raw->'contributors') x where x->>'participant'=person_id),'[]'),
    'movementHistory',coalesce((select jsonb_agg(x) from jsonb_array_elements(raw->'movementHistory') x where x->>'participant'=person_id),'[]'),
    'economic',(raw->'economic') || jsonb_build_object(
      'historical',case when raw->'economic'->'historical' ? person_id then jsonb_build_object(person_id,raw->'economic'->'historical'->person_id) else '{}'::jsonb end,
      'actual',case when raw->'economic'->'actual' ? person_id then jsonb_build_object(person_id,raw->'economic'->'actual'->person_id) else '{}'::jsonb end,
      'authorizedCurrent',case when raw->'economic'->'authorizedCurrent'='null'::jsonb then null
            when raw->'economic'->'authorizedCurrent' ? person_id then jsonb_build_object(person_id,raw->'economic'->'authorizedCurrent'->person_id) else '{}'::jsonb end)
   ) end;
$$;
create function scoring4.complete_index(group_id text) returns boolean
language sql stable set search_path=pg_catalog,scoring4 as $$
 with source_rows as (select w.work,w.scope,w.current_doc from scoring4.works w where w.domain=group_id and w.current_doc->>'visibility'='true'),
    rows_certified as (select w.work,w.scope from scoring4.projected w where w.domain=group_id),
    expected as (
     select w.work,w.scope,r->>'participant' person from source_rows w cross join lateral jsonb_array_elements(w.current_doc->'roles') r
     union select w.work,w.scope,m.participant from source_rows w join scoring4.movements m using(scope,work) where m.minor>0
    ),
    indexed as (select work,scope,participant from scoring4.members where domain=group_id)
 select not exists(select work,scope from source_rows except select * from rows_certified)
    and not exists(select * from rows_certified except select work,scope from source_rows)
    and not exists(select * from expected except select * from indexed)
    and not exists(select * from indexed except select * from expected);
$$;
create function scoring4.history(group_id text, scope_id text, person_id text, actor_id text, page_n int, page_cursor jsonb, work_id text) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,scoring4 as $$
declare
 g scoring4.domains%rowtype; state text; expected jsonb; pctx jsonb; after_work text;
 page jsonb:='[]'; next_cursor jsonb; last_work text; next_page boolean;
begin
 select * into g from scoring4.domains where id=group_id;
 if not found or (scope_id is not null and not exists(select from scoring4.scopes h where h.id=scope_id and h.domain=group_id)) then
   state:='scope-unavailable';
 elsif page_n not between 1 and 32 or page_n is null or actor_id is null or not (actor_id ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$') or (work_id is not null and (not (work_id ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$') or page_cursor is not null)) then state:='invalid-request';
 elsif person_id is not null and not exists(select from scoring4.participants p where p.id=person_id) then state:='identity-unresolved';
 elsif g.seq<>g.projected_seq or g.head is null then state:='projection-lag';
 elsif not scoring4.complete_index(group_id) then state:='index-incomplete';
 else
  expected:=jsonb_build_object('v',4,'domain',group_id,'scope',scope_id,'person',person_id,'actor',actor_id,'pageN',page_n,'head',g.head,'seq',g.seq);
  state:='current';
  if page_cursor is not null then
   pctx:=page_cursor->'context';
   if not scoring4.keys(page_cursor,array['context','seal']) or
      not scoring4.keys(pctx,array['v','domain','scope','person','actor','pageN','head','seq','after']) or
      jsonb_typeof(pctx->'after') is distinct from 'string' or not ((pctx->>'after') ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$') or
      (pctx-'head'-'seq'-'after') is distinct from (expected-'head'-'seq') or
      (page_cursor->>'seal') is distinct from scoring4.cursor_mac(pctx) then state:='invalid-cursor';
   elsif (pctx-'after')<>expected then state:='stale-cursor';
   else after_work:=pctx->>'after';
   end if;
  end if;
  if state='current' then
   select coalesce(jsonb_agg(scoring4.person_record(p.doc,person_id) order by p.work collate "C") filter(where p.i<=page_n),'[]'),
    max(p.work collate "C") filter(where p.i<=page_n),count(*)>page_n into page,last_work,next_page from (
      select y.*,row_number() over(order by y.work collate "C") i from (
       select k.work,k.doc from scoring4.projected k where k.domain=group_id and (scope_id is null or k.scope=scope_id) and (work_id is null or k.work=work_id)
        and (after_work is null or k.work collate "C" > after_work collate "C") and
        (person_id is null or exists(select from scoring4.members m where m.domain=group_id and m.participant=person_id and m.work=k.work))
        order by k.work collate "C" limit page_n+1
      ) y
    ) p;
   if work_id is not null and page='[]'::jsonb then state:='record-not-available';end if;
   if next_page then
    pctx:=expected||jsonb_build_object('after',last_work);
    next_cursor:=jsonb_build_object('context',pctx,'seal',scoring4.cursor_mac(pctx));
    if next_cursor->>'seal' is null then raise exception 'cursor authority not configured'; end if;
   end if;
  end if;
 end if;
 return jsonb_build_object('status',state,'records',page,'cursor',next_cursor,'identity',person_id,'scope',scope_id,'domain',group_id,
   'work',work_id,'accountingWatermark',g.seq,'projectionWatermark',g.projected_seq,
   'publicationCut',case when state='current' then g.head else null end,'officialPoints',null,'posting',false);
end
$$;

reset role;
grant execute on function scoring4.new_domain(text),scoring4.new_scope(text,text),scoring4.new_participant(text),scoring4.configure_cursor(text) to l3_setup;
grant execute on function scoring4.qualify(jsonb) to l3_qualification;
grant execute on function scoring4.approve(jsonb),scoring4.revoke(text),scoring4.authorize_publication(text,text,jsonb) to l3_authority;
grant execute on function scoring4.apply(jsonb) to l3_writer;
grant execute on function scoring4.project(text,text,jsonb) to l3_projection;
grant execute on function scoring4.history(text,text,text,text,int,jsonb,text) to l3_reader;
commit;
