-- Private disposable recognition catalog. Recognition review and economic review are distinct.
begin;
create role recognition_storage nologin noinherit;
create role recognition_reader nologin noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
create schema recognition_read authorization recognition_storage;
revoke all on schema recognition_read from public;
grant usage on schema recognition_read to l3_setup,l3_qualification,l3_authority,recognition_reader,scoringbridge_domain_owner;
grant usage on schema scoringbridge to recognition_storage;
grant select on scoringbridge.domains,scoringbridge.qualifications,scoringbridge.events to recognition_storage;
grant execute on function scoringbridge.current(text) to recognition_storage;
grant connect on database portable_fiction_only to recognition_reader;
grant usage on schema scoringrc to recognition_storage;
grant select on scoringrc.people,scoringrc.effects,scoringrc.projections,scoringrc.projection_authority,
 scoringrc.linked_effects to recognition_storage;

set local role scoringrc_storage;
create function scoringrc.recognition_policy(effect_id text, published_head text, published_visibility int) returns text
language plpgsql stable security definer set search_path=pg_catalog,scoringrc as $$
declare head_seq int; base_policy text; correction_policy text; policy text;
begin
 select c.seq,q.body->>'policy_id' into head_seq,base_policy
 from effects e join commands c on (c.effect_id,c.id)=(e.id,e.head)
 join quotes q on q.id=c.quote_id and q.consumed_by=c.id and q.sha256=c.body->>'quote_sha256'
 where e.id=$1 and e.head=$2 and e.visibility_revision=$3 and not e.visibility_withdrawn
   and e.scope::text ~ '^(fixture|fictional):';
 if not found then return null; end if;

 -- Priority reconciliation is installed only in the integrated fictional rehearsal.
 if to_regclass('scoringrc.priority_correction_packets') is not null then
  select q.body#>>'{priority_correction,replacementPolicy}' into correction_policy
  from priority_guarded_effects g join commands c using(effect_id)
  join priority_correction_packets p on p.command_id=c.id and p.approved
  join quotes q on q.id=c.quote_id and q.consumed_by=c.id and q.sha256=c.body->>'quote_sha256'
  where c.effect_id=$1 and c.seq<=head_seq
   and p.packet#>'{proposal,command}'=c.body and p.packet#>'{proposal,quote}'=q.body
  order by c.seq desc limit 1;
 end if;
 policy:=coalesce(correction_policy,base_policy);
 if policy ~ '^[A-Za-z0-9][A-Za-z0-9:_.@/-]{0,135}$' then return policy; end if;
 return null;
end $$;
revoke all on function scoringrc.recognition_policy(text,text,int) from public;
grant execute on function scoringrc.recognition_policy(text,text,int) to recognition_storage;

set local role recognition_storage;
set local search_path=pg_catalog,recognition_read;
alter default privileges revoke execute on functions from public;

create table recognition_read.accounts(
 handle text primary key check(length(handle)<=39 and handle ~ '^(fixture|fictional)-[a-z0-9][a-z0-9-]*$'),
 participant text not null unique check(participant ~ '^(fixture|fictional):')
);
create table recognition_read.reviews(
 id text primary key check(id ~ '^[0-9a-f]{64}$'),
 document jsonb not null
);
create table recognition_read.publications(
 receipt text not null,
 revision integer not null check(revision between 1 and 128),
 review text not null references reviews,
 approved_at timestamptz not null,
 expires_at timestamptz not null,
 withdrawn boolean not null,
 accrual jsonb,
 changes jsonb not null,
 handles text[] not null,
 primary key(receipt,revision)
);
create table recognition_read.heads(
 receipt text primary key,
 revision int not null,
 target text not null,
 handles text[] not null,
 foreign key(receipt,revision) references publications
);
create index recognition_target on recognition_read.heads(target,receipt);
create index recognition_handles on recognition_read.heads using gin(handles);
create table recognition_read.effect_receipts(
 effect text primary key,
 receipt text not null unique
);

create table recognition_read.group_consents(
 release_id text not null,
 transition text not null,
 domain text not null,
 authority name not null,
 expires_at timestamptz not null,
 primary key(release_id,domain)
);
create table recognition_read.group_releases(
 release_id text primary key,
 transition text not null,
 expires_at timestamptz not null
);
create table recognition_read.group_revocations(
 release_id text primary key references group_releases,
 authority name not null,
 revoked_at timestamptz not null
);

create function recognition_read.utc(v timestamptz) returns text
language sql stable set search_path=pg_catalog as $$
 select to_char(v at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
$$;
create function recognition_read.label(v jsonb, cap int) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select coalesce(jsonb_typeof(v)='string' and length(v#>>'{}')<=cap
 and (v#>>'{}') ~ '[^[:space:]]' and (v#>>'{}') !~ '[[:cntrl:]]',false)
$$;
create function recognition_read.shape(v jsonb, keys text[]) returns boolean
language sql immutable set search_path=pg_catalog as $$
 select case when jsonb_typeof(v)='object' then v ?& keys and
 not exists(select 1 from jsonb_object_keys(v) k where k<>all(keys)) else false end
$$;
create function recognition_read.evidence(v jsonb) returns boolean
language sql immutable set search_path=pg_catalog,recognition_read as $$
 select shape(v,array['url','label','version']) and label(v->'label',150) and label(v->'version',180)
 and label(v->'url',1024) and (v->>'url' ~ '^https://wiki[.]lefttosolve[.]com/(d|p)/[A-Za-z0-9_.%-]+$'
 or v->>'url' ~ '^https://github[.]com/lefttosolve2/open-math-agents/(pull/[0-9]+|blob/[0-9a-f]{40}/[^?]+)$')
$$;
create function recognition_read.new_account(handle text, participant text) returns boolean
language sql security definer set search_path=pg_catalog,recognition_read as $$
 insert into accounts select $1,id from scoringrc.people where id=$2 returning true
$$;

create function recognition_read.qualify(v jsonb) returns text
language plpgsql security definer set search_path=pg_catalog,recognition_read as $$
declare at timestamptz; item jsonb; digest text; bound jsonb;
begin
 if not shape(v,array['kind','id','target','title','occurrence','mathematicalSupport','recognition',
 'additionalBenefit','evidence','attribution','support','journal','reason']) or octet_length(v::text)>8192
 or v->>'kind' is distinct from 'fictional-recognition-review/v1'
 or not label(v->'id',64) or v->>'id' !~ '^fictional-[a-z0-9-]+$'
 or not label(v->'target',300) or v->>'target' !~ '^[A-Za-z0-9_.''-]+$'
 or not label(v->'title',150) or not label(v->'mathematicalSupport',280) or not label(v->'reason',280)
 or not coalesce(v->>'recognition' in ('recognized','pending','ineligible','unknown'),false)
 or not (v->'additionalBenefit'='null' or label(v->'additionalBenefit',280))
 or not (v->'evidence'='null' or evidence(v->'evidence'))
 or (v->>'recognition'='recognized' and v->'evidence'='null')
 or not label(v->'occurrence',24)
 or v->>'occurrence' !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$'
 or jsonb_typeof(v->'attribution')<>'array' or jsonb_typeof(v->'support')<>'array'
 then raise exception 'invalid bounded fictional recognition review'; end if;
 at:=(v->>'occurrence')::timestamptz;
 if utc(at)<>v->>'occurrence' or at>statement_timestamp() or jsonb_array_length(v->'attribution')>20
 or jsonb_array_length(v->'support')>5 then raise exception 'recognition time or roster outside scope'; end if;
 for item in select value from jsonb_array_elements(v->'attribution') loop
  if not shape(item,array['handle','label']) or not label(item->'label',100)
  or not exists(select 1 from accounts a where a.handle=item->>'handle')
  then raise exception 'role requires an enrolled reviewed public identity'; end if;
 end loop;
 if (select count(distinct value) from jsonb_array_elements(v->'attribution'))<>jsonb_array_length(v->'attribution')
 then raise exception 'duplicate recognized role'; end if;
 for item in select value from jsonb_array_elements(v->'support') loop
  if not shape(item,array['title','detail','relation','status','evidence']) or not label(item->'title',150)
  or not label(item->'detail',280) or not evidence(item->'evidence') or not coalesce(item->>'relation' in
  ('independent','alternative','prerequisite','reuse','unresolved'),false)
  or not coalesce(item->>'status' in ('checked','candidate','open','refuted'),false)
  then raise exception 'invalid public support relationship'; end if;
 end loop;
 bound:=v->'journal';
 if bound<>'null' and (
 not (shape(bound,array['effect','head','visibility']) or
      (shape(bound,array['effect','head','visibility','transition','release'])
       and coalesce(bound->>'transition' ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$',false)
       and coalesce(bound->>'release' ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$',false)))
 or not exists(select 1 from scoringrc.effects e where e.id=bound->>'effect')
 or not label(bound->'head',136) or jsonb_typeof(bound->'visibility')<>'number'
 or (bound->>'visibility') !~ '^(0|[1-9][0-9]{0,8})$'
 or v->>'recognition'<>'recognized') then raise exception 'invalid fictional journal reference'; end if;
 digest:=encode(sha256(convert_to(v::text,'UTF8')),'hex');
 insert into reviews values(digest,v) on conflict do nothing;
 return digest;
end $$;

-- A group release approves current presentation of separate exact effects.
-- The old linked-read fence stays in force for all legacy and unbound callers.
create function recognition_read.group_state(transition_id text) returns text
language sql stable set search_path=pg_catalog,recognition_read as $$
 select coalesce((select case when state->>'transition' is distinct from transition_id then 'stale'
 when state->>'status'='held-withdrawn' then 'withdrawn'
 when state->>'status'='fictional-current' and state->>'disposition'='separate-effects' then 'current'
 else 'stale' end
 from scoringbridge.events e
 cross join lateral (select min(k collate "C") id from jsonb_object_keys(e.facts->'effects') k) sample
 cross join lateral scoringbridge.current('effect:'||sample.id) state
 where e.id=transition_id),'stale')
$$;
create function recognition_read.consent_group(release_key text, transition_id text, domain_key text, until_at timestamptz)
returns boolean language sql security definer set search_path=pg_catalog,recognition_read as $$
 insert into group_consents
 select release_key,transition_id,domain_key,session_user,until_at
 from scoringbridge.domains d join scoringbridge.qualifications q on (q.body->'domain_heads') ? d.domain
 where d.domain=domain_key and q.id=transition_id and d.owner_role=session_user and q.body->>'disposition'='separate-effects'
 and release_key ~ '^fixture:[a-z0-9][a-z0-9:_-]{0,89}$'
 and until_at>statement_timestamp() and until_at<=statement_timestamp()+interval '1 day'
 returning true
$$;
create function recognition_read.release_group(release_key text, transition_id text, until_at timestamptz)
returns boolean language plpgsql security definer set search_path=pg_catalog,recognition_read as $$
declare planned jsonb;
begin
 select body into planned from scoringbridge.qualifications where id=transition_id;
 if planned is null or group_state(transition_id)<>'current' or until_at is null
 or until_at<=statement_timestamp() or until_at>statement_timestamp()+interval '1 day'
 then raise exception 'current independent fictional linked scope is required'; end if;
 if exists(select from jsonb_object_keys(planned->'domain_heads') k
  where not exists(select from group_consents c join scoringbridge.domains d on (d.domain,d.owner_role)=(c.domain,c.authority)
   where c.release_id=release_key and c.transition=transition_id and c.domain=k and c.expires_at=until_at))
 then raise exception 'missing exact linked publication consent'; end if;
 insert into group_releases values(release_key,transition_id,until_at);
 return true;
end $$;
create function recognition_read.withdraw_group(release_key text, domain_key text default null)
returns boolean language sql security definer set search_path=pg_catalog,recognition_read as $$
 insert into group_revocations
 select r.release_id,session_user,statement_timestamp()
 from group_releases r join scoringbridge.qualifications q on q.id=r.transition
 where r.release_id=release_key and ((domain_key is null and session_user='l3_authority')
  or exists(select from scoringbridge.domains d where d.domain=domain_key and d.owner_role=session_user
    and (q.body->'domain_heads') ? d.domain))
 returning true
$$;
create function recognition_read.journal_status(j jsonb) returns text
language sql stable set search_path=pg_catalog,recognition_read as $$
 select case when j='null' then 'current' else coalesce((
 select case when e.visibility_withdrawn then 'withdrawn'
 when e.head is distinct from j->>'head' or e.visibility_revision is distinct from (j->>'visibility')::int then 'stale'
 when t.effect_id is null or t.allow_current then
   case when j ? 'transition' or p.head is null or a.head is null then 'stale' else 'current' end
 when t.group_id is distinct from j->>'transition' or g.release_id is null then 'stale'
 when rev.release_id is not null then 'withdrawn'
 when g.expires_at<=statement_timestamp() then 'stale'
 else group_state(t.group_id) end
 from scoringrc.effects e left join scoringrc.projections p on
 (p.effect_id,p.head,p.visibility_revision)=(e.id,e.head,e.visibility_revision)
 left join scoringrc.projection_authority a on
 (a.effect_id,a.head,a.visibility_revision)=(e.id,e.head,e.visibility_revision)
 left join scoringrc.linked_effects t on t.effect_id=e.id
 left join group_releases g on (g.release_id,g.transition)=(j->>'release',j->>'transition')
 left join group_revocations rev using(release_id)
 where e.id=j->>'effect' and e.scope::text ~ '^(fixture|fictional):'),'stale') end
$$;
create function recognition_read.snapshot_accrual(j jsonb) returns jsonb
language plpgsql stable set search_path=pg_catalog,recognition_read as $$
declare a jsonb; roster jsonb; total text;
begin
 if j='null' then return null; end if;
 if journal_status(j)<>'current' then raise exception 'exact current economic publication required'; end if;
 select allocations, collective_exact into roster,total from scoringrc.effects where id=j->>'effect';
 select coalesce(jsonb_object_agg(account.handle, s.value),'{}') into a
 from jsonb_each(roster) s join accounts account on account.participant=s.key;
 if (select count(*) from jsonb_object_keys(a))<>(select count(*) from jsonb_object_keys(roster))
 then raise exception 'every published fictional beneficiary requires a reviewed identity'; end if;
 return jsonb_build_object('amount',total,'shares',a);
end $$;

-- A delta between two individually bounded journal values can need twice their precision.
create function recognition_read.signed_difference(previous text, current_value text) returns text
language sql immutable strict set search_path=pg_catalog as $$
 select div(n,g)::text||'/'||div(d,g)::text from (
  select n,d,gcd(abs(n),d) g from (
   select split_part(current_value,'/',1)::numeric * split_part(previous,'/',2)::numeric
      - split_part(previous,'/',1)::numeric * split_part(current_value,'/',2)::numeric n,
     split_part(current_value,'/',2)::numeric * split_part(previous,'/',2)::numeric d
  ) fraction
 ) reduced
$$;
create function recognition_read.change(t text, at timestamptz, reason text,
 previous text default null, current_value text default null,
 beneficiary text default null, affected_role jsonb default null) returns jsonb
language sql stable set search_path=pg_catalog,recognition_read as $$
 select jsonb_build_object('type',t,'date',utc(at),'reason',reason,'previous',previous,
 'current',current_value,'delta',signed_difference(previous,current_value),
 'beneficiary',beneficiary,'role',affected_role,'evidence',null)
$$;
create function recognition_read.publish(receipt_id text, predecessor integer, digest text, until_at timestamptz)
returns boolean language plpgsql security definer set search_path=pg_catalog,recognition_read as $$
declare v jsonb; old_v jsonb; previous publications; at timestamptz:=date_trunc('milliseconds',clock_timestamp());
 a jsonb; h text[]; delta jsonb:='[]'; old_value text; new_value text; affected record; reason text;
begin
 perform pg_advisory_xact_lock(hashtextextended(receipt_id,999372));
 select document into v from reviews where id=digest;
 if not found or receipt_id is distinct from v->>'id' or predecessor is null or until_at is null
 or until_at<=at or until_at>at+interval '1 day' then raise exception 'exact current recognition approval required'; end if;
 select p.* into previous from heads head join publications p using(receipt,revision) where head.receipt=receipt_id;
 if coalesce(previous.revision,0)<>predecessor then raise exception 'recognition approval predecessor changed'; end if;
 if previous.withdrawn then
  select * into previous from publications where receipt=receipt_id and not withdrawn
  order by revision desc limit 1;
 end if;
 if previous.review is not null then
  select document into old_v from reviews where id=previous.review;
  if (v->>'target',v->>'occurrence') is distinct from (old_v->>'target',old_v->>'occurrence')
   then raise exception 'public receipt does not bind the previous occurrence'; end if;
 end if;
 if v->'journal'<>'null' then
  insert into effect_receipts values(v->'journal'->>'effect',receipt_id) on conflict do nothing;
  if not exists(select 1 from effect_receipts x where (x.effect,x.receipt)=(v->'journal'->>'effect',receipt_id))
   then raise exception 'economic effect already has a different canonical public receipt'; end if;
 end if;
 -- Snapshot the permitted exact journal state; the read transaction rechecks the same
 -- source authority, so a concurrent ledger commit can only make this approval stale.
 a:=snapshot_accrual(v->'journal');
 reason:=v->>'reason';
 if previous.review is not null then
  for affected in
   select value from jsonb_array_elements(old_v->'attribution') where not (v->'attribution' @> jsonb_build_array(value))
   union
   select value from jsonb_array_elements(v->'attribution') where not (old_v->'attribution' @> jsonb_build_array(value))
   order by value
  loop
   delta:=delta||jsonb_build_array(change('attribution',at,reason,null,null,null,affected.value));
  end loop;
  if (old_v->'support',old_v->'mathematicalSupport',old_v->'recognition') is distinct from
     (v->'support',v->'mathematicalSupport',v->'recognition') then
   delta:=delta||jsonb_build_array(change('support',at,reason));
  end if;
  -- An omitted or unapproved valuation is unknown, never an implicit economic zero.
  if previous.accrual is not null and a is not null then
   for affected in select k from jsonb_object_keys((previous.accrual->'shares')||(a->'shares')) k order by k
   loop
    old_value:=coalesce(previous.accrual->'shares'->>affected.k,'0/1');
    new_value:=coalesce(a->'shares'->>affected.k,'0/1');
    if old_value<>new_value then delta:=delta||jsonb_build_array(change('allocation',at,reason,old_value,new_value,affected.k)); end if;
   end loop;
   if previous.accrual->>'amount'<>a->>'amount' then
    delta:=delta||jsonb_build_array(change('valuation',at,reason,previous.accrual->>'amount',a->>'amount'));
   end if;
  end if;
 end if;
 select array(select distinct k from (
  select unnest(previous.handles) k union all
  select x->>'handle' from jsonb_array_elements(v->'attribution') x union all
  select jsonb_object_keys(a->'shares')
 ) known order by k) into h;
 -- Historic identity membership is bounded independently of per-revision roster size.
 if cardinality(h)>512 then raise exception 'public receipt identity history budget exceeded'; end if;
 insert into publications values(receipt_id,predecessor+1,digest,at,until_at,false,a,delta,h);
 insert into heads values(receipt_id,predecessor+1,v->>'target',h)
 on conflict(receipt) do update set revision=excluded.revision,handles=excluded.handles;
 return true;
end $$;

create function recognition_read.withdraw(receipt_id text, predecessor integer)
returns boolean language plpgsql security definer set search_path=pg_catalog,recognition_read as $$
declare p publications;
begin
 perform pg_advisory_xact_lock(hashtextextended(receipt_id,999372));
 select x.* into p from heads head join publications x using(receipt,revision) where head.receipt=receipt_id;
 if not found or p.revision is distinct from predecessor or p.withdrawn
 then raise exception 'recognition withdrawal predecessor changed'; end if;
 insert into publications values(receipt_id,predecessor+1,p.review,date_trunc('milliseconds',clock_timestamp()),
 p.expires_at,true,null,'[]',p.handles);
 update heads set revision=predecessor+1 where receipt=receipt_id;
 return true;
end $$;

create function recognition_read.public_accrual(a jsonb, scope_name text, scope_key text) returns jsonb
language sql immutable set search_path=pg_catalog as $$
 select case when a is null then null else jsonb_build_object('amount',a->'amount','allocationComplete',scope_name<>'contributor',
 'allocation',coalesce((select jsonb_agg(jsonb_build_object('beneficiary',key,'amount',value) order by key)
 from jsonb_each(a->'shares') where scope_name<>'contributor' or key=scope_key),'[]')) end
$$;

create function recognition_read.changes_page(receipt_id text, revision_max int, with_amounts boolean,
 scope_name text, scope_key text, before_change text) returns jsonb
language sql stable set search_path=pg_catalog,recognition_read as $$
 with page as materialized (
  select p.revision,seq,c from publications p cross join lateral jsonb_array_elements(p.changes) with ordinality x(c,seq)
  where p.receipt=receipt_id and p.revision<=revision_max
   and (scope_name<>'contributor' or coalesce(c->>'beneficiary',c->'role'->>'handle')=scope_key)
   and (with_amounts or c->'previous'='null')
   and (before_change is null or (p.revision,seq)<(split_part(before_change,'-',1)::int,split_part(before_change,'-',2)::bigint))
  order by p.revision desc,seq desc limit 13
 ), selected as (
  select * from page order by revision desc,seq desc limit 12
 )
 select jsonb_build_object('changes',coalesce(jsonb_agg(c order by revision,seq),'[]'),
 'last',case when (select count(*) from page)>12 then (select revision||'-'||seq from selected order by revision,seq limit 1) end)
 from selected
$$;

create function recognition_read.record(v jsonb, accrual jsonb, scope_name text, scope_key text, changes jsonb) returns jsonb
language sql stable set search_path=pg_catalog,recognition_read as $$
 select (v - array['kind','journal','support','reason']) || jsonb_build_object('valuation',jsonb_build_object(
 'state',case when accrual is null then 'unpriced' else 'proposed' end,'amount',accrual->'amount',
 'policy',case when accrual is null then null else scoringrc.recognition_policy(
  v#>>'{journal,effect}',v#>>'{journal,head}',(v#>>'{journal,visibility}')::int) end),
 'allocationComplete',false,'allocation','[]'::jsonb,'accounting','unposted',
 'changes',changes) || case when accrual is null then '{}'::jsonb
  else jsonb_build_object('fictionalAccrual',public_accrual(accrual,scope_name,scope_key)) end
$$;

create function recognition_read.read_page(scope_name text, scope_key text, after_receipt text, page_limit int)
returns jsonb language sql stable security definer set search_path=pg_catalog,recognition_read as $$
 with candidates as materialized (
  select p.*,r.document,least(p.expires_at,g.expires_at) effective_expiry,
   case when p.withdrawn then 'withdrawn' when p.expires_at<=statement_timestamp() or p.approved_at>statement_timestamp() then 'stale'
   else journal_status(r.document->'journal') end status
  from heads h join publications p using(receipt,revision) join reviews r on r.id=p.review
  left join group_releases g on (g.release_id,g.transition)=(r.document->'journal'->>'release',r.document->'journal'->>'transition')
  where page_limit between 1 and 12 and (
   (scope_name='receipt' and h.receipt=scope_key and (after_receipt is null or after_receipt ~ '^[1-9][0-9]{0,2}-[1-9][0-9]{0,8}$')) or
   (scope_name='economic' and h.receipt=scope_key and after_receipt is null) or
   (scope_name='problem' and h.target=scope_key) or
   (scope_name='contributor' and h.handles @> array[scope_key]))
 ), cut as (
  select encode(sha256(convert_to(coalesce(string_agg(receipt||':'||revision||':'||status,'|' order by receipt collate "C"),''),'UTF8')),'hex') fingerprint,
   min(effective_expiry) filter(where status='current') expiry, count(*) filter(where status='current') current_count,
   count(*) filter(where status='withdrawn') withdrawn_count,count(*) total_count
  from candidates
 ), page as (
  select * from candidates c where status='current' and (scope_name='receipt' or after_receipt is null or receipt collate "C">after_receipt collate "C")
   and (scope_name<>'contributor' or c.document->'attribution' @> jsonb_build_array(jsonb_build_object('handle',scope_key))
    or c.accrual->'shares' ? scope_key or exists(
      select 1 from publications p cross join lateral jsonb_array_elements(p.changes) x
      where p.receipt=c.receipt and p.revision<=c.revision
       and coalesce(x->>'beneficiary',x->'role'->>'handle')=scope_key
       and (c.accrual is not null or x->'previous'='null')))
  order by receipt collate "C" limit greatest(0,least(page_limit,12))+1
 ), selected as materialized (
  select p.*,case when scope_name<>'economic' then changes_page(p.receipt,p.revision,p.accrual is not null,scope_name,scope_key,
    case when scope_name='receipt' then after_receipt end) end history
  from (select * from page order by receipt collate "C" limit greatest(0,least(page_limit,12))) p
 )
 select jsonb_build_object('fingerprint',cut.fingerprint,'cutoff',utc(statement_timestamp()),
 'expires',utc(least(cut.expiry,statement_timestamp()+interval '30 seconds')),
 'status',case when current_count>0 then 'current' when total_count=0 then 'unavailable'
 when withdrawn_count=total_count then 'withdrawn' else 'stale' end,
 'last',case when scope_name='receipt' then (select history->>'last' from selected)
  when (select count(*) from page)>page_limit then (select max(receipt collate "C") from selected) end,
 'complete',case when scope_name='receipt' and current_count=1 then (select history->>'last' from selected) is null else false end,
 'records',case when scope_name='economic' then '[]'::jsonb else coalesce((
  select jsonb_agg(record(s.document,s.accrual,scope_name,scope_key,s.history->'changes') order by s.receipt collate "C")
  from selected s),'[]') end,
 'support',case when scope_name='problem' then coalesce((
  select jsonb_agg(sup || jsonb_build_object('receipt',receipt) order by receipt collate "C",seq) from selected
  cross join lateral jsonb_array_elements(document->'support') with ordinality x(sup,seq)
 ),'[]') else '[]' end,
 'fictionalAccrual',case when scope_name='economic' then
 (select public_accrual(accrual,scope_name,scope_key) from selected) else null end)
 from cut
$$;

grant execute on function recognition_read.new_account(text,text) to l3_setup;
grant execute on function recognition_read.qualify(jsonb) to l3_qualification;
grant execute on function recognition_read.publish(text,int,text,timestamptz),
 recognition_read.withdraw(text,int) to l3_authority;
grant execute on function recognition_read.consent_group(text,text,text,timestamptz) to scoringbridge_domain_owner;
grant execute on function recognition_read.release_group(text,text,timestamptz) to l3_authority;
grant execute on function recognition_read.withdraw_group(text,text) to scoringbridge_domain_owner,l3_authority;
grant execute on function recognition_read.read_page(text,text,text,int) to recognition_reader;
commit;
