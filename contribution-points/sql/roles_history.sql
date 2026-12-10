-- V5 additive fictional-attribution and complete-history layer. Existing
-- V4 economic journal, work support, reservations and native obligations
-- are read only. Apply solely to the isolated scoring-review candidate.
begin;
create schema scoring5_roles authorization scoring4_storage;
revoke all on schema scoring5_roles from public;
grant usage on schema scoring5_roles to l3_qualification,l3_authority,l3_writer,l3_reader;
set local role scoring4_storage;
alter default privileges revoke execute on functions from public;

create table scoring5_roles.qualifications (
 id text primary key, body jsonb not null
);
create table scoring5_roles.decisions (
 id text primary key references scoring5_roles.qualifications,
 body jsonb not null
);
create table scoring5_roles.events (
 id text primary key references scoring5_roles.decisions,
 domain text not null references scoring4.domains,
 scope text not null references scoring4.scopes,
 work text not null references scoring4.works,
 seq bigint not null check(seq>0),
 slot text not null,
 body jsonb not null,
 unique(domain,seq)
);
create index role_work_slot on scoring5_roles.events(domain,work,slot,seq desc);
create table scoring5_roles.role_heads (
 domain text primary key references scoring4.domains,
 id text not null references scoring5_roles.events,
 seq bigint not null
);
create table scoring5_roles.serving (
 domain text not null references scoring4.domains,
 accounting_cut text not null references scoring4.commands,
 role_cut text not null references scoring5_roles.events,
 primary key(domain,accounting_cut,role_cut)
);

create function scoring5_roles.slot(x jsonb) returns text
language sql immutable set search_path=pg_catalog,scoring5_roles as $$
 select encode(sha256(convert_to('fictional-v5-role-slot:'||x::text,'UTF8')),'hex');
$$;
create function scoring5_roles.valid_claim(x jsonb) returns void
language plpgsql stable set search_path=pg_catalog,scoring5_roles as $$
begin
 if not scoring4.keys(x,array['participant','role','atoms','evidence']) or
 jsonb_typeof(x->'role') is distinct from 'string' or x->>'role' not in
 ('author','coauthor','earlier-author','formalizer','researcher','adapter','reviewer','verifier','integrator','submitter','observer') then
  raise exception 'invalid factual role';
 end if;
 perform scoring4.require_id(x->'participant');perform scoring4.require_hex(x->'evidence');
 perform scoring4.require_set(x->'atoms');
 if x->'atoms'='[]'::jsonb then raise exception 'role requires exact nonempty effect set';end if;
 if not exists(select from scoring4.participants p where p.id=x->>'participant') then
  raise exception 'unadmitted factual participant';
 end if;
end
$$;
create function scoring5_roles.check_body(x jsonb) returns void
language plpgsql stable set search_path=pg_catalog,scoring5_roles as $$
declare k text;
begin
 if octet_length(x::text)>33000 or not scoring4.keys(x,array['id','domain','scope','work','accountingCut','workHead',
 'rolePredecessor','eventPredecessor','slot','previous','claim','action','evidence']) then raise exception 'invalid exact role-transition body';end if;
 foreach k in array array['id','domain','scope','work','accountingCut','workHead'] loop perform scoring4.require_id(x->k);end loop;
 foreach k in array array['rolePredecessor','eventPredecessor'] loop perform scoring4.require_id(x->k,true);end loop;
 perform scoring4.require_hex(x->'slot');perform scoring4.require_hex(x->'evidence');
 if jsonb_typeof(x->'action') is distinct from 'string' or x->>'action' not in ('assert','supersede','dispute') then
  raise exception 'unknown factual role transition';
 end if;
 if x->>'action'='assert' then
  if x->'previous'<>'null'::jsonb or x->'eventPredecessor'<>'null'::jsonb then raise exception 'new assertion requires a fresh slot';end if;
 else
  perform scoring5_roles.valid_claim(x->'previous');
 end if;
 perform scoring5_roles.valid_claim(x->'claim');
 if x->>'action'='assert' and x->>'slot'<>scoring5_roles.slot(x->'claim') then raise exception 'new role slot mismatched';end if;
 if x->>'action'='supersede' and x->'claim'=x->'previous' then raise exception 'unchanged assertion cannot supersede itself';end if;
 if x->>'action'='dispute' and x->'claim'<>x->'previous' then raise exception 'dispute must identify exact contested claim';end if;
end
$$;
create function scoring5_roles.qualify(x jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoring5_roles as $$
declare n int;
begin
 perform scoring5_roles.check_body(x);
 insert into scoring5_roles.qualifications values(x->>'id',x) on conflict do nothing;
 get diagnostics n = row_count;
 if n=0 and not exists(select from scoring5_roles.qualifications where id=x->>'id' and body=x) then raise exception 'role qualification identity collision';end if;
 return n=1;
end
$$;
create function scoring5_roles.approve(x jsonb) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoring5_roles as $$
declare n int;
begin
 if not exists(select from scoring5_roles.qualifications where id=x->>'id' and body=x) then raise exception 'no exact independently qualified role body';end if;
 insert into scoring5_roles.decisions values(x->>'id',x) on conflict do nothing;
 get diagnostics n=row_count;
 return n=1;
end
$$;
create function scoring5_roles.apply(x jsonb) returns jsonb
language plpgsql security definer set search_path=pg_catalog,scoring5_roles as $$
declare g scoring4.domains%rowtype; a scoring4.works%rowtype; h scoring5_roles.role_heads%rowtype;
        e scoring5_roles.events%rowtype; prv jsonb;
        s text:=x->>'domain'; part text:=x->>'work'; root text:=x->>'slot'; cid text:=x->>'id'; atseq bigint;
begin
 perform scoring5_roles.check_body(x);
 select * into g from scoring4.domains where id=s for update;
 if not found or current_setting('transaction_isolation')<>'read committed' then raise exception 'require enrolled owned domain and recheck isolation';end if;
 select * into e from scoring5_roles.events where id=cid;
 if found then
  if e.body<>x then raise exception 'role event identity collision';end if;
  return jsonb_build_object('status','committed','replay',true,'roleCut',e.id,'seq',e.seq,'posting',false);
 end if;
 if not exists(select from scoring5_roles.decisions where id=cid and body=x) then raise exception 'no exact authorized role body';end if;
 if x->>'accountingCut' is distinct from g.head or g.seq<>g.projected_seq then raise exception 'role action requires exact current accounting predecessor';end if;
 select * into a from scoring4.works w where w.work=part and w.scope=x->>'scope' and w.domain=s;
 if not found or a.head is distinct from x->>'workHead' or a.current_doc->>'visibility'<>'true' then raise exception 'missing exact authorized current work';end if;
 if not scoring4.arr(x->'claim'->'atoms')<@scoring4.arr(a.current_doc->'support'->'reserved') then raise exception 'role outside exact recorded effect set';end if;
 select * into h from scoring5_roles.role_heads where domain=s;
 if x->>'rolePredecessor' is distinct from h.id then raise exception 'role authority predecessor changed';end if;
 select * into e from scoring5_roles.events ev where ev.domain=s and ev.work=part and ev.slot=root order by ev.seq desc limit 1;
 if x->>'eventPredecessor' is distinct from e.id then raise exception 'role assertion predecessor changed';end if;
 if e.id is null then
  select r into prv from jsonb_array_elements(a.current_doc->'roles') r where scoring5_roles.slot(r)=root;
 else
  prv:=e.body->'claim';
 end if;
 if coalesce(prv,'null'::jsonb) is distinct from x->'previous' then raise exception 'role assertion source mismatch';end if;
 if x->>'action' in ('assert','supersede') and exists(
   select from scoring5_roles.active(s,part,a.current_doc->'roles') t where t.role=x->'claim'
 ) then raise exception 'exact role claim already has an assertion slot';end if;
 atseq=coalesce(h.seq,0)+1;
 insert into scoring5_roles.events values(cid,s,a.scope,part,atseq,root,x);
 insert into scoring5_roles.role_heads values(s,cid,atseq)
 on conflict (domain) do update set id=excluded.id,seq=excluded.seq;
 return jsonb_build_object('status','committed','replay',false,'roleCut',cid,'seq',atseq,'posting',false);
end
$$;
create function scoring5_roles.authorize_current(p_domain text,p_account text,p_role text) returns boolean
language plpgsql security definer set search_path=pg_catalog,scoring5_roles as $$
declare g scoring4.domains%rowtype; h scoring5_roles.role_heads%rowtype;
begin
 select * into g from scoring4.domains where id=p_domain for update;
 if not found or g.head is distinct from p_account or g.seq<>g.projected_seq then raise exception 'role serving requires a coherent exact accounting cut';end if;
 select * into h from scoring5_roles.role_heads where domain=p_domain;
 if not found or h.id is distinct from p_role then raise exception 'role serving requires the exact current role cut';end if;
 insert into scoring5_roles.serving values(p_domain,p_account,p_role) on conflict do nothing;
 return found;
end
$$;

-- Compute authoritative current/disputed slots from original assertions and
-- independently authorized append log in one reader statement snapshot.
create function scoring5_roles.active(domain_id text,work_id text,base jsonb)
returns table(role jsonb,disputed boolean)
language sql stable set search_path=pg_catalog,scoring5_roles as $$
 with latest as (select distinct on (e.slot) e.slot,e.body
   from scoring5_roles.events e where e.domain=domain_id and e.work=work_id
   order by e.slot,e.seq desc)
 select distinct r,false from jsonb_array_elements(base) r
    where not exists(select from latest l where l.slot=scoring5_roles.slot(r))
 union
 select distinct b.body->'claim',b.body->>'action'='dispute' from latest b;
$$;

create function scoring5_roles.member(d text,w text,s text,who text,base jsonb,member_mode text) returns boolean
language sql stable set search_path=pg_catalog,scoring5_roles as $$
 select who is null or
 exists(select from scoring5_roles.active(d,w,base) a where a.role->>'participant'=who)
 or exists(select from scoring4.movements m where m.scope=s and m.work=w and m.participant=who and m.minor>0)
 or (member_mode='all-assertions' and
   (exists(select from jsonb_array_elements(base) q where q->>'participant'=who) or
    exists(select from scoring5_roles.events e where e.domain=d and e.work=w and
       (e.body->'claim'->>'participant'=who or e.body->'previous'->>'participant'=who))));
$$;

create function scoring5_roles.work_view(p jsonb,d text,w text,who text) returns jsonb
language sql stable set search_path=pg_catalog,scoring5_roles as $$
 with active as (select * from scoring5_roles.active(d,w,p->'contributors'))
 select scoring4.person_record(p||jsonb_build_object('contributors',
     coalesce((select jsonb_agg(a.role order by a.role) from active a where not a.disputed),'[]'::jsonb)),who) ||
    jsonb_build_object('disputedRoles',coalesce((select jsonb_agg(a.role order by a.role) from active a
      where a.disputed and (who is null or a.role->>'participant'=who)),'[]'::jsonb),
     'historicalRoleEvidence',exists(select from jsonb_array_elements(p->'contributors') r where who is not null and r->>'participant'=who) or
    exists(select from scoring5_roles.events e where e.domain=d and e.work=w and
       (e.body->'claim'->>'participant'=who or e.body->'previous'->>'participant'=who)));
$$;

create function scoring5_roles.read_history(d text,s text,who text,actor text,lim int,cur jsonb,
   work_selector text,view_kind text,member_mode text,alias_binding text)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,scoring5_roles as $$
declare g scoring4.domains%rowtype; h scoring5_roles.role_heads%rowtype; ctx jsonb; received jsonb;
 state text; records jsonb:='[]'; next_cursor jsonb;
 position_a bigint:=-1; position_b int:=-1; last_text text;
 continuation boolean; pointer jsonb;
begin
 select * into g from scoring4.domains where id=d;
 if not found or (s is not null and not exists(select from scoring4.scopes where id=s and domain=d)) then state:='scope-unavailable';
 elsif lim not between 1 and 32 or lim is null or actor is null or actor!~'^fixture:[a-z0-9][a-z0-9:_-]{0,89}$' or
    alias_binding is null or alias_binding!~'^[0-9a-f]{64}$' or view_kind is null or view_kind not in ('works','journal','movements','roles') or
    member_mode is null or member_mode not in ('current-membership','all-assertions') or
    (view_kind<>'works' and (s is null or work_selector is null)) or
    (work_selector is not null and (s is null or work_selector!~'^fixture:[a-z0-9][a-z0-9:_-]{0,89}$')) then state:='invalid-request';
 elsif who is not null and not exists(select from scoring4.participants where id=who) then state:='identity-unresolved';
 elsif g.head is null or g.seq<>g.projected_seq then state:='projection-lag';
 elsif not scoring4.complete_index(d) then state:='index-incomplete';
 else
  select * into h from scoring5_roles.role_heads where domain=d;
  if h.id is not null and not exists(select from scoring5_roles.serving v
                                     where v.domain=d and v.accounting_cut=g.head and v.role_cut=h.id) then
    state:='authority-unavailable';
  else
   ctx:=jsonb_build_object('v',5,'domain',d,'scope',s,'person',who,'actor',actor,'n',lim,'head',g.head,'seq',g.seq,
                           'role',h.id,'work',work_selector,'view',view_kind,'mode',member_mode,'alias',alias_binding);
   state:='current';
   if cur is not null then
    received:=cur->'context';
    if not scoring4.keys(cur,array['context','seal']) or not scoring4.keys(received,
         array['v','domain','scope','person','actor','n','head','seq','role','work','view','mode','alias','position']) or
         (received-'head'-'seq'-'role'-'position') is distinct from (ctx-'head'-'seq'-'role') or
         (cur->>'seal') is distinct from scoring4.cursor_mac(received) then state:='invalid-cursor';
    elsif (received-'position')<>ctx then state:='stale-cursor';
    else
     if view_kind='works' then last_text:=received->>'position';
     else
      position_a:=(received->'position'->>0)::bigint; position_b:=(received->'position'->>1)::int;
     end if;
    end if;
   end if;
  end if;
 end if;
 if state='current' and view_kind<>'works' and not exists(select from scoring4.projected p
    where p.domain=d and p.scope=s and p.work=work_selector and
    scoring5_roles.member(d,p.work,p.scope,who,p.doc->'contributors',member_mode)) then state:='record-not-available';
 end if;
 if state='current' then
   if view_kind='works' then
    with page as (select x.*,row_number() over(order by x.work collate "C") i from (
      select p.work,p.doc from scoring4.projected p where p.domain=d and (s is null or p.scope=s)
      and (work_selector is null or work_selector=p.work) and (last_text is null or p.work collate "C">last_text collate "C")
      and scoring5_roles.member(d,p.work,p.scope,who,p.doc->'contributors',member_mode)
      order by p.work collate "C" limit lim+1) x)
    select coalesce(jsonb_agg(scoring5_roles.work_view(p.doc,d,p.work,who) order by p.i) filter(where p.i<=lim),'[]'::jsonb),
           to_jsonb(max(p.work collate "C") filter(where p.i<=lim)),count(*)>lim
    into records,pointer,continuation from page p;
    if work_selector is not null and records='[]'::jsonb then state:='record-not-available';end if;
   else
    with entries as (
      select c.seq a,0 b,jsonb_build_object('seq',c.seq,'leg',0,'action',c.body->>'kind','command',c.id) val
      from scoring4.commands c where view_kind='journal' and c.domain=d
       and exists(select from jsonb_array_elements(c.body->'changes') q where q->>'work'=work_selector and q->>'scope'=s)
      union all
      select c.seq,m.leg,jsonb_build_object('seq',c.seq,'leg',m.leg,'command',m.command,'participant',m.participant,
                  'atom',m.atom,'minor',m.minor::text) from scoring4.movements m join scoring4.commands c on c.id=m.command
      where view_kind='movements' and m.scope=s and m.work=work_selector and c.domain=d and (who is null or m.participant=who)
      union all
      select 0::bigint,q.num::int,jsonb_build_object('seq',0,'leg',q.num,'action','ledger-role-assertion','claim',q.r,
        'recordedAccounting',z.seq,'command',z.id)
      from scoring4.projected p cross join lateral jsonb_array_elements(p.doc->'contributors') with ordinality q(r,num)
      left join lateral (select c.seq,c.id from scoring4.commands c where c.domain=d and
        exists(select from jsonb_array_elements(c.body->'changes') a where a->>'work'=p.work and a->>'scope'=p.scope
         and (a->'roles') @> jsonb_build_array(q.r)) order by c.seq limit 1) z on true
      where view_kind='roles' and p.work=work_selector and p.scope=s and p.domain=d and (who is null or q.r->>'participant'=who)
      union all
      select r.seq,0,jsonb_build_object('seq',r.seq,'leg',0,'action',r.body->>'action','command',r.id,
        'evidence',r.body->>'evidence','claim',
        case when who is null or r.body->'claim'->>'participant'=who then r.body->'claim' else null end,
        'previous',case when who is null or r.body->'previous'->>'participant'=who then r.body->'previous' else null end)
      from scoring5_roles.events r where view_kind='roles' and r.domain=d and r.scope=s and r.work=work_selector
        and (who is null or r.body->'claim'->>'participant'=who or r.body->'previous'->>'participant'=who)
    ), page as (
       select e.*,row_number() over(order by e.a,e.b) i from (select * from entries
       where (a,b)>(position_a,position_b) order by a,b limit lim+1) e
    )
    select coalesce(jsonb_agg(p.val order by p.i) filter(where p.i<=lim),'[]'::jsonb),
      (array_agg(jsonb_build_array(p.a,p.b) order by p.i desc) filter(where p.i<=lim))[1],
      count(*)>lim into records,pointer,continuation from page p;
   end if;
   if continuation then
     received:=ctx||jsonb_build_object('position',pointer);
     if scoring4.cursor_mac(received) is null then raise exception 'cursor authority not configured';end if;
     next_cursor:=jsonb_build_object('context',received,'seal',scoring4.cursor_mac(received));
   end if;
 end if;
 return jsonb_build_object('status',state,'records',records,'cursor',next_cursor,'identity',who,'scope',s,'domain',d,'work',work_selector,
   'view',view_kind,'mode',member_mode,'accountingWatermark',g.seq,'projectionWatermark',g.projected_seq,
   'publicationCut',case when state='current' then g.head end,'roleCut',case when state='current' then h.id end,
   'completeAuthorizedScope',state='current' and not coalesce(continuation,false),'officialPoints',null,'posting',false);
end
$$;

reset role;
grant execute on function scoring5_roles.qualify(jsonb) to l3_qualification;
grant execute on function scoring5_roles.approve(jsonb),scoring5_roles.authorize_current(text,text,text) to l3_authority;
grant execute on function scoring5_roles.apply(jsonb) to l3_writer;
grant execute on function scoring5_roles.read_history(text,text,text,text,int,jsonb,text,text,text,text) to l3_reader;
commit;
