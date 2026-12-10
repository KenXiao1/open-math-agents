"""Generate reviewable exact successor DDL from the pinned unmodified V4 base."""
from pathlib import Path
from hashlib import sha256
import re
import sys
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[1]
V4_SQL_SHA256="aed26013fbd527db3e0a79a4620ca7067f9c5c9c253054a67757f957c344556b"


def once(s, old, new):
    if s.count(old)!=1:
        raise ValueError(f'not one exact transform location: {old[:110]!r}, {s.count(old)}')
    return s.replace(old,new,1)


def routine(s, name):
    v=re.findall(rf"create function scoring4\.{name}\([^\n]*\).*?\n\$\$;",s,re.S)
    if len(v)!=1:
        raise ValueError(f'cannot identify exact base function {name}: {len(v)}')
    return v[0]


def overlay_sql(v4_source_path=ROOT/'scoring-completion-v4/ledger/ledger.sql'):
    source=Path(v4_source_path).read_bytes()
    if sha256(source).hexdigest()!=V4_SQL_SHA256:
        raise ValueError('exact frozen V4 SQL mismatch')
    s=source.decode('utf-8')
    original_shape=routine(s,'shape_change')
    legacy_shape=once(original_shape,'create function','create or replace function')
    legacy_shape=once(legacy_shape,"'author','earlier-author'", "'author','earlier-author','original-author','subsequent-improver'")
    shaped=once(legacy_shape,'create or replace function','create function')
    # Preserve the original ABI; create one internal validated overload whose
    # only skin is a participant roster allowed by the same exact expansion.
    shaped=once(shaped,'shape_change(c jsonb)','shape_change(c jsonb, v5_new_people text[])')
    shaped=once(shaped,"from scoring4.participants p where p.id=v->>'participant') then",
                        "from scoring4.participants p where p.id=v->>'participant') and not ((v->>'participant')=any(v5_new_people)) then")
    shaped=once(shaped,"from scoring4.participants p where p.id=s) then",
                        "from scoring4.participants p where p.id=s) and not (s=any(v5_new_people)) then")
    shape=routine(s,'shape')
    shape=once(shape,'create function','create or replace function')
    shape=once(shape,"('book','support','reprice','ownership','withdraw','restore-display')",
                    "('book','support','reprice','ownership','withdraw','restore-display','expand')")
    shape=once(shape,"for c in select value from jsonb_array_elements(p->'changes') loop perform scoring4.shape_change(c); end loop;",
        """if p->>'kind'='expand' then
  perform scoring4.v5_shape_expansion(p);
  for c in select value from jsonb_array_elements(p->'changes') loop
     perform scoring4.shape_change(c,scoring4.v5_id_list(p->'supportCheckpoint'->'participants',64));
  end loop;
 else
  for c in select value from jsonb_array_elements(p->'changes') loop perform scoring4.shape_change(c);end loop;
 end if;""")
    shape=once(shape,"if p->>'kind' in ('book','support') then\n  if not scoring4.keys(h,array['cut','predecessor','complete','evidence','coverageByWork']) or",
        """if p->>'kind' in ('book','support','expand') then
  if (p->>'kind'<>'expand' and not scoring4.keys(h,array['cut','predecessor','complete','evidence','coverageByWork'])) or""")
    apply=routine(s,'apply')
    apply=once(apply,'create function','create or replace function')
    apply=once(apply,"economy_reconciled boolean; pending_movements",
        "economy_reconciled boolean; old_members jsonb; is_new boolean; pending_movements")
    apply=once(apply,"if not found or phead is distinct from p->'scopePredecessors'->>s then raise exception 'scope predecessor mismatch';end if;",
        """if not found then
    if kind<>'expand' or not (checkpoint->'introducedScopes' ? s) then
      raise exception 'scope predecessor mismatch';
    end if;
   elsif phead is distinct from p->'scopePredecessors'->>s then
     raise exception 'scope predecessor mismatch';
   end if;""")
    apply=once(apply,"if kind in ('book','support') then","if kind in ('book','support','expand') then")
    apply=once(apply,"if kind='reprice' and exists(","""if kind='expand' then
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
 if kind='reprice' and exists(""")
    # Keep global reservation ordering, including new work additions.
    apply=once(apply,"if kind='book' then\n  if exists(select 1", "if kind in ('book','expand') then\n  if exists(select 1")
    apply=once(apply,"cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z group by z having count(*)>1)",
        """cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z
   where kind='book' or not exists(select from scoring4.works we where we.work=ch->>'work')
   group by z having count(*)>1)""")
    apply=once(apply,"cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z order by 1 loop",
        """cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z
   where kind='book' or not exists(select from scoring4.works we where we.work=ch->>'work')
   order by 1 loop""")
    apply=once(apply,"cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z join scoring4.reservations r on r.atom=z) then",
        """cross join lateral jsonb_array_elements_text(ch->'support'->'reserved') z join scoring4.reservations r on r.atom=z
   where kind='book' or not exists(select from scoring4.works we where we.work=ch->>'work')) then""")
    apply=once(apply,"if kind='book' then\n   if present then","if kind='book' or (kind='expand' and not present) then\n   if present then")
    apply=once(apply,"if present then raise exception 'initial booking requires new exact work';end if;",
        """if present then raise exception 'initial booking requires new exact work';end if;
   if kind='expand' and (c->'valuation'<>'null'::jsonb or booked_alloc<>'{}'::jsonb) then
     raise exception 'new expansion is factual/unpriced and cannot book monetary value';
   end if;""")
    apply=once(apply,"if kind<>'support' and (c->'roles'", "if kind not in ('support','expand') and (c->'roles'")
    apply=once(apply,"if kind='support' and not ((c->'roles')", "if kind in ('support','expand') and not ((c->'roles')")
    apply=once(apply,"before_alloc:=coalesce(before_alloc,'{}');\n   booked_alloc:=c->'allocations';",
        """is_new:=not found;
   before_alloc:=coalesce(before_alloc,'{}');
   booked_alloc:=c->'allocations';""")
    apply=once(apply,"if kind in ('book','reprice') then", "if kind in ('book','reprice') or (kind='expand' and is_new) then")
    apply=once(apply,"elsif kind='support' and (not", "elsif kind in ('support','expand') and (not")
    apply=once(apply,"if kind='book' then\n    insert into scoring4.works",
        "if kind='book' or (kind='expand' and is_new) then\n    insert into scoring4.works")
    apply=once(apply,"update scoring4.domains d set head=cid",
        """if kind='expand' then perform scoring4.v5_after_expansion(p,old_members);end if;
 update scoring4.domains d set head=cid""")
    person=routine(s,'person_record')
    person=once(person,'create function','create or replace function')
    person=once(person,'select case when person_id is null then raw else','select scoring4.v5_person_effects(case when person_id is null then raw else')
    person=once(person,'   ) end;','   ) end,person_id);')
    return '\n'.join([
        '-- Generated V5 core overlay. Fictional disposable review only; never install on operational databases.',
        'begin; set local role scoring4_storage;',
        (HERE/'expansion.sql').read_text(),(HERE/'effects.sql').read_text(),
        legacy_shape,shaped,shape,apply,person,'commit;',''])


if __name__=='__main__':
    print(overlay_sql(*sys.argv[1:]),end='')
