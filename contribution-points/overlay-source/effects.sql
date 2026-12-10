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
