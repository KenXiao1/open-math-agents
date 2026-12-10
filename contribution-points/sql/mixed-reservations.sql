-- Disposable fictional ledger only. Install after the exact RC ledger.
begin;
set local role scoringrc_storage;
set local search_path=pg_catalog,scoringrc;

create table scoringrc.reservation_reconciliations(
 id local_scope primary key, body jsonb not null,
 approved boolean not null default false,
 seq integer unique, outcome jsonb,
 check((seq is null)=(outcome is null))
);
create table scoringrc.reservation_representations(
 atom key primary key, components text[] not null,
 reconciliation local_scope not null references reservation_reconciliations
);
create table scoringrc.reservation_components(
 component text primary key check(component ~ '^[0-9a-f]{64}$'),
 first_atom key not null references reservation_representations,
 lane text not null check(lane in ('integer-v5','exact-rc')),
 canonical_owner key not null
);
create table scoringrc.reservation_retirements(
 atom key primary key references reservation_representations,
 retained_atom key not null references reservation_representations,
 correction key not null references commands,
 check(atom<>retained_atom)
);

create function scoringrc.qualify_reservations(p jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
declare r jsonb; k key; xs text[]; n integer;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>1048576
 or not(p ?& array['id','predecessor','census','representations'])
 or p-array['id','predecessor','census','representations','retirements']<>'{}'::jsonb
 or jsonb_typeof(p->'id') is distinct from 'string'
 or jsonb_typeof(p->'predecessor') not in ('null','string')
 or jsonb_typeof(p->'census') not in ('null','array')
 or (p->>'predecessor' is null)<>(p->>'census' is not null)
 or jsonb_typeof(p->'representations') is distinct from 'array'
 or (p?'retirements' and (p->>'predecessor' is not null or jsonb_typeof(p->'retirements') is distinct from 'array'))
 then raise exception 'invalid reservation reconciliation packet'; end if;
 k:=(p->>'predecessor')::local_scope;
 if jsonb_array_length(p->'representations') not between 1 and 4096
 or jsonb_array_length(case when p->>'census' is null then '[]'::jsonb else p->'census' end)>4096
 or jsonb_array_length(coalesce(p->'retirements','[]'::jsonb))>4096
 then raise exception 'reservation reconciliation population outside bounds'; end if;
 for r in select value from jsonb_array_elements(p->'representations') loop
  if jsonb_typeof(r) is distinct from 'object' or not(r ?& array['atom','components','evidence'])
  or r-array['atom','components','evidence']<>'{}'::jsonb
  or jsonb_typeof(r->'atom') is distinct from 'string'
  or jsonb_typeof(r->'evidence') is distinct from 'string' or r->>'evidence' !~ '^[0-9a-f]{64}$'
  then raise exception 'invalid independently reviewed representation'; end if;
  k:=(r->>'atom')::key;
  xs:=atom_list(r->'components');
  if cardinality(xs)=0 or exists(select from unnest(xs) x where x !~ '^[0-9a-f]{64}$')
  then raise exception 'invalid stable coverage components'; end if;
 end loop;
 if (select count(distinct value->>'atom') from jsonb_array_elements(p->'representations'))<>jsonb_array_length(p->'representations')
 then raise exception 'duplicate representation in reconciliation'; end if;
 for r in select value from jsonb_array_elements(coalesce(p->'retirements','[]')) loop
  if jsonb_typeof(r) is distinct from 'object' or not(r ?& array['atom','retainedAtom','withdrawal','evidence'])
  or r-array['atom','retainedAtom','withdrawal','evidence']<>'{}'::jsonb
  or exists(select from jsonb_each(r) x where jsonb_typeof(x.value)<>'string')
  or r->>'atom'=r->>'retainedAtom' or r->>'evidence' !~ '^[0-9a-f]{64}$'
  then raise exception 'invalid historical reservation retirement'; end if;
  k:=(r->>'atom')::key;
  k:=(r->>'retainedAtom')::key;
  k:=(r->>'withdrawal')::key;
 end loop;
 if (select count(distinct value->>'atom') from jsonb_array_elements(coalesce(p->'retirements','[]')))<>coalesce(jsonb_array_length(p->'retirements'),0)
 then raise exception 'duplicate historical reservation retirement'; end if;
 insert into reservation_reconciliations(id,body) values(p->>'id',p) on conflict do nothing;
 get diagnostics n = row_count;
 if n=0 and not exists(select from reservation_reconciliations where id=p->>'id' and body=p)
 then raise exception 'reservation reconciliation identity collision'; end if;
 return n=1;
end $$;

create function scoringrc.approve_reservations(p jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
begin
 if not exists(select from reservation_reconciliations where id=p->>'id' and body=p)
 then raise exception 'no exact independently qualified reservation reconciliation'; end if;
 update reservation_reconciliations set approved=true where id=p->>'id' and not approved;
 return found;
end $$;

create function scoringrc.claim_reservation_components(a text,k text,w text,xs text[]) returns void
language plpgsql set search_path=pg_catalog,scoringrc as $$
declare x text;
begin
 foreach x in array xs loop
  insert into reservation_components values(x,a,k,w) on conflict do nothing;
  if not found and not exists(select from reservation_components c where c.component=x and c.lane=k and c.canonical_owner=w)
  then raise exception 'stable coverage already reserved by another canonical lane or effect'; end if;
 end loop;
end $$;

create function scoringrc.require_disjoint_coverage(atoms jsonb) returns void
language plpgsql set search_path=pg_catalog,scoringrc as $$
declare raw_count integer; stable_count integer; missing boolean;
begin
 if jsonb_typeof(atoms) is distinct from 'array' or jsonb_array_length(atoms)=0
 then raise exception 'positive valuation lacks independently reviewed stable coverage'; end if;
 select count(x),count(distinct x),bool_or(r.atom is null) into raw_count,stable_count,missing
 from jsonb_array_elements_text(atoms) a left join reservation_representations r on r.atom=a
 left join lateral unnest(r.components) x on true;
 if missing then raise exception 'positive valuation lacks independently reviewed stable coverage'; end if;
 if raw_count<>stable_count then raise exception 'supported atoms overlap in stable coverage'; end if;
end $$;

create function scoringrc.require_integer_priced_coverage(doc jsonb) returns void
language plpgsql set search_path=pg_catalog,scoringrc as $$
declare valued jsonb:=doc->'valuation'->'valued';
begin
 if doc->'allocations'='{}'::jsonb then return; end if;
 if doc->'rule'->>'kind'='separable' then
  -- Zero-priced and reserved-only aliases are legitimate witnesses.
  select jsonb_agg(a) into valued from jsonb_array_elements_text(valued) a
  where doc->'valuation'->'effectAllocations'->a<>'{}'::jsonb;
 end if;
 perform require_disjoint_coverage(valued);
end $$;

create function scoringrc.require_exact_priced_coverage(supported jsonb, effect_key text, before_seq integer) returns void
language plpgsql set search_path=pg_catalog,scoringrc as $$
declare prior text[]; current_paid text[]; adds_disjoint boolean; restores_prior boolean;
begin
 perform require_disjoint_coverage(supported);
 if before_seq is null then return; end if;
 -- An unsupported reservation can become additional. Previously paid coverage stays prior after invalidation.
 with decisions as (
   select c.seq,c.successor_exact,q.body->'supported_atoms' atoms from commands c join quotes q on q.id=c.quote_id
   where c.effect_id=effect_key and c.seq<before_seq and c.body->>'operation' in ('establish','grow','correction','withdraw')
 ), covered as (
   select d.seq,unnest(r.components) component from decisions d,
   jsonb_array_elements_text(d.atoms) a join reservation_representations r on r.atom=a where d.successor_exact<>'0/1'
 ) select array(select distinct component from covered),
   array(select distinct component from covered where seq=(select max(seq) from decisions)) into prior,current_paid;
 select bool_or(not (r.components&&prior)),bool_or(r.components&&prior and not (r.components<@current_paid))
 into adds_disjoint,restores_prior from jsonb_array_elements_text(supported) a join reservation_representations r on r.atom=a;
 if adds_disjoint is not true or restores_prior then
  raise exception 'growth requires independently reviewed disjoint stable coverage'; end if;
end $$;

create function scoringrc.reconcile_reservations(p jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
declare prior reservation_reconciliations; approved_packet reservation_reconciliations;
 inventory jsonb; r record; receipt jsonb;
begin
 if current_setting('transaction_isolation')<>'read committed'
 then raise exception 'reservation reconciliation requires read committed isolation'; end if;
 -- The exclusive fence makes the initial census and activation one atomic cut.
 perform pg_advisory_xact_lock(197843621, 1);
 select * into approved_packet from reservation_reconciliations where id=p->>'id';
 if not found or approved_packet.body is distinct from p or not approved_packet.approved
 then raise exception 'no exact independently approved reservation reconciliation'; end if;
 if approved_packet.outcome is not null then return approved_packet.outcome; end if;
 select * into prior from reservation_reconciliations where seq is not null order by seq desc limit 1;
 if prior.id is distinct from p->>'predecessor' then raise exception 'reservation reconciliation predecessor mismatch'; end if;
 if prior.id is null then
  select coalesce(jsonb_agg(jsonb_build_object('atom',a.atom,'lane',a.lane,'owner',a.canonical_owner)
    order by a.atom collate "C"),'[]'::jsonb) into inventory from atom_interlock a;
  if inventory is distinct from p->'census'
  then raise exception 'reservation reconciliation lacks exact historical census'; end if;
  if exists(select atom::text from atom_interlock except select value->>'atom' from jsonb_array_elements(p->'representations'))
  then raise exception 'reservation reconciliation leaves historical coverage unmapped'; end if;
 end if;
 if exists(select from jsonb_array_elements(p->'representations') j join reservation_representations a on a.atom=j->>'atom')
 then raise exception 'previously reviewed representation is immutable'; end if;
 insert into reservation_representations
  select j->>'atom',atom_list(j->'components'),approved_packet.id from jsonb_array_elements(p->'representations') j;
 if prior.id is null then
  perform require_integer_priced_coverage(current_doc) from scoring4.works
    where current_doc->'allocations'<>'{}'::jsonb;
  -- A non-economic restatement cannot overwrite the valuation basis of an open lot.
  for r in with priced as (
     select command_id from active_lots
     union select head from effects where collective_exact<>'0/1'
    ) select q.body->'supported_atoms' as supported,c.effect_id,
          case when c.body->>'operation'='grow' then c.seq end as growth_seq
    from priced p0 join commands c on c.id=p0.command_id join quotes q on q.id=c.quote_id
    where c.body->>'operation' in ('establish','grow','correction')
  loop
   perform require_exact_priced_coverage(r.supported,r.effect_id,r.growth_seq);
  end loop;
  if exists (
   select from jsonb_array_elements(coalesce(p->'retirements','[]')) t where not exists (
    select from atom_interlock losing join reservation_representations old_cover on old_cover.atom=losing.atom
    join effects e on e.id=losing.canonical_owner join commands h on h.id=e.head and h.effect_id=e.id
    join atom_interlock retained on retained.atom=t->>'retainedAtom'
    join reservation_representations new_cover on new_cover.atom=retained.atom
    where losing.atom=t->>'atom' and losing.lane='exact-rc' and h.id=t->>'withdrawal'
    and e.status='withdrawn' and e.collective_exact='0/1' and e.allocations='{}' and h.body->>'operation'='withdraw'
    and h.successor_exact='0/1' and not exists(select from active_lots l where l.effect_id=e.id)
    and (losing.lane,losing.canonical_owner)<>(retained.lane,retained.canonical_owner)
    and old_cover.components<@new_cover.components
    and not exists(select from jsonb_array_elements(coalesce(p->'retirements','[]')) z
       where z->>'atom'=retained.atom)
   )
  ) then raise exception 'retirement lacks exact withdrawn-zero disposition and retained coverage'; end if;
  insert into reservation_retirements select t->>'atom',t->>'retainedAtom',t->>'withdrawal'
     from jsonb_array_elements(coalesce(p->'retirements','[]')) t;
  for r in select a.*,m.components from atom_interlock a join reservation_representations m using(atom)
     where not exists(select from reservation_retirements z where z.atom=a.atom) order by a.atom collate "C" loop
   perform claim_reservation_components(r.atom,r.lane,r.canonical_owner,r.components);
  end loop;
 end if;
 receipt:=jsonb_build_object('id',approved_packet.id,'seq',coalesce(prior.seq,0)+1,
    'representations',jsonb_array_length(p->'representations'),'posting',false);
 update reservation_reconciliations set seq=coalesce(prior.seq,0)+1,outcome=receipt where id=approved_packet.id;
 return receipt;
end $$;

create function scoringrc.guard_mixed_reservation() returns trigger
language plpgsql set search_path=pg_catalog,scoringrc as $$
declare xs text[];
begin
 if current_setting('transaction_isolation')<>'read committed'
 then raise exception 'reservation writer requires read committed isolation'; end if;
 perform pg_advisory_xact_lock_shared(197843621, 1);
 if exists(select from reservation_retirements z where z.atom=new.atom) then
  -- The original exact owner still has to carry every historical raw pin in its roster.
  if new.lane='exact-rc' and exists(select from atom_interlock a
     where a.atom=new.atom and a.lane=new.lane and a.canonical_owner=new.canonical_owner)
  then return new; end if;
  raise exception 'retired historical reservation cannot be reactivated';
 end if;
 select components into xs from reservation_representations where atom=new.atom;
 if not found then
  -- Keep the original pin available to an exact zero withdrawal while the initial census is pending.
  if new.lane='exact-rc' and not exists(select from reservation_reconciliations where seq is not null)
     and exists(select from atom_interlock a where a.atom=new.atom and a.lane=new.lane and a.canonical_owner=new.canonical_owner)
  then return new; end if;
  raise exception 'reservation lacks independently reviewed stable coverage';
 end if;
 perform claim_reservation_components(new.atom,new.lane,new.canonical_owner,xs);
 return new;
end $$;

create function scoringrc.check_mixed_integer_coverage() returns trigger
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
begin
 if current_setting('transaction_isolation')<>'read committed'
 then raise exception 'reservation writer requires read committed isolation'; end if;
 perform pg_advisory_xact_lock_shared(197843621, 1);
 if not exists(select from reservation_reconciliations where seq is not null) then
  -- An exact, independently approved integer correction may clear an existing allocation pending the cut.
  if tg_op='UPDATE' and (new.current_doc->'allocations'='{}'::jsonb or
       (new.current_doc->'allocations'=old.current_doc->'allocations' and new.current_doc->'valuation'=old.current_doc->'valuation'))
  then return new; end if;
  raise exception 'reservation lacks independently reviewed stable coverage';
 end if;
 perform require_integer_priced_coverage(new.current_doc);
 return new;
end $$;

create function scoringrc.check_mixed_coverage() returns trigger
language plpgsql set search_path=pg_catalog,scoringrc as $$
declare supported jsonb;
begin
 if not exists(select from reservation_reconciliations where seq is not null) then
  if new.body->>'operation'='withdraw' and new.successor_exact='0/1' and exists (
   select from quotes q where q.id=new.quote_id and q.body->'supported_atoms'='[]'::jsonb
      and q.body->'atoms'=(select jsonb_agg(a.atom order by a.atom collate "C") from atom_interlock a
                      where a.lane='exact-rc' and a.canonical_owner=new.effect_id)
  ) then return new; end if;
  raise exception 'reservation lacks independently reviewed stable coverage';
 end if;
 if new.successor_exact='0/1' then return new; end if;
 select q.body->'supported_atoms' into supported from quotes q where q.id=new.quote_id;
 if exists(select from jsonb_array_elements_text(supported) a join reservation_retirements r on r.atom=a)
 then raise exception 'retired historical reservation cannot be reactivated'; end if;
 if new.body->>'operation' not in ('establish','grow','correction') then return new; end if;
 perform require_exact_priced_coverage(supported,new.effect_id,case when new.body->>'operation'='grow' then new.seq end);
 return new;
end $$;

create trigger rc_mixed_additionality before insert on scoringrc.commands
 for each row execute function scoringrc.check_mixed_coverage();

revoke execute on function scoringrc.qualify_reservations(jsonb),scoringrc.approve_reservations(jsonb),
 scoringrc.reconcile_reservations(jsonb),scoringrc.claim_reservation_components(text,text,text,text[]),
 scoringrc.require_disjoint_coverage(jsonb),scoringrc.require_integer_priced_coverage(jsonb),
 scoringrc.require_exact_priced_coverage(jsonb,text,integer),scoringrc.guard_mixed_reservation(),
 scoringrc.check_mixed_coverage(),scoringrc.check_mixed_integer_coverage() from public;

grant execute on function scoringrc.qualify_reservations(jsonb) to l3_qualification;
grant execute on function scoringrc.approve_reservations(jsonb) to l3_authority;
grant execute on function scoringrc.reconcile_reservations(jsonb) to l3_writer;
reset role;
grant usage on schema scoring4 to scoringrc_storage;
grant select(current_doc) on scoring4.works to scoringrc_storage;
create trigger rc_mixed_integer_coverage before insert or update of current_doc on scoring4.works
 for each row execute function scoringrc.check_mixed_integer_coverage();
create trigger rc_mixed_reservation before insert on scoringrc.atom_interlock
 for each row execute function scoringrc.guard_mixed_reservation();
commit;
