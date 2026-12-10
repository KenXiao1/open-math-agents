-- Only the owned, loopback PostgreSQL lab installs this disposable rehearsal schema.
begin;
do $$
begin
  if current_database() <> 'portable_fiction_only' or current_user <> 'portable_owner'
     or inet_server_addr() is distinct from '127.0.0.1'::inet then
    raise exception 'catch-up requires the owned loopback rehearsal database';
  end if;
end $$;

create schema activation_catchup;
set local search_path = activation_catchup, pg_catalog;
revoke all on schema activation_catchup from public;
grant usage on schema activation_catchup to
  l3_setup, l3_writer, l3_qualification, l3_projection, l3_authority, l3_reader;

create domain fixture_id as text check (value ~ '^fixture:[a-z0-9][a-z0-9./_-]{0,95}$');
create domain pin as text check (value ~ '^[0-9a-f]{64}$');

create function digest(value jsonb) returns pin
language sql immutable strict as $$
  select encode(sha256(convert_to(value::text, 'UTF8')), 'hex')::activation_catchup.pin
$$;

create table settings (
  singleton boolean primary key default true check (singleton),
  context jsonb not null
);
create table source (
  id fixture_id primary key,
  anchor pin not null,
  through bigint not null default 0,
  head pin not null
);
create table intake (
  source fixture_id not null references source(id),
  position bigint not null check (position > 0),
  event fixture_id not null,
  batch fixture_id not null,
  member integer not null check (member > 0),
  members integer not null check (members >= member),
  item fixture_id not null,
  revision integer not null check (revision > 0),
  previous pin check ((revision = 1) = (previous is null)),
  disposition text not null check (disposition in ('pending','held','recognized','corrected','withdrawn')),
  person fixture_id,
  problem fixture_id not null,
  evidence pin not null,
  original_priority pin,
  amendment pin,
  identity pin not null unique,
  primary key (source, position),
  unique (source, event),
  unique (source, batch, member),
  unique (item, revision),
  check (disposition not in ('recognized','corrected') or
         (person is not null and original_priority is not null)),
  check ((amendment is not null) = (disposition in ('corrected','withdrawn')))
);
create table segment (
  source fixture_id references source(id),
  after_position bigint not null,
  through bigint not null check (through > after_position),
  identity pin not null,
  primary key (source, after_position),
  unique (source, through)
);
create table amendment_approval (
  event pin primary key,
  approval pin not null
);
create table epoch (
  id fixture_id primary key,
  manifest jsonb not null,
  identity pin not null unique,
  fresh_until timestamptz not null
);
create table projection (
  epoch fixture_id references epoch(id),
  item fixture_id,
  identity pin not null references intake(identity),
  primary key (epoch, item)
);
create table publication_approval (
  epoch fixture_id primary key references epoch(id),
  manifest pin not null references epoch(identity),
  approval pin not null
);
create table visibility (
  singleton boolean primary key default true check (singleton),
  generation bigint not null,
  epoch fixture_id references epoch(id)
);
insert into visibility values (true, 0, null);

create table visibility_history (
  generation bigint primary key,
  epoch fixture_id references epoch(id),
  approval pin not null,
  operation text not null check (operation in ('publish','rollback'))
);

create function configure(roster jsonb, bindings jsonb) returns void
language plpgsql security definer set search_path = pg_catalog, activation_catchup as $$
begin
  if jsonb_typeof(roster) is distinct from 'object' or roster = '{}'::jsonb
     or jsonb_typeof(bindings) is distinct from 'object'
     or (select array_agg(key order by key) from jsonb_object_keys(bindings) as entries(key))
        is distinct from array['acceptedSource','candidateSource','historyScope','ownerApprovals',
                               'policy','priorityMechanism','protectedLegacy']
     or bindings->>'acceptedSource' is distinct from '7ffabf008270066ddd035a60847f1de146405636'
     or coalesce(bindings->>'candidateSource', '') !~ '^[0-9a-f]{40}$'
     or exists (select from jsonb_each_text(bindings)
                where key not in ('acceptedSource','candidateSource') and
                      coalesce(value, '') !~ '^[0-9a-f]{64}$')
     or exists (select from jsonb_each(roster) where jsonb_typeof(value) is distinct from 'string') then
    raise exception 'source roster and activation context require exact external commitments';
  end if;
  insert into settings(context) values (bindings);
  insert into source(id, anchor, head)
    select key::fixture_id, value::pin, value::pin from jsonb_each_text(roster);
end $$;

-- Each tuple is as documented in catchup.md and entirely committed by identity.
create function ingest(stream fixture_id, tuples jsonb) returns integer
language plpgsql security definer set search_path = pg_catalog, activation_catchup as $$
declare inserted integer;
begin
  if stream is null or jsonb_typeof(tuples) is distinct from 'array' or tuples = '[]'::jsonb then
    raise exception 'nonempty event batch required';
  end if;
  if exists (
    select from jsonb_array_elements(tuples) as list(entry)
    where jsonb_typeof(entry) <> 'array' or jsonb_array_length(entry) <> 14
      or exists (
        select from jsonb_array_elements(entry) with ordinality as fields(value, n)
        where case
          when n = any(array[1,4,5,7]) then jsonb_typeof(value) <> 'number'
            or value::text !~ '^[1-9][0-9]*$'
          when n = any(array[8,10,13,14]) then jsonb_typeof(value) not in ('string','null')
          else jsonb_typeof(value) <> 'string'
        end
      )
  ) then
    raise exception 'malformed catch-up event tuple';
  end if;
  insert into intake
    select stream, (entry->>0)::bigint, entry->>1, entry->>2,
           (entry->>3)::integer, (entry->>4)::integer, entry->>5, (entry->>6)::integer,
           entry->>7, entry->>8, entry->>9, entry->>10, entry->>11, entry->>12, entry->>13,
           digest(jsonb_build_array('catchup-event/1', stream, entry))
    from jsonb_array_elements(tuples) as list(entry)
    order by (entry->>0)::bigint
    on conflict do nothing;
  get diagnostics inserted = row_count;
  if exists (
    select from jsonb_array_elements(tuples) as list(entry)
    where not exists (
      select from intake
      where source = stream and position = (entry->>0)::bigint
        and identity = digest(jsonb_build_array('catchup-event/1', stream, entry))
    )
  ) then
    raise exception 'conflicting catch-up event identity';
  end if;
  return inserted;
end $$;

-- The verifier supplies an independently calculated hash of the exact ordered source members.
create function verify_segment(stream fixture_id, after_position bigint, previous pin,
                               end_position bigint, expected pin) returns boolean
language plpgsql security definer set search_path = pg_catalog, activation_catchup as $$
declare
  checkpoint source%rowtype;
  committed segment%rowtype;
  count_members bigint;
  observed pin;
begin
  if stream is null or $2 is null or $3 is null or $4 is null or $5 is null or $4 <= $2 then
    raise exception 'invalid incremental checkpoint';
  end if;
  select * into strict checkpoint from source where id = stream for no key update;
  select * into committed from segment s where s.source = stream and s.after_position = $2;
  if found then
    if committed.through = $4 and committed.identity = $5
       and $3 = (case when $2 = 0 then checkpoint.anchor
                      else (select identity from segment s where s.source = stream and s.through = $2) end)
    then
      return false;
    end if;
    raise exception 'conflicting verified segment';
  end if;
  if $2 <> checkpoint.through or $3 <> checkpoint.head then
    raise exception 'incremental checkpoint is discontinuous';
  end if;

  select count(*), digest(jsonb_build_array('catchup-source-segment/1', stream, $2, $3, $4,
      jsonb_agg(jsonb_build_array(i.position, i.identity) order by i.position)))
    into count_members, observed
    from intake i where i.source = stream and i.position > $2 and i.position <= $4;
  if count_members <> $4 - $2 or observed is distinct from expected then
    raise exception 'source segment has missing or mismatched members';
  end if;
  if exists (
    select from intake i where i.source = stream and i.position > $2 and i.position <= $4
    group by i.batch having count(*) <> max(i.members) or min(i.members) <> max(i.members)
  ) then
    raise exception 'source checkpoint would split or mismatch a batch';
  end if;
  insert into segment values (stream, $2, $4, $5);
  update source set through = $4, head = $5 where id = stream;
  return true;
end $$;

create function approve_amendment(event_identity pin, approval_identity pin) returns void
language plpgsql security definer set search_path = pg_catalog, activation_catchup as $$
begin
  insert into amendment_approval values (event_identity, approval_identity) on conflict do nothing;
  if not exists (select from amendment_approval where event = event_identity and approval = approval_identity) then
    raise exception 'conflicting amendment authorization';
  end if;
end $$;

create function prepare(epoch_id fixture_id, cuts jsonb, outstanding jsonb,
                        journal pin, expiry timestamptz) returns jsonb
language plpgsql security definer set search_path = pg_catalog, activation_catchup as $$
declare
  context jsonb;
  source_population jsonb;
  retained jsonb;
  observed_outstanding jsonb;
  authorized_amendments jsonb;
  invalid_chain boolean;
  manifest jsonb;
begin
  -- All reads across this barrier share one committed intake snapshot; unrelated intake keeps running.
  if current_setting('transaction_isolation') not in ('repeatable read','serializable') then
    raise exception 'activation barrier requires a repeatable snapshot';
  end if;
  select settings.context into strict context from settings;
  if epoch_id is null or journal is null or expiry is null or not isfinite(expiry)
     or expiry <= clock_timestamp() or jsonb_typeof(outstanding) is distinct from 'array'
     or jsonb_typeof(cuts) is distinct from 'object'
     or cuts is distinct from (select jsonb_object_agg(id, through) from source) then
    raise exception 'activation does not match the final verified source cuts';
  end if;
  if exists (select from intake i join source s on s.id = i.source where i.position > s.through) then
    raise exception 'pre-barrier intake remains outside a verified source cut';
  end if;

  select jsonb_object_agg(id, jsonb_build_object('coverageAnchor', anchor, 'through', through, 'identity', head))
    into source_population from source;
  with history as (
    select i.*,
           lag(i.identity) over lineage as predecessor,
           lag(i.disposition) over lineage as prior_state,
           lag(i.original_priority) over lineage as prior_priority,
           lag(i.person) over lineage as prior_person,
           lag(i.problem) over lineage as prior_problem,
           row_number() over lineage as sequence
    from intake i
    window lineage as (partition by i.item order by i.revision)
  )
  select exists (
    select from history h
    where h.revision <> h.sequence or h.previous is distinct from h.predecessor
      or (h.revision = 1 and h.disposition in ('corrected','withdrawn'))
      or (h.prior_state in ('recognized','corrected','withdrawn')
          and h.disposition not in ('corrected','withdrawn'))
      or (h.prior_state in ('pending','held','withdrawn') and h.disposition = 'withdrawn')
      or (h.revision > 1 and h.disposition <> 'corrected' and (
           (h.prior_priority is not null and h.original_priority is distinct from h.prior_priority)
           or h.problem is distinct from h.prior_problem
           or (h.prior_person is not null and h.person is distinct from h.prior_person)))
      or (h.amendment is not null and not exists
          (select from amendment_approval a where a.event = h.identity and a.approval = h.amendment))
  )
  into invalid_chain;
  if invalid_chain then
    raise exception 'missing event predecessor or authorized correction';
  end if;

  with current_item as (
    select distinct on (item) item, identity, disposition from intake order by item, revision desc
  )
  select coalesce(jsonb_agg(jsonb_build_array(item, identity) order by item), '[]'::jsonb),
         coalesce(jsonb_agg(item order by item) filter (where disposition in ('pending','held')), '[]'::jsonb)
    into retained, observed_outstanding from current_item;
  if outstanding is distinct from observed_outstanding then
    raise exception 'outstanding inventory differs from pending and held dispositions';
  end if;
  select coalesce(jsonb_agg(jsonb_build_array(identity, amendment) order by identity), '[]'::jsonb)
    into authorized_amendments from intake where amendment is not null;

  manifest := jsonb_build_object(
    'schema', 'catchup-activation-manifest/1', 'scope', 'fictional-rehearsal',
    'posting', false, 'epoch', epoch_id, 'context', context,
    'sourcePopulation', source_population, 'journal', journal,
    'projection', digest(jsonb_build_array('catchup-projection/1', retained)),
    'population', jsonb_array_length(retained), 'outstanding', outstanding,
    'approvedAmendments', authorized_amendments,
    'freshUntil', to_char(expiry at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'));
  insert into epoch values (epoch_id, manifest, digest(manifest), expiry);
  insert into projection select epoch_id, item->>0, item->>1 from jsonb_array_elements(retained) as rows(item);
  return jsonb_build_object('identity', digest(manifest), 'manifest', manifest);
end $$;

create function prepared(epoch_id fixture_id) returns jsonb
language sql stable security definer set search_path = pg_catalog, activation_catchup as $$
  select jsonb_build_object('identity', identity, 'manifest', manifest) from epoch where id = epoch_id
$$;

create function approve_publication(epoch_id fixture_id, expected pin, approval_identity pin) returns void
language plpgsql security definer set search_path = pg_catalog, activation_catchup as $$
begin
  if epoch_id is null or expected is null or approval_identity is null or not exists
     (select from epoch where id = epoch_id and identity = expected) then
    raise exception 'publication approval does not bind the exact epoch';
  end if;
  insert into publication_approval values (epoch_id, expected, approval_identity) on conflict do nothing;
  if not exists (select from publication_approval where epoch = epoch_id
                 and manifest = expected and approval = approval_identity) then
    raise exception 'conflicting publication approval';
  end if;
end $$;

create function switch_epoch(expected_generation bigint, target fixture_id, approval_identity pin,
                             rollback boolean) returns bigint
language plpgsql security definer set search_path = pg_catalog, activation_catchup as $$
declare
  old visibility%rowtype;
  target_epoch epoch%rowtype;
  committed visibility_history%rowtype;
  operation text;
begin
  if expected_generation is null or expected_generation < 0 or rollback is null or approval_identity is null then
    raise exception 'invalid activation request';
  end if;
  operation := case when rollback then 'rollback' else 'publish' end;
  select * into strict old from visibility for update;
  select * into committed from visibility_history where generation = expected_generation + 1;
  if found and committed.epoch is not distinct from target
     and committed.approval = approval_identity and committed.operation = operation then
    return committed.generation;
  end if;
  if old.generation <> expected_generation or target is not distinct from old.epoch then
    raise exception 'activation visibility changed or requested switch is invalid';
  end if;
  if target is not null then
    select * into strict target_epoch from epoch where id = target;
    if target_epoch.fresh_until <= clock_timestamp() then
      raise exception 'target epoch is stale';
    end if;
  end if;
  if rollback then
    if target is not null and not exists (select from visibility_history where epoch = target) then
      raise exception 'rollback target was never served';
    end if;
  else
    if target is null or not exists (
      select from publication_approval where epoch = target
        and manifest = target_epoch.identity and approval = approval_identity) then
      raise exception 'exact epoch publication approval required';
    end if;
    if exists (
      select from epoch e, jsonb_each(e.manifest->'sourcePopulation') p
      where e.id = old.epoch and ((target_epoch.manifest->'sourcePopulation'->p.key->>'through')::bigint
                                      < (p.value->>'through')::bigint)
    ) then
      raise exception 'forward publication cannot regress source cuts';
    end if;
  end if;
  update visibility set generation = old.generation + 1, epoch = target;
  insert into visibility_history values (old.generation + 1, target, approval_identity, operation);
  return old.generation + 1;
end $$;

create function read_epoch(cursor_generation bigint, scope text, scope_key fixture_id,
                           after_item fixture_id, max_items integer) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog, activation_catchup as $$
declare
  head record;
  records jsonb;
  summary jsonb;
begin
  if scope is null or max_items is null or max_items not between 1 and 200
     or (after_item is not null and cursor_generation is null)
     or not ((scope = 'aggregate' and scope_key is null and after_item is null)
             or (scope in ('profile','problem') and scope_key is not null)) then
    raise exception 'invalid bounded rehearsal read';
  end if;
  select v.generation, v.epoch, e.identity, e.fresh_until into strict head
    from visibility v left join epoch e on e.id = v.epoch;
  if cursor_generation is not null and cursor_generation <> head.generation then
    return jsonb_build_object('status','changed','generation',head.generation);
  end if;
  if head.epoch is null then
    return jsonb_build_object('status','legacy','generation',head.generation);
  end if;
  if head.fresh_until <= statement_timestamp() then
    return jsonb_build_object('status','stale','generation',head.generation);
  end if;
  if scope = 'aggregate' then
    select coalesce(jsonb_object_agg(disposition, items), '{}'::jsonb) into summary
    from (select disposition, count(*) as items
          from projection p join intake i using (identity)
          where p.epoch = head.epoch group by disposition) statuses;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
             'item', item, 'person', person, 'problem', problem, 'disposition', disposition)
             order by item), '[]'::jsonb)
      into records
      from (
        select p.item, i.person, i.problem, i.disposition
        from projection p join intake i using (identity)
        where p.epoch = head.epoch
          and (after_item is null or p.item > after_item)
          and ((scope = 'profile' and i.person = scope_key) or (scope = 'problem' and i.problem = scope_key))
        order by p.item limit max_items
      ) page;
  end if;
  return jsonb_build_object('status','current','generation',head.generation,'epoch',head.epoch,
         'manifest',head.identity,'posting',false,'summary',summary,'records',records,
         'expires',to_char(head.fresh_until at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
end $$;

revoke all on all functions in schema activation_catchup from public;
grant execute on function configure(jsonb,jsonb) to l3_setup;
grant execute on function ingest(fixture_id,jsonb) to l3_writer;
grant execute on function verify_segment(fixture_id,bigint,pin,bigint,pin) to l3_qualification;
grant execute on function prepare(fixture_id,jsonb,jsonb,pin,timestamptz) to l3_projection;
grant execute on function prepared(fixture_id) to l3_projection, l3_authority;
grant execute on function approve_amendment(pin,pin),
  approve_publication(fixture_id,pin,pin), switch_epoch(bigint,fixture_id,pin,boolean) to l3_authority;
grant execute on function read_epoch(bigint,text,fixture_id,fixture_id,integer) to l3_reader;
commit;
