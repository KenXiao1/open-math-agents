-- Install after the mixed-reservation overlay in the disposable fictional database.
begin;
set local role scoringrc_storage;
set local search_path=pg_catalog,scoringrc;

create table scoringrc.priority_guarded_effects(
 effect_id scoringrc.key primary key references scoringrc.effects,
 baseline_head scoringrc.key not null references scoringrc.commands
);
create table scoringrc.priority_correction_packets(
 command_id scoringrc.key primary key,
 packet jsonb not null,
 approved boolean not null default false
);

create function scoringrc.guard_priority_effect(id text, prior text) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
begin
 perform lock_effects(array[id]);
 if not exists(select from effects e where e.id=$1 and e.head=$2
   and e.id like 'fixture:priority-%' and e.scope like 'fixture:priority-%')
 then raise exception 'exact disposable priority effect and baseline required'; end if;
 insert into priority_guarded_effects values($1,$2);
 return true;
end $$;

create function scoringrc.qualify_priority_correction(p jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
declare c jsonb := p#>'{proposal,command}'; q jsonb := p#>'{proposal,quote}'; id text := c->>'command_id';
 nascent jsonb := q->'priority_correction';
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>46592
 or not(p ?& array['proposal','approval','authorityBasis']) or p-array['proposal','approval','authorityBasis']<>'{}'::jsonb
 or not coalesce(p->>'approval' ~ '^[0-9a-f]{64}$' and p->>'authorityBasis' ~ '^[0-9a-f]{64}$',false)
 or jsonb_typeof(c) is distinct from 'object' or jsonb_typeof(q) is distinct from 'object'
 or quote_digest(q) is distinct from c->>'quote_sha256'
 or c->>'operation' is distinct from 'correction' or q->>'operation' is distinct from 'correction'
 or c->>'quote_id' is distinct from q->>'quote_id' or id is null or id not like 'fixture:priority-%'
 or not exists(select from priority_guarded_effects g where g.effect_id=c->>'effect_id')
 or not coalesce(nascent ?& array['decision','booked','pricing','pricingAt','component','credited','rightful','original','mode',
    'historicalPolicy','replacementPolicy','rule','exactReversed','exactReplacement','retained','oldAllocations','exactCollectiveDelta',
    'displacedOriginal','reservationBasis','evidenceCut','installation','population'],false)
 then raise exception 'exact independently qualified priority packet required'; end if;
 insert into priority_correction_packets values(id,p);
 return true;
end $$;

create function scoringrc.approve_priority_correction(p jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
begin
 update priority_correction_packets x set approved=true
 where x.command_id=p#>>'{proposal,command,command_id}' and x.packet=p;
 if not found then raise exception 'exact independently qualified priority packet required'; end if;
 return true;
end $$;

create function scoringrc.require_priority_correction() returns trigger
language plpgsql security definer set search_path=pg_catalog,scoringrc as $$
declare p jsonb; q jsonb; prior_quote jsonb; audit jsonb; e effects;
 component text; coverage text[]; historical_policy text;
begin
 if new.body->>'operation' not in ('correction','withdraw') or
   not exists(select from priority_guarded_effects g where g.effect_id=new.effect_id) then return new; end if;
 select packet into p from priority_correction_packets where command_id=new.id and approved;
 if not found or p#>'{proposal,command}' is distinct from new.body
 then raise exception 'independent exact priority correction approval unavailable'; end if;
 select body into q from quotes where id=new.quote_id;
 if p#>'{proposal,quote}' is distinct from q then raise exception 'priority correction quote mismatch'; end if;
 select * into e from effects where id=new.effect_id;
 select qq.body into prior_quote from commands cc join quotes qq on qq.id=cc.quote_id where cc.id=new.predecessor;
 audit:=q->'priority_correction';
 component:=audit->>'component';
 select pcp.packet#>>'{proposal,quote,priority_correction,replacementPolicy}' into historical_policy
 from priority_correction_packets pcp join commands committed on committed.id=pcp.command_id
 join quotes qq on qq.id=committed.quote_id
 where pcp.approved and committed.effect_id=new.effect_id and committed.seq<new.seq
   and pcp.packet#>'{proposal,command}'=committed.body and pcp.packet#>'{proposal,quote}'=qq.body
 order by committed.seq desc limit 1;
 historical_policy:=coalesce(historical_policy,e.policy_id);
 select array_agg(r.component order by r.component collate "C") into coverage
 from reservation_components r where r.lane='exact-rc' and r.canonical_owner=e.id;
 if not coalesce(component ~ '^[0-9a-f]{64}$',false) or coverage is distinct from array[component]
 or not exists(select from reservation_representations r
    where r.atom=any(e.supported_atoms) and component=any(r.components))
 or q->'supported_atoms' is distinct from to_jsonb(e.supported_atoms)
 or q->'atoms' is distinct from prior_quote->'atoms'
 or e.allocations is distinct from audit->'oldAllocations'
 or e.allocations is distinct from jsonb_build_object(audit->>'credited',audit->>'exactReversed')
 or new.body->'allocations' is distinct from jsonb_build_object(audit->>'rightful',audit->>'exactReplacement')
 or audit->>'credited' is not distinct from audit->>'rightful'
 or new.previous_exact is distinct from exact(audit->>'exactReversed')
 or new.successor_exact is distinct from exact(audit->>'exactReplacement')
 or q->>'delta' is distinct from audit->>'exactCollectiveDelta'
 or historical_policy is distinct from audit->>'historicalPolicy'
 or not coalesce(
   (audit->>'mode'='ownership-only' and audit->>'historicalPolicy'=audit->>'replacementPolicy' and new.previous_exact=new.successor_exact)
   or (audit->>'mode'='entitlement-replacement' and audit->>'historicalPolicy'<>audit->>'replacementPolicy'),false)
 or exists(select from jsonb_array_elements(audit->'retained') x
   where not exists(select from commands h where h.id=x->>'head' and h.effect_id=x->>'effect' and h.effect_id<>e.id))
 then raise exception 'priority correction does not bind the exact separately reserved historical allocation'; end if;
 return new;
end $$;

create trigger original_priority_correction before insert on scoringrc.commands
 for each row execute function scoringrc.require_priority_correction();

grant execute on function scoringrc.guard_priority_effect(text,text) to l3_setup;
grant execute on function scoringrc.qualify_priority_correction(jsonb) to l3_qualification;
grant execute on function scoringrc.approve_priority_correction(jsonb) to l3_authority;
commit;
