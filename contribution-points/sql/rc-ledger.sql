-- Private RC exact entitlement extension, disposable PostgreSQL16.16 only.
-- Native/V5 sources unchanged. The reservation interlock is installed here only.
begin;
create role scoringrc_storage nologin noinherit;
create schema scoringrc authorization scoringrc_storage;
revoke all on schema scoringrc from public;
grant usage on schema scoringrc to l3_setup,l3_qualification,l3_authority,l3_writer,l3_projection,l3_reader;
set local role scoringrc_storage;
set local search_path=pg_catalog,scoringrc;
alter default privileges revoke execute on functions from public;

create domain scoringrc.key as text check(value ~ '^[A-Za-z0-9][A-Za-z0-9:_.@/-]{0,135}$');
create domain scoringrc.local_scope as scoringrc.key check(value ~ '^(fixture|fictional):');
create domain scoringrc.rational as text check(value ~ '^(0|-?[1-9][0-9]{0,35})/[1-9][0-9]{0,35}$');

create function scoringrc.reduced(n numeric,d numeric) returns scoringrc.rational
language plpgsql immutable strict set search_path=pg_catalog,scoringrc as $$
declare g numeric;
begin
 if d<=0 or n<>trunc(n) or d<>trunc(d) then raise exception 'invalid exact rational'; end if;
 g:=gcd(abs(n),d);
 return (div(n,g)::text||'/'||div(d,g)::text)::scoringrc.rational;
end $$;
create function scoringrc.exact(s text) returns scoringrc.rational
language plpgsql immutable strict set search_path=pg_catalog,scoringrc as $$
declare q scoringrc.rational:=s;
begin
 if reduced(split_part(q,'/',1)::numeric,split_part(q,'/',2)::numeric)<>q then
  raise exception 'unreduced exact rational';
 end if;
 return q;
end $$;
create function scoringrc.n(x scoringrc.rational) returns numeric
language sql immutable strict as $$select split_part(x,'/',1)::numeric$$;
create function scoringrc.d(x scoringrc.rational) returns numeric
language sql immutable strict as $$select split_part(x,'/',2)::numeric$$;
create function scoringrc.plus(a scoringrc.rational,b scoringrc.rational) returns scoringrc.rational
language sql immutable strict set search_path=pg_catalog,scoringrc as $$
 select reduced(n(a)*d(b)+n(b)*d(a),d(a)*d(b))
$$;
create function scoringrc.minus(a scoringrc.rational) returns scoringrc.rational
language sql immutable strict set search_path=pg_catalog,scoringrc as $$ select reduced(-n(a),d(a)) $$;
create function scoringrc.compare(a scoringrc.rational,b scoringrc.rational) returns int
language sql immutable strict set search_path=pg_catalog,scoringrc as $$
 select sign(n(a)*d(b)-n(b)*d(a))::int
$$;
create function scoringrc.ties_even(a scoringrc.rational) returns text
language sql immutable strict set search_path=pg_catalog,scoringrc as $$
 select (sign(n(a))*(div(abs(n(a)),d(a))+case
 when 2*mod(abs(n(a)),d(a))>d(a) or
 (2*mod(abs(n(a)),d(a))=d(a) and mod(div(abs(n(a)),d(a)),2)=1)
 then 1 else 0 end))::text
$$;

-- Canonical ASCII JSON commitment, matching the isolated scorer's plain data contract.
-- First bound bytes; actor roles never execute this implementation as a standalone tool.
create function scoringrc.canonical(j jsonb) returns text
language sql immutable strict set search_path=pg_catalog,scoringrc as $$
 select case jsonb_typeof(j)
 when 'object' then '{'||coalesce((select string_agg(to_json(k)::text||':'||canonical(v),',' order by k collate "C") from jsonb_each(j) x(k,v)),'')||'}'
 when 'array' then '['||coalesce((select string_agg(canonical(v),',' order by ord) from jsonb_array_elements(j) with ordinality x(v,ord)),'')||']'
 else j::text end
$$;
create function scoringrc.quote_digest(j jsonb) returns text
language sql immutable strict set search_path=pg_catalog,scoringrc as $$
 select encode(sha256(convert_to(canonical(j),'UTF8')),'hex')
$$;

create table scoringrc.people(id scoringrc.local_scope primary key);
create table scoringrc.effects(
 id scoringrc.key primary key, frame_id scoringrc.key not null, policy_id scoringrc.key not null,
 scope scoringrc.local_scope not null, owner_authority scoringrc.local_scope not null,
 enrolled_atoms text[] not null, head scoringrc.key, revision scoringrc.key, seq integer not null default 0,
 status text not null default 'unrecognized' check(status in ('unrecognized','accrued','partial','withdrawn','reaffirmed')),
 collective_exact scoringrc.rational not null default '0/1', allocations jsonb not null default '{}',
 supported_atoms text[] not null default '{}',
 semantic_head text check(semantic_head~'^[0-9a-f]{64}$'),
 visibility_withdrawn boolean not null default false,
 visibility_revision integer not null default 0
);
create table scoringrc.atom_interlock(
 atom scoringrc.key primary key, lane text not null check(lane in ('integer-v5','exact-rc')), canonical_owner scoringrc.key not null
);
create index scoringrc_reservations_by_owner on scoringrc.atom_interlock(canonical_owner,atom) where lane='exact-rc';
create table scoringrc.quotes(id scoringrc.key primary key, body jsonb not null, sha256 text not null check(sha256~'^[0-9a-f]{64}$'), consumed_by scoringrc.key unique);
create table scoringrc.approvals(
 id scoringrc.key primary key, body jsonb not null, active boolean not null default true,
 requires_withdrawal_revision integer, requires_withdrawal_ref scoringrc.key,
 check((requires_withdrawal_revision is null)=(requires_withdrawal_ref is null))
);
create table scoringrc.commands(
 id scoringrc.key primary key, effect_id scoringrc.key not null references scoringrc.effects,
 seq integer not null, revision scoringrc.key not null, predecessor scoringrc.key references scoringrc.commands,
 quote_id scoringrc.key not null unique references scoringrc.quotes, body jsonb not null,
 previous_exact scoringrc.rational not null, successor_exact scoringrc.rational not null, outcome jsonb not null,
 unique(effect_id,seq),unique(effect_id,revision)
);
create table scoringrc.legs(
 command_id scoringrc.key references scoringrc.commands, leg integer not null,
 effect_id scoringrc.key not null references scoringrc.effects, participant_id scoringrc.local_scope not null references scoringrc.people,
 amount scoringrc.rational not null check(amount<>'0/1'), reverses_command scoringrc.key,
 reverses_leg integer, primary key(command_id,leg),
 foreign key(reverses_command,reverses_leg) references scoringrc.legs,
 check((reverses_command is null)=(reverses_leg is null)), check((amount like '-%')=(reverses_command is not null))
);
create unique index scoringrc_reversal_once on scoringrc.legs(reverses_command,reverses_leg) where reverses_command is not null;
create index scoringrc_effect_legs on scoringrc.legs(effect_id,participant_id,command_id,leg);
create table scoringrc.active_lots(
 effect_id scoringrc.key references scoringrc.effects, participant_id scoringrc.local_scope references scoringrc.people,
 command_id scoringrc.key, leg integer, quantity scoringrc.rational not null check(quantity<>'0/1' and quantity not like '-%'),
 primary key(effect_id,participant_id,command_id,leg), foreign key(command_id,leg) references scoringrc.legs
);
create table scoringrc.visibility_events(
 effect_id scoringrc.key references scoringrc.effects, visibility_revision integer not null,
 predecessor integer not null, head scoringrc.key not null references scoringrc.commands,
 action text not null check(action in ('withdraw','release')), authority_ref scoringrc.key not null,
 primary key(effect_id,visibility_revision), check(visibility_revision=predecessor+1)
);
create table scoringrc.projection_authority(
 effect_id scoringrc.key references scoringrc.effects, head scoringrc.key references scoringrc.commands,
 visibility_revision integer not null, primary key(effect_id,head,visibility_revision)
);
create table scoringrc.projections(
 effect_id scoringrc.key references scoringrc.effects primary key, head scoringrc.key references scoringrc.commands,
 visibility_revision integer not null, document jsonb not null
);
create table scoringrc.linked_effects(effect_id scoringrc.key primary key references scoringrc.effects,group_id scoringrc.key not null,allow_current boolean not null default false);

create function scoringrc.reserve(a text,k text,w text) returns void
language plpgsql set search_path=pg_catalog,scoringrc as $$
begin
 insert into atom_interlock(atom,lane,canonical_owner) values(a,k,w)
 on conflict(atom) do update set atom=excluded.atom
 where atom_interlock.lane=excluded.lane and atom_interlock.canonical_owner=excluded.canonical_owner;
 if not found then raise exception 'exact atom already reserved by another canonical lane or effect'; end if;
end $$;
create function scoringrc.reserve_integer_v5() returns trigger
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
begin
 perform reserve(new.atom,'integer-v5',new.work);
 return new;
end $$;
create function scoringrc.new_person(a text) returns boolean
language sql security definer set search_path=pg_catalog,scoringrc as $$insert into people values(a) returning true$$;
create function scoringrc.atom_list(j jsonb) returns text[]
language plpgsql immutable set search_path=pg_catalog,scoringrc as $$
declare xs text[];
begin
 if jsonb_typeof(j) is distinct from 'array' or jsonb_array_length(j)>64
 or exists(select 1 from jsonb_array_elements(j) x where jsonb_typeof(x)<>'string')
 then raise exception 'invalid or over-budget exact atom roster'; end if;
 select coalesce(array_agg((k::scoringrc.key)::text order by k collate "C"),array[]::text[]) into xs from jsonb_array_elements_text(j) x(k);
 if array(select distinct a from unnest(xs) a order by a) is distinct from xs or array_position(xs,null) is not null then
  raise exception 'noncanonical or duplicate atom roster';
 end if;
 return xs;
end $$;
create function scoringrc.enroll_effect(a text,f text,p text,s text,o text,atoms text[]) returns boolean
language sql security definer set search_path=pg_catalog,scoringrc as $$
 insert into effects(id,frame_id,policy_id,scope,owner_authority,enrolled_atoms)
 values(a,f,p,s,o,atom_list(to_jsonb(atoms))) returning true
$$;

create function scoringrc.qualify_quote(q jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
declare b rational; a rational; dx rational; e effects; at text[]; supported text[];
begin
 if jsonb_typeof(q) is distinct from 'object' or octet_length(q::text)>32768
 or q::text ~ '[^ -~]'
 or not(q ?& array['before_state','after_state','quote_id','frame_id','policy_id','effect_id','scope','revision','operation','baseline','successor','delta','atoms','supported_atoms'])
 or exists(select 1 from unnest(array['quote_id','frame_id','policy_id','effect_id','scope','revision','operation','baseline','successor','delta']) k where jsonb_typeof(q->k) is distinct from 'string')
 or not(jsonb_typeof(q->'before_state')=any(array['null','string']))
 or (q->>'before_state' is not null and q->>'before_state' !~ '^[0-9a-f]{64}$')
 or (q->>'after_state') !~ '^[0-9a-f]{64}$' or jsonb_typeof(q->'after_state') is distinct from 'string'
 or not(
  coalesce(q->>'purpose'='fictional-nonposting' and q->>'source'='independent-typed-arithmetic-controls',false)
  or coalesce(q->>'profile'='lts.nonposting-valued-effect/1' and q->>'realm'='fictional-only'
   and q->'posting'='false'::jsonb
   and q ?& array['prior_quote_id','officialPoints','valuation_authority','allocation_authority','booking_authority','publication_authority']
   and q->'officialPoints'='null'::jsonb and q->'valuation_authority'='null'::jsonb and q->'allocation_authority'='null'::jsonb
   and q->'booking_authority'='null'::jsonb and q->'publication_authority'='null'::jsonb,false))
 or not(q->>'operation'=any(array['establish','grow','correction','withdraw','restate','restatement','reaffirm']))
 then raise exception 'unsupported or out-of-scope quote'; end if;
 b:=exact(q->>'baseline'); a:=exact(q->>'successor'); dx:=exact(q->>'delta');
 if n(b)<0 or n(a)<0 or plus(a,minus(b))<>dx then raise exception 'invalid exact quote delta'; end if;
 select * into e from effects where id=q->>'effect_id';
 if not found or row(e.frame_id,e.policy_id,e.scope) is distinct from row(q->>'frame_id',q->>'policy_id',q->>'scope')
 then raise exception 'quote does not bind enrolled frame, policy, scope and effect'; end if;
 at:=atom_list(q->'atoms');supported:=atom_list(q->'supported_atoms');
 if not at @> supported or not at @> e.enrolled_atoms or (n(a)>0 and cardinality(supported)=0)
 then raise exception 'missing qualified exact atom enrollment or live support'; end if;
 insert into quotes(id,body,sha256) values(q->>'quote_id',q,quote_digest(q));
 return true;
end $$;
create function scoringrc.approve(c jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
begin
 if jsonb_typeof(c) is distinct from 'object' or octet_length(c::text)>12288
 or not(c ?& array['command_id','effect_id','frame_id','policy_id','scope','owner_authority','quote_id','quote_sha256','operation','revision','expected_predecessor','allocations','support_status'])
 or c-array['command_id','effect_id','frame_id','policy_id','scope','owner_authority','quote_id','quote_sha256','operation','revision','expected_predecessor','allocations','support_status','domain_transition_id','allocation_authority'] <> '{}'::jsonb
 or exists(select 1 from unnest(array['command_id','effect_id','frame_id','policy_id','scope','owner_authority','quote_id','quote_sha256','operation','revision','support_status']) k where jsonb_typeof(c->k) is distinct from 'string')
 or not(jsonb_typeof(c->'expected_predecessor')=any(array['null','string']))
 or jsonb_typeof(c->'allocations') is distinct from 'object'
 or exists(select 1 from jsonb_each(c->'allocations') t where jsonb_typeof(t.value) is distinct from 'string')
 or (c?'domain_transition_id' and jsonb_typeof(c->'domain_transition_id') is distinct from 'string')
 or jsonb_typeof(c->'allocation_authority') is distinct from 'string'
 or c->>'quote_sha256' !~ '^[0-9a-f]{64}$'
 then raise exception 'unsupported exact accounting command'; end if;
 if not exists(select 1 from effects e where e.id=c->>'effect_id' and e.owner_authority=c->>'owner_authority'
   and e.scope=c->>'scope' and c->>'allocation_authority'~'^(fictional|fixture):')
 then raise exception 'scope or allocation authority not confirmed'; end if;
 insert into approvals(id,body) values(c->>'command_id',c);
 return true;
end $$;
create function scoringrc.approve_after_withdrawal(c jsonb,v integer,a text) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
begin
 perform lock_effects(array[c->>'effect_id']);
 if not exists(select 1 from effects e join visibility_events w on w.effect_id=e.id and w.visibility_revision=e.visibility_revision
   where e.id=c->>'effect_id' and e.head=c->>'expected_predecessor' and e.visibility_withdrawn and w.head=e.head
   and w.action='withdraw' and w.visibility_revision=v and w.authority_ref=a)
 then raise exception 'exact current independently approved withdrawal event required'; end if;
 perform approve(c);
 update approvals set requires_withdrawal_revision=v,requires_withdrawal_ref=a where id=c->>'command_id';
 return true;
end $$;
create function scoringrc.revoke(a text) returns boolean
language sql security definer set search_path=pg_catalog,scoringrc as $$update approvals set active=false where id=a returning true$$;

create function scoringrc.lock_effects(xs text[]) returns void
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
declare k text;
begin
 if cardinality(xs) not between 1 and 16 then raise exception 'invalid bounded effect lock population'; end if;
 for k in select distinct x collate "C" from unnest(xs) x order by 1
 loop
  perform 1 from effects where id=k for update;
  if not found then raise exception 'effect not enrolled'; end if;
 end loop;
end $$;
create function scoringrc.apply_internal(c jsonb, group_transition text) returns jsonb
language plpgsql set search_path=pg_catalog,scoringrc as $$
declare e effects; q quotes; cmd commands; auth approvals; previous rational; successor rational;
 roster jsonb; total rational:='0/1'; p record; l record; old rational; new rational; mv rational;
 idx integer:=0; movement_cap integer; old_atoms text[]; at text[]; supported text[]; k text;
 op text; status_next text; result jsonb;
begin
 if jsonb_typeof(c) is distinct from 'object' or octet_length(c::text)>12288
 then raise exception 'invalid bounded command'; end if;
 perform lock_effects(array[c->>'effect_id']);
 select * into e from effects where id=c->>'effect_id';
 if group_transition is distinct from c->>'domain_transition_id'
 then raise exception 'linked effect requires an independently authorized group transition'; end if;
 select * into cmd from commands where id=c->>'command_id';
 if found then
  if cmd.body is distinct from c then raise exception 'command ID restatement differs from exact original'; end if;
  return cmd.outcome;
 end if;
 -- Current group authority gates new movements, while an exact prior receipt remains immutable.
 if (exists(select 1 from linked_effects t where t.effect_id=e.id) <> (group_transition is not null)) or
 (group_transition is not null and not exists(select 1 from linked_effects t where t.effect_id=e.id and t.group_id=group_transition))
 then raise exception 'linked effect requires an independently authorized group transition'; end if;
 select * into auth from approvals where id=c->>'command_id' for update;
 if not found or not auth.active or auth.body is distinct from c then raise exception 'exact independent accounting approval unavailable'; end if;
 if auth.requires_withdrawal_revision is not null and
  (not e.visibility_withdrawn or e.visibility_revision<>auth.requires_withdrawal_revision or
   not exists(select 1 from visibility_events v where v.effect_id=e.id and v.visibility_revision=e.visibility_revision
    and v.action='withdraw' and v.authority_ref=auth.requires_withdrawal_ref and v.head=e.head))
 then raise exception 'required exact withdrawal event was superseded'; end if;
 if row(e.frame_id,e.policy_id,e.scope,e.owner_authority,e.head) is distinct from
 row(c->>'frame_id',c->>'policy_id',c->>'scope',c->>'owner_authority',c->>'expected_predecessor')
 then raise exception 'frame, scope, policy, authority or predecessor mismatch'; end if;
 select * into q from quotes where id=c->>'quote_id' for update;
 if not found or q.consumed_by is not null then raise exception 'exact independently qualified unconsumed quote required'; end if;
 if q.sha256 is distinct from c->>'quote_sha256' then raise exception 'exact independently approved quote bytes mismatch'; end if;
 if e.head is not null and q.body->>'before_state' is distinct from e.semantic_head
 then raise exception 'semantic checkpoint predecessor mismatch'; end if;
 if q.body?'prior_quote_id' and q.body->>'prior_quote_id' is distinct from
   (select c0.quote_id from commands c0 where c0.id=e.head)
 then raise exception 'live quote predecessor receipt mismatch'; end if;
 if row(q.body->>'effect_id',q.body->>'frame_id',q.body->>'policy_id',q.body->>'scope',q.body->>'revision') is distinct from
 row(e.id,e.frame_id,e.policy_id,e.scope,c->>'revision')
 then raise exception 'quote identity/commitment mismatch'; end if;
 op:=c->>'operation'; status_next:=c->>'support_status';
 if not(op=q.body->>'operation' or
        (op='correction' and q.body->>'operation'='reaffirm') or
        (op='reaffirm' and q.body->>'operation'=any(array['restate','restatement'])))
 or op not in ('establish','grow','correction','withdraw','restate','restatement','reaffirm')
 then raise exception 'quote transition intent mismatch'; end if;
 previous:=exact(q.body->>'baseline'); successor:=exact(q.body->>'successor');
 if previous<>e.collective_exact then raise exception 'quote baseline does not bind current journal'; end if;
 if (op='establish')<>(e.head is null) then raise exception 'invalid enrollment phase'; end if;
 if e.seq>=128 then raise exception 'economic effect journal budget exceeded'; end if;
 if status_next not in ('accrued','partial','withdrawn','reaffirmed')
 or (op='withdraw' and (successor<>'0/1' or status_next<>'withdrawn'))
 or (status_next='withdrawn' and op<>'withdraw')
 or (op='grow' and (compare(successor,previous)<=0 or status_next not in ('accrued','partial')))
 or (op='establish' and (n(successor)<=0 or status_next not in ('accrued','partial')))
 or (op='reaffirm' and (e.status<>'partial' or status_next<>'reaffirmed' or n(successor)<=0))
 or (status_next='reaffirmed' and op not in ('reaffirm','restate','restatement'))
 then raise exception 'invalid exact ledger support transition'; end if;
 roster:=c->'allocations';
 if (select count(*) from jsonb_object_keys(roster))>16 then raise exception 'participant roster budget exceeded'; end if;
 for p in select * from jsonb_each_text(roster) order by key collate "C"
 loop
  new:=exact(p.value);
  if new is null or n(new)<=0 or not exists(select 1 from people x where x.id=p.key)
  then raise exception 'allocation requires positive exact accrual by enrolled immutable participant'; end if;
  total:=plus(total,new);
 end loop;
 if total<>successor then raise exception 'participant allocations do not reconcile with collective quote'; end if;
 if op in ('restate','restatement','reaffirm') and (roster<>e.allocations or previous<>successor)
 then raise exception 'restatement and reaffirmation cannot move entitlement'; end if;
 if op in ('restate','restatement') and e.status<>status_next then raise exception 'restatement cannot change accounting support status'; end if;
 at:=atom_list(q.body->'atoms'); supported:=atom_list(q.body->'supported_atoms');
 select coalesce(array_agg(atom::text order by atom collate "C"),array[]::text[]) into old_atoms from atom_interlock where lane='exact-rc' and canonical_owner=e.id;
 if not at @> old_atoms then raise exception 'historical exact reservations cannot disappear'; end if;
 if op='withdraw' and cardinality(supported)>0 then raise exception 'withdrawal cannot claim surviving support for the same economic atom'; end if;
 for k in select unnest(at)
 loop
  perform reserve(k,'exact-rc',e.id);
 end loop;
 -- Insert journal identity before legs; any later failure rolls back the complete transaction.
 result:=jsonb_build_object('status','accepted_fictional_accrual','head',c->>'command_id','revision',c->>'revision',
  'operation',op,'sequence',e.seq+1,'collective_exact',successor,'previous_exact',previous,'posted',false,'official_points',null);
 insert into commands values(c->>'command_id',e.id,e.seq+1,c->>'revision',e.head,q.id,c,previous,successor,result);
 select count(*) into movement_cap from legs where effect_id=e.id;
 for p in select x.key from jsonb_object_keys(e.allocations||roster) x(key) order by key collate "C"
 loop
  old:=coalesce(exact(e.allocations->>p.key),'0/1'); new:=coalesce(exact(roster->>p.key),'0/1');
  if old=new then continue; end if;
  if op='grow' and compare(new,old)<0 then raise exception 'growth cannot redistribute prior exact lots'; end if;
  if op in ('grow','establish') then mv:=plus(new,minus(old));
  else
   for l in select a.* from active_lots a join commands x on x.id=a.command_id
    where a.effect_id=e.id and a.participant_id=p.key order by x.seq,a.leg
   loop
    idx:=idx+1;
    insert into legs values(c->>'command_id',idx,e.id,p.key,minus(l.quantity),l.command_id,l.leg);
   end loop;
   delete from active_lots a where a.effect_id=e.id and a.participant_id=p.key;
   mv:=new;
  end if;
  if mv<>'0/1' then
   if (select count(*) from active_lots a where a.effect_id=e.id and a.participant_id=p.key)>=64
   then raise exception 'active exact lot budget exceeded'; end if;
   idx:=idx+1;
   insert into legs values(c->>'command_id',idx,e.id,p.key,mv,null,null);
   insert into active_lots values(e.id,p.key,c->>'command_id',idx,mv);
  end if;
 end loop;
 if movement_cap+idx>2048 then raise exception 'effect movement budget exceeded'; end if;
 result:=result||jsonb_build_object('movement_count',idx);
 update commands set outcome=result where id=c->>'command_id';
 update quotes set consumed_by=c->>'command_id' where id=q.id;
 update effects set head=c->>'command_id',revision=c->>'revision',seq=e.seq+1,status=status_next,
  collective_exact=successor,allocations=roster,supported_atoms=supported,semantic_head=q.body->>'after_state' where id=e.id;
 return result;
end $$;
create function scoringrc.apply(c jsonb) returns jsonb
language sql security definer set search_path=pg_catalog,scoringrc as $$
 select apply_internal(c,null)
$$;
create function scoringrc.apply_many(cs jsonb, transition_id text) returns jsonb
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
declare c jsonb; ret jsonb:='[]'; ids text[];
begin
 if transition_id is null or jsonb_typeof(cs) is distinct from 'array' or octet_length(cs::text)>196608
 or jsonb_array_length(cs) not between 1 and 16 then raise exception 'invalid bounded linked accounting transition'; end if;
 select array_agg(x->>'effect_id') into ids from jsonb_array_elements(cs) x;
 if cardinality(ids)<>(select count(distinct k) from unnest(ids) k) then raise exception 'duplicate or missing linked effect'; end if;
 perform lock_effects(ids);
 for c in select v from jsonb_array_elements(cs) x(v) order by v->>'effect_id' collate "C"
 loop
  ret:=ret||jsonb_build_array(apply_internal(c,transition_id));
 end loop;
 return ret;
end $$;

create function scoringrc.current_document(e effects) returns jsonb
language sql stable set search_path=pg_catalog,scoringrc as $$
 select jsonb_build_object(
 'serve_status','current','effect_id',e.id,'scope',e.scope,'frame_id',e.frame_id,'policy_id',e.policy_id,
 'head',e.head,'revision',e.revision,'visibility_revision',e.visibility_revision,'status',e.status,
 'collective_exact',e.collective_exact,'supported_atoms',e.supported_atoms,'posted',false,'genuine_earned',null,
 'whole_units_are_display_only',true,'profile','lts.fictional-exact-entitlement/1',
 'participants',(select coalesce(jsonb_agg(jsonb_build_object('participant_id',key,'accrued_exact',value,
    'whole_accrued',div(n(exact(value)),d(exact(value)))::text,
    'fractional_carry',reduced(mod(n(exact(value)),d(exact(value))),d(exact(value))),
    'authorized_realization','0/1','posted',false) order by key collate "C"),'[]')
   from jsonb_each_text(e.allocations)),
 'history',(select coalesce(jsonb_agg(jsonb_build_object('operation',c.body->>'operation','command_id',c.id,'revision',c.revision,
    'previous_exact',c.previous_exact,'successor_exact',c.successor_exact,'quote_id',c.quote_id,
    'legs',(select coalesce(jsonb_agg(jsonb_build_object('participant_id',l.participant_id,'exact',l.amount,
      'reverses_command',l.reverses_command,'reverses_leg',l.reverses_leg,'leg',l.leg) order by l.leg),'[]')
      from legs l where l.command_id=c.id)) order by c.seq),'[]')
   from commands c where c.effect_id=e.id)
 )
$$;
create function scoringrc.approve_projection(id text,h text,v integer) returns boolean
language sql security definer set search_path=pg_catalog,scoringrc as $$
 insert into projection_authority select e.id,e.head,e.visibility_revision from effects e
 where e.id=$1 and e.head=$2 and e.visibility_revision=$3 and not e.visibility_withdrawn
 on conflict do nothing returning true
$$;
create function scoringrc.withdraw_visibility_bound(id text,h text,v integer,a text) returns boolean
language sql security definer set search_path=pg_catalog,scoringrc as $$
 with changed as (
   update effects e set visibility_withdrawn=true,visibility_revision=e.visibility_revision+1
   where e.id=$1 and e.head=$2 and e.visibility_revision=$3 and not e.visibility_withdrawn
   returning e.id,e.head,e.visibility_revision
 )
 insert into visibility_events select id,visibility_revision,$3,head,'withdraw',$4 from changed returning true
$$;
create function scoringrc.withdraw_visibility(id text,h text,v integer) returns boolean
language sql security definer set search_path=pg_catalog,scoringrc as $$
 select withdraw_visibility_bound($1,$2,$3,'fixture:independent-visibility-withdrawal')
$$;
create function scoringrc.release_visibility(id text,h text,v integer) returns boolean
language sql security definer set search_path=pg_catalog,scoringrc as $$
 with changed as (
   update effects e set visibility_withdrawn=false,visibility_revision=e.visibility_revision+1
   where e.id=$1 and e.head=$2 and e.visibility_revision=$3 and e.visibility_withdrawn
   returning e.id,e.head,e.visibility_revision
 )
 insert into visibility_events select id,visibility_revision,$3,head,'release','fixture:independent-visibility-release' from changed returning true
$$;
create function scoringrc.project(id text,h text,v integer) returns jsonb
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
declare e effects; doc jsonb;
begin
 select * into e from effects a where a.id=$1 for update;
 if not found or e.head is distinct from h or e.visibility_revision<>v or e.visibility_withdrawn or
 exists(select 1 from linked_effects t where t.effect_id=e.id and not t.allow_current) or
 not exists(select 1 from projection_authority p where p.effect_id=e.id and p.head=h and p.visibility_revision=v)
 then raise exception 'current independent exact projection authorization required'; end if;
 doc:=current_document(e);
 insert into projections values(e.id,e.head,e.visibility_revision,doc)
 on conflict(effect_id) do update set head=excluded.head,visibility_revision=excluded.visibility_revision,document=excluded.document;
 return doc;
end $$;
create function scoringrc.read_effect(id text,expected_revision text default null,participant_id text default null) returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,scoringrc as $$
declare e effects; p projections; doc jsonb; hist jsonb;
begin
 select * into e from effects a where a.id=$1;
 if not found or e.head is null then return jsonb_build_object('serve_status','not_available'); end if;
 if exists(select 1 from linked_effects t where t.effect_id=e.id and not t.allow_current) then return jsonb_build_object('serve_status','linked_group_hold'); end if;
 if e.visibility_withdrawn then return jsonb_build_object('serve_status','withdrawn_visibility'); end if;
 if expected_revision is not null and e.revision<>expected_revision then return jsonb_build_object('serve_status','stale_revision'); end if;
 select * into p from projections a where a.effect_id=e.id;
 if not found or row(p.head,p.visibility_revision) is distinct from row(e.head,e.visibility_revision)
 then return jsonb_build_object('serve_status','projection_pending'); end if;
 doc:=p.document;
 if participant_id is not null then
  if not exists(select 1 from people a where a.id=$3) then return jsonb_build_object('serve_status','participant_unresolved'); end if;
  select coalesce(jsonb_agg((h-array['previous_exact','successor_exact','quote_id'])||jsonb_build_object('legs',its.matches) order by ord),'[]')
  into hist from jsonb_array_elements(doc->'history') with ordinality h(h,ord)
  cross join lateral (select jsonb_agg(l order by (l->>'leg')::int) matches
    from jsonb_array_elements(h->'legs') l where l->>'participant_id'=$3) its where its.matches is not null;
  doc:=(doc-array['collective_exact','supported_atoms'])||jsonb_build_object('participants',coalesce((select jsonb_agg(r) from jsonb_array_elements(doc->'participants') r where r->>'participant_id'=$3),'[]'),'history',hist);
 end if;
 return doc;
end $$;

grant execute on function scoringrc.new_person(text),scoringrc.enroll_effect(text,text,text,text,text,text[]) to l3_setup;
grant execute on function scoringrc.qualify_quote(jsonb) to l3_qualification;
grant execute on function scoringrc.approve(jsonb),scoringrc.approve_after_withdrawal(jsonb,int,text),scoringrc.revoke(text),
 scoringrc.approve_projection(text,text,int),scoringrc.withdraw_visibility(text,text,int),
 scoringrc.release_visibility(text,text,int),scoringrc.withdraw_visibility_bound(text,text,int,text) to l3_authority;
grant execute on function scoringrc.apply(jsonb) to l3_writer;
grant execute on function scoringrc.project(text,text,int) to l3_projection;
grant execute on function scoringrc.read_effect(text,text,text) to l3_reader;
reset role;
-- No permission to invoke the bridge directly is granted to V5 users.
-- The native guarded point path and legacy fixture rows never enter this table.
-- Absorb existing V5 authoritative reservations under the same bounded order
-- while writes are fenced. A bad historical row fails the installation, never
-- skips itself. This is a private structural guard, not a native migration.
lock table scoring4.reservations in share row exclusive mode;
select scoringrc.reserve(atom,'integer-v5',work) from scoring4.reservations order by atom collate "C";
create trigger rc_canonical_atom_interlock before insert on scoring4.reservations
 for each row execute function scoringrc.reserve_integer_v5();
commit;
