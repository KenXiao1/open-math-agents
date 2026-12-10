"""Join the existing activation cut and ordinary recognition in one fictional lab."""

from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path
import re
from runpy import run_path
from time import perf_counter

from portable import fixture, jlit, lit

catchup = run_path(str(Path(__file__).with_name('qualify-catchup.py')))
(SQL, ROSTER, INTAKE, VALIDATION, ACCEPTED, digest, event, event_digest, segment_digest,
 statement, open_transaction, expiry_after, prepare, approve, ingest, verification,
 amendment, refusal) = (catchup[name] for name in (
     'SQL', 'ROSTER', 'INTAKE', 'VALIDATION', 'ACCEPTED', 'digest', 'event', 'event_digest',
     'segment_digest', 'statement', 'open_transaction', 'expiry_after', 'prepare', 'approve',
     'ingest', 'verification', 'amendment', 'refusal'))

SHARED = 'fixture:priority-ownership-ledger'
RESIDUAL = 'fixture:priority-ownership-residual'
REPLACEMENT = 'fixture:priority-replacement-ledger'
REPLACEMENT_RESIDUAL = 'fixture:priority-replacement-residual'
EFFECTS = {'ownership': (SHARED, RESIDUAL), 'replacement': (REPLACEMENT, REPLACEMENT_RESIDUAL)}
ALPHA, BETA = 'fixture:priority-alpha', 'fixture:priority-beta'
SIZE = 8192
LEGACY = (
    'scoring4.domains', 'scoring4.scopes', 'scoring4.participants',
    'scoring4.qualifications', 'scoring4.authorizations', 'scoring4.revocations',
    'scoring4.commands', 'scoring4.works', 'scoring4.reservations', 'scoring4.movements',
    'scoring4.dirty', 'scoring4.projected', 'scoring4.members', 'scoring4.publication_events',
    'scoring4.publication_grants', 'scoring4.v5_links', 'scoring4.v5_holds', 'scoring4.v5_routes',
    'scoring4.v5_population_cuts', 'scoring4.v5_effect_authority', 'scoring5_roles.qualifications',
    'scoring5_roles.decisions', 'scoring5_roles.events', 'scoring5_roles.role_heads', 'scoring5_roles.serving',
)


def seed_launch_owed(lab):
    _, (owed, _, _), roster = fixture()
    lab.seed(owed['domain'], owed['changes'][0]['scope'])
    for person in roster:
        lab.ctl('new_participant', 'setup', lit(person))
    lab.ctl('qualify', 'qualification', jlit(owed))
    lab.ctl('approve', 'authority', jlit(owed))
    assert lab.write('apply', 'writer', owed)['posting'] is False


def install_binding(lab):
    legacy = ',\n'.join(f"'{table}', coalesce((select jsonb_agg(to_jsonb(row) order by to_jsonb(row)::text collate \"C\")"
                        f" from {table} row), '[]'::jsonb)" for table in LEGACY)
    legacy += ''.join(f", '{table}', coalesce((select jsonb_agg(to_jsonb(row) order by to_jsonb(row)::text collate \"C\")"
                      f" from {table} row where lane='integer-v5'), '[]'::jsonb)"
                      for table in ('scoringrc.atom_interlock', 'scoringrc.reservation_components'))
    effects = ','.join(lit(effect) for pair in EFFECTS.values() for effect in pair)
    fenced_tables = ','.join((*LEGACY, 'scoringrc.atom_interlock', 'scoringrc.reservation_components',
        'scoringrc.effects', 'scoringrc.projections', 'recognition_read.heads', 'recognition_read.effect_receipts',
        'activation_catchup.intake', 'activation_catchup.source'))
    lab.query(f"""
        begin;
        create table activation_catchup.launch_binding (
            epoch activation_catchup.fixture_id primary key references activation_catchup.epoch,
            identity activation_catchup.pin not null
        );
        create function activation_catchup.launch_legacy() returns jsonb
        language sql stable set search_path = pg_catalog as $$ select jsonb_build_object({legacy}) $$;
        create function activation_catchup.launch_facts() returns jsonb
        language sql stable set search_path = pg_catalog as $$
          with ledger as (
            select e.id, to_jsonb(e) effect, to_jsonb(p) projection,
                   coalesce((select jsonb_agg(jsonb_build_object('command', to_jsonb(c), 'quote', to_jsonb(q),
                            'priorityPacket', to_jsonb(k), 'legs',
                            (select jsonb_agg(to_jsonb(l) order by l.leg) from scoringrc.legs l where l.command_id=c.id))
                            order by c.seq)
                     from scoringrc.commands c join scoringrc.quotes q on q.id=c.quote_id
                     left join scoringrc.priority_correction_packets k on k.command_id=c.id
                     where c.effect_id=e.id), '[]'::jsonb) as journal
            from scoringrc.effects e left join scoringrc.projections p on p.effect_id=e.id
            where e.id in ({effects})
          ), native as (
            select t.effect as id, to_jsonb(h) as head, to_jsonb(p) as publication, to_jsonb(r) as review,
                   recognition_read.journal_status(r.document->'journal') as journal_status,
                   (recognition_read.read_page('receipt', h.receipt, null, 1))->>'fingerprint' as reader_identity,
                   (select jsonb_agg(to_jsonb(history) order by history.revision)
                      from recognition_read.publications history where history.receipt=h.receipt) as history
            from recognition_read.effect_receipts t join recognition_read.heads h on h.receipt=t.receipt
            join recognition_read.publications p on (p.receipt,p.revision)=(h.receipt,h.revision)
            join recognition_read.reviews r on r.id=p.review
            where t.effect in ({effects})
          )
          select jsonb_build_object('legacy', activation_catchup.launch_legacy(),
                   'ledger', (select jsonb_object_agg(id, to_jsonb(l)-'id') from ledger l),
                   'native', (select jsonb_object_agg(id, to_jsonb(n)-'id') from native n),
                   'ordinaryScopeFence', jsonb_build_object(
                     'recognitionHeads', (select jsonb_agg(to_jsonb(h) order by h.receipt collate "C") from recognition_read.heads h),
                     'effectReceipts', (select jsonb_agg(to_jsonb(t) order by t.effect collate "C", t.receipt collate "C") from recognition_read.effect_receipts t),
                     'accountingHeads', (select jsonb_agg(to_jsonb(e) order by e.id collate "C") from scoringrc.effects e),
                     'accountingProjections', (select jsonb_agg(to_jsonb(p) order by p.effect_id collate "C") from scoringrc.projections p)
                   ));
        $$;
        create function activation_catchup.bind_launch_epoch(target activation_catchup.fixture_id,
                     expected activation_catchup.pin) returns activation_catchup.pin
        language plpgsql security definer set search_path = pg_catalog,activation_catchup as $$
        declare facts jsonb := launch_facts();
                journal pin := (select digest(jsonb_object_agg(key,value->'journal')) from jsonb_each(facts->'ledger'));
        begin
          if expected is distinct from digest(facts) or journal is null or not exists (
            select from epoch where id=target and manifest->>'journal'=journal
            and manifest#>>'{{context,protectedLegacy}}'=digest(facts->'legacy')
          ) then
            raise exception 'launch binding does not match the prepared journal and native recognition';
          end if;
          insert into launch_binding values (target, expected);
          return expected;
        end $$;
        create function activation_catchup.read_launch_epoch(cursor_generation bigint, scope text,
                     scope_key activation_catchup.fixture_id, after_item activation_catchup.fixture_id,
                     max_items integer) returns jsonb
        language plpgsql stable security definer set search_path = pg_catalog,activation_catchup as $$
        declare result jsonb := read_epoch(cursor_generation, scope, scope_key, after_item, max_items);
                facts jsonb;
                reconciliation jsonb;
        begin
          if result->>'status'<>'current' then
            return result;
          end if;
          facts := launch_facts();
          if not exists (
            select from launch_binding where epoch=result->>'epoch' and identity=digest(facts)
          ) then
            return jsonb_build_object('status','stale','generation',result->'generation');
          end if;
          if scope='aggregate' then
            select jsonb_agg(jsonb_build_object(
                     'item', n.key, 'receipt', n.value#>'{{head,receipt}}',
                     'disposition', i.disposition, 'recognizedContributor', i.person,
                     'kind', case when n.key in ({lit(SHARED)},{lit(REPLACEMENT)}) then 'overlap' else 'residual' end,
                     'formerContributor', case when i.disposition in ('corrected','withdrawn')
                         then facts->'ledger'->n.key#>'{{journal,0,legs,0,participant_id}}' end,
                     'originalAmount', facts->'ledger'->n.key#>'{{journal,0,quote,body,successor}}',
                     'amount', n.value#>'{{publication,accrual,amount}}'
                   ) order by n.key)
              into reconciliation
              from jsonb_each(facts->'native') n
              join projection p on p.epoch=result->>'epoch' and p.item=n.key
              join intake i using (identity);
            return result || jsonb_build_object('reconciliation', reconciliation);
          end if;
          return result;
        end $$;
        create function activation_catchup.switch_launch_epoch(expected bigint, target activation_catchup.fixture_id,
                     approval activation_catchup.pin, rollback boolean) returns bigint
        language plpgsql security definer set search_path = pg_catalog,activation_catchup as $$
        declare facts jsonb;
                committed bigint;
        begin
          if current_setting('transaction_isolation') <> 'read committed' then
            raise exception 'launch visibility switch requires a current read-committed snapshot';
          end if;
          perform 1 from visibility for update;
          select generation into committed from visibility_history
            where generation=expected+1 and epoch is not distinct from target
              and visibility_history.approval=switch_launch_epoch.approval and
              operation=case rollback when true then 'rollback' when false then 'publish' end;
          if found then
            return committed;
          end if;
          if target is not null then
            -- An in-progress source or journal write leaves this short switch retryable.
            lock table {fenced_tables} in share mode nowait;
            facts := launch_facts();
            if not exists (select from launch_binding where epoch=target and identity=digest(facts)) then
              raise exception 'launch cut no longer matches ordinary native recognition and the exact journal';
            end if;
            if facts->'native' ? {lit(REPLACEMENT)} and (
              (select manifest->'sourcePopulation' from epoch where id=target) is distinct from
                (select jsonb_object_agg(id,jsonb_build_object('coverageAnchor',anchor,'through',through,'identity',head))
                   from source)
              or exists (select from intake i join source s on s.id=i.source where i.position>s.through)
            ) then
              raise exception 'prepared successor no longer covers the verified source frontier';
            end if;
          end if;
          return switch_epoch(expected,target,approval,rollback);
        end $$;
        revoke all on activation_catchup.launch_binding from public;
        revoke execute on function activation_catchup.read_epoch(bigint,text,activation_catchup.fixture_id,
          activation_catchup.fixture_id,integer) from l3_reader;
        revoke execute on function activation_catchup.switch_epoch(bigint,activation_catchup.fixture_id,
          activation_catchup.pin,boolean) from l3_authority;
        revoke all on function activation_catchup.launch_legacy(), activation_catchup.launch_facts(),
          activation_catchup.bind_launch_epoch(activation_catchup.fixture_id,activation_catchup.pin),
          activation_catchup.read_launch_epoch(bigint,text,activation_catchup.fixture_id,activation_catchup.fixture_id,integer),
          activation_catchup.switch_launch_epoch(bigint,activation_catchup.fixture_id,activation_catchup.pin,boolean) from public;
        grant execute on function activation_catchup.read_launch_epoch(bigint,text,activation_catchup.fixture_id,
                       activation_catchup.fixture_id,integer) to l3_reader;
        grant execute on function activation_catchup.bind_launch_epoch(activation_catchup.fixture_id,
                       activation_catchup.pin) to l3_projection;
        grant execute on function activation_catchup.switch_launch_epoch(bigint,activation_catchup.fixture_id,
                       activation_catchup.pin,boolean) to l3_authority;
        commit;
    """, role='admin')


def read(lab, generation=None, scope='aggregate', key=None, after=None, limit=200):
    return json.loads(lab.query(statement('read_launch_epoch', str(generation) if generation is not None else 'null',
                                          lit(scope), lit(key), lit(after), str(limit)), role='reader'))


def append_segment(lab, state, stream, rows):
    prior = state['heads'][stream]
    verify = verification(stream, prior['through'], prior['identity'], rows)
    assert lab.query(ingest(stream, rows), role='writer') == str(len(rows))
    assert lab.query(verify, role='qualification') == 't'
    state['heads'][stream] = {**prior, 'through': rows[-1][0],
                              'identity': segment_digest(stream, prior['through'], prior['identity'], rows)}
    state['rows'][stream].extend(rows)
    return verify


def seed_launch_cut(lab, commit, *, cases):
    """Prepare covered background prefixes before the live fictional recognition lifecycle."""
    if not re.fullmatch(r'[0-9a-f]{40}', commit):
        raise ValueError('launch rehearsal requires an exact source commit')
    started = perf_counter()
    lab.query(SQL.read_text(), role='admin')
    install_binding(lab)
    legacy = json.loads(lab.query(statement('launch_legacy'), role='admin'))
    rows = {r['work'] for r in legacy['scoring4.works']}
    projected = {r['work'] for r in legacy['scoring4.projected']}
    owed = {r['work'] for r in legacy['scoring4.dirty']}
    amounts = {r['work']: r['minor'] for r in legacy['scoring4.movements']}
    assert len(rows) == 2 and len(legacy['scoring4.commands']) == len(amounts) == 2
    assert len(projected) == len(owed) == 1 and projected.isdisjoint(owed) and projected | owed == rows
    assert amounts == dict.fromkeys(rows, 200)
    exact_legacy = digest(legacy)
    reserved = legacy['scoringrc.reservation_components']
    assert {r['canonical_owner'] for r in reserved} == rows
    assert {r['canonical_owner'] for r in legacy['scoringrc.atom_interlock']} == rows
    plans = [plan for priority in cases.values()
             for plan in (priority['booked'], priority['retained'], priority['correction']['proposal'])]
    context = {
        'acceptedSource': ACCEPTED, 'candidateSource': commit,
        'historyScope': digest(['fictional-priority-launch/2', ROSTER, SIZE, exact_legacy]),
        'ownerApprovals': digest([p['command']['owner_authority'] for p in plans]
                                 + [p['correction']['approval'] for p in cases.values()]),
        'policy': digest([p['quote']['policy_id'] for p in plans]),
        'priorityMechanism': digest([[p['witness'], p['asKnown'], p['decision']] for p in cases.values()]),
        'protectedLegacy': exact_legacy,
    }
    lab.query(statement('configure', jlit(ROSTER), jlit(context)), role='setup')
    state = {
        'read_epoch': 'activation_catchup.read_launch_epoch', 'accounting_changed': False,
        'people': (ALPHA, BETA), 'generation': 0, 'cases': cases, 'context': context, 'effects': {},
        'heads': {stream: {'coverageAnchor': pin, 'through': 0, 'identity': pin} for stream, pin in ROSTER.items()},
        'rows': {stream: [] for stream in ROSTER}, 'launch_evidence': {
            'scope': 'fictional ownership and entitlement correction with synthetic coverage', 'posting': False,
            'protectedLegacy': {'pin': exact_legacy, 'fullRows': legacy, 'amounts': amounts, 'earned': sorted(projected),
                                'owed': sorted(owed), 'reserved': reserved},
            'backfill': [], 'phases': {}, 'refusals': {},
        },
    }
    last_verification = {}
    for total in (SIZE // 2, SIZE):
        start = perf_counter()
        for stream_index, stream in enumerate(ROSTER):
            for offset in range(state['heads'][stream]['through'], total // 2, 128):
                batch = []
                for index in range(offset, offset + 128):
                    ordinal = index * 2 + stream_index
                    status = {0: 'pending', 1: 'held'}.get(ordinal, 'recognized')
                    batch.append(event(index + 1, ordinal, 'launch-history', status,
                                       batch=(f'fixture:launch-import-{offset}', index - offset + 1, 128)))
                last_verification[stream] = append_segment(lab, state, stream, batch)
        state['launch_evidence']['backfill'].append({
            'sourceEvents': total, 'seconds': round(perf_counter()-start, 6),
            'heads': {**state['heads']},
        })
    state['last_verification'] = last_verification
    state['launch_evidence']['backfillSetupSeconds'] = round(perf_counter()-started, 6)
    assert read(lab) == {'status': 'legacy', 'generation': 0}
    refusals = state['launch_evidence']['refusals']
    refusal(lab, refusals, 'unfenced_reader_refused',
            statement('read_epoch', 'null', lit('aggregate'), 'null', 'null', '1'), 'reader', 'permission denied')
    refusal(lab, refusals, 'unfenced_switch_refused',
            statement('switch_epoch', '0', 'null', lit(digest(['role refusal'])), 'true'), 'authority', 'permission denied')
    return state


def mark_launch_stale(state, *, lab=None):
    if lab is not None:
        generation = state['generation']
        assert read(lab, generation) == {'status': 'stale', 'generation': generation}
        state['launch_evidence'].setdefault('durableStaleGenerations', []).append(generation)
    state['accounting_changed'] = True


def checked_native_binding(snapshot, state, case, phase):
    priority = state['cases'][case]
    shared_effect, residual_effect = EFFECTS[case]
    proposed = priority['correction']['proposal']
    revision = ('initial', 'corrected', 'withdrawn').index(phase) + 1
    assert digest(snapshot['legacy']) == state['context']['protectedLegacy']
    for effect, plans in ((shared_effect, [priority['booked']] + ([proposed] if revision > 1 else [])),
                          (residual_effect, [priority['retained']])):
        ledger = snapshot['ledger'][effect]
        native = snapshot['native'][effect]
        heads = [plan['command']['command_id'] for plan in plans]
        assert [row['command']['id'] for row in ledger['journal']] == heads
        for row, plan in zip(ledger['journal'], plans):
            command, quote = row['command'], row['quote']
            assert command['body'] == plan['command'] and quote['body'] == plan['quote']
            assert quote['consumed_by'] == command['id'] and quote['sha256'] == command['body']['quote_sha256']
            assert command['outcome']['posted'] is False and command['outcome']['official_points'] is None
        effect_head = ledger['effect']
        assert effect_head['head'] == ledger['projection']['head'] == heads[-1]
        assert effect_head['visibility_revision'] == ledger['projection']['visibility_revision'] == 0
        assert ledger['projection']['document']['posted'] is False and native['journal_status'] == 'current'
        reference = {'effect': effect, 'head': heads[-1], 'visibility': 0}
        assert native['review']['document']['journal'] == reference
        assert digest(native['review']['document']) == native['review']['id'] == native['publication']['review']
        expected_revision = revision if effect == shared_effect else 1
        withdrawn = effect == shared_effect and phase == 'withdrawn'
        assert native['head']['revision'] == native['publication']['revision'] == expected_revision
        assert [p['revision'] for p in native['history']] == list(range(1, expected_revision + 1))
        assert native['publication']['withdrawn'] is withdrawn
        assert native['reader_identity'] == sha256(
            f"{native['head']['receipt']}:{expected_revision}:{'withdrawn' if withdrawn else 'current'}".encode()).hexdigest()
        if withdrawn:
            assert native['publication']['accrual'] is None
        else:
            expected_allocations = plans[-1]['command']['allocations']
            assert effect_head['allocations'] == expected_allocations
            shares = {f"fixture-{p.removeprefix('fixture:')}": v for p, v in expected_allocations.items()}
            assert native['publication']['accrual'] == {'amount': plans[-1]['quote']['successor'], 'shares': shares}
    retained = snapshot['ledger'][residual_effect]['journal'][0]['legs']
    assert [(leg['participant_id'], leg['amount'], leg['reverses_command']) for leg in retained] == [(BETA, '5/7', None)]
    shared = snapshot['ledger'][shared_effect]['journal']
    assert [(leg['participant_id'], leg['amount'], leg['reverses_command']) for leg in shared[0]['legs']] == [(BETA, '7/3', None)]
    if revision > 1:
        assert shared[1]['priorityPacket'] == {'approved': True, 'command_id': proposed['command']['command_id'],
                                              'packet': priority['correction']}
        assert {(leg['participant_id'], leg['amount'], leg['reverses_command'], leg['reverses_leg']) for leg in shared[1]['legs']} == {
            (BETA, '-7/3', shared[0]['command']['id'], 1),
            (ALPHA, '7/3' if case == 'ownership' else '13/5', None, None),
        }
        audit = shared[1]['quote']['body']['priority_correction']
        assert audit['original'] == priority['decision']['winner']['original'] and audit['rightful'] == ALPHA
        assert audit['displacedOriginal'] == priority['decision']['contenders'][1]['original']
        assert audit['retained'] == [{'effect': residual_effect, 'head': priority['retained']['command']['command_id']}]
    assert snapshot['native'][shared_effect]['head']['target'] == snapshot['native'][residual_effect]['head']['target']


def priority_rows(state, case, phase, snapshot):
    position = state['heads'][VALIDATION]['through']
    shared_effect, residual_effect = EFFECTS[case]
    booked_problem = 'fixture:problem-' + snapshot['native'][shared_effect]['head']['target'].lower()
    state['problem'] = booked_problem
    priority = state['cases'][case]
    if phase == 'initial':
        status, owner = 'recognized', BETA
        support, = priority['asKnown']['recognized']
        reference = priority['witness']['evidence'][support['check']]['body']['receipt']
        bindings = [('shared', shared_effect), ('residual', residual_effect)]
    elif phase == 'corrected':
        status, owner, reference = 'corrected', ALPHA, priority['decision']['winner']['original']
        bindings = [('shared', shared_effect)]
    else:
        status, owner, reference = 'withdrawn', ALPHA, priority['decision']['winner']['original']
        bindings = [('shared', shared_effect)]
    result = []
    tag = phase if case == 'ownership' else f'{case}-{phase}'
    for member, (label, effect) in enumerate(bindings, 1):
        prior = state['effects'].get(effect)
        ledger = snapshot['ledger'][effect]
        native = snapshot['native'][effect]
        row = [position + member, f'fixture:launch-{tag}-{label}', f'fixture:launch-{tag}', member,
               len(bindings), effect, 1 if prior is None else prior[6] + 1,
               None if prior is None else event_digest(VALIDATION, prior), status, owner, booked_problem,
               digest([ledger, native, priority['asKnown'] if phase == 'initial' else priority['decision']]),
               reference, None]
        if phase == 'corrected':
            row[13] = ledger['journal'][-1]['priorityPacket']['packet']['approval']
        if phase == 'withdrawn':
            row[13] = digest(['ordinary native scoped withdrawal', native['publication'], native['reader_identity']])
        result.append(row)
        state['effects'][effect] = row
    return result


def scoped_switch(generation, target, approval, rollback=False):
    return statement('switch_launch_epoch', str(generation), lit(target), lit(approval), str(rollback).lower())


def parse_expiry(value):
    # PostgreSQL trims trailing fractional zeroes. Python 3.9 expects three or six from ISO parsing.
    pattern = '%Y-%m-%dT%H:%M:%S.%f%z' if '.' in value else '%Y-%m-%dT%H:%M:%S%z'
    return datetime.strptime(value.replace('Z', '+00:00'), pattern).astimezone(timezone.utc)


def prepare_cut(lab, state, epoch, snapshot, phase, *, admit_late=False, interrupt=False):
    journal = digest({effect: record['journal'] for effect, record in snapshot['ledger'].items()})
    binding = digest(snapshot)
    expiry = min(parse_expiry(expiry_after(3600)), *(parse_expiry(row['publication']['expires_at'])
                                                   for row in snapshot['native'].values())).isoformat()
    heads = {**state['heads']}
    source_rows = {stream: list(rows) for stream, rows in state['rows'].items()}
    approvals = []
    current = {}
    for stream, rows in source_rows.items():
        for row in rows:
            identity = event_digest(stream, row)
            if row[6] > current.get(row[5], (0, None, None))[0]:
                current[row[5]] = (row[6], identity, row[8])
            if row[13]:
                approvals.append([identity, row[13]])
    outstanding = sorted(item for item, (_, _, status) in current.items() if status in ('held', 'pending'))
    disposition = dict(Counter(status for _, _, status in current.values()))
    expected = {
        'schema': 'catchup-activation-manifest/1', 'scope': 'fictional-rehearsal', 'epoch': epoch,
        'posting': False, 'context': state['context'], 'sourcePopulation': heads, 'journal': journal,
        'projection': digest(['catchup-projection/1', [[item, current[item][1]] for item in sorted(current)]]),
        'population': len(current), 'outstanding': outstanding, 'approvedAmendments': sorted(approvals),
        'freshUntil': datetime.fromisoformat(expiry).strftime('%Y-%m-%dT%H:%M:%S.%fZ'),
    }
    prepare_sql = prepare(epoch, {stream: head['through'] for stream, head in heads.items()}, outstanding, expiry, journal)
    bind_sql = statement('bind_launch_epoch', lit(epoch), lit(binding))
    if phase == 'initial':
        wrong_journal = prepare(epoch, {stream: head['through'] for stream, head in heads.items()}, outstanding, expiry,
                                digest(['wrong fictional journal']))
        refusal(lab, state['launch_evidence']['refusals'], 'unbound_manifest_refused',
                'begin isolation level repeatable read;' + wrong_journal + bind_sql + 'commit;',
                'projection', 'launch binding does not match the prepared journal and native recognition')
    if admit_late:
        missing_partition = prepare(epoch, {INTAKE: heads[INTAKE]['through']}, outstanding, expiry, journal)
        refusal(lab, state['launch_evidence']['refusals'], 'successor_missing_partition_refused',
                'begin isolation level repeatable read;' + missing_partition, 'projection',
                'activation does not match the final verified source cuts')
    if interrupt:
        refusal(lab, state['launch_evidence']['refusals'], 'successor_interrupted_projection_rolled_back',
                'begin isolation level repeatable read;' + prepare_sql + bind_sql + 'select 1/0;',
                'projection', 'division by zero')
        assert lab.query(statement('prepared', lit(epoch)), role='authority') == ''
        assert read(lab, state['generation']) == {'status': 'stale', 'generation': state['generation']}
        return None
    with open_transaction(lab, 'projection', 'begin isolation level repeatable read;') as connection:
        if phase == 'initial':
            # This submission and its verifier arrive after the initial snapshot has begun.
            _increment(lab, state, 'during', SIZE)
        if admit_late:
            admit_reordered_intake(lab, state, outstanding, expiry, journal)
        out, err = connection.communicate(prepare_sql + '\n' + bind_sql + '\ncommit;\n', timeout=20)
        assert connection.returncode == 0, err
    receipt, bound = out.strip().splitlines()
    receipt = json.loads(receipt)
    assert bound == binding and receipt == {'manifest': expected, 'identity': digest(expected)}
    return receipt, disposition, binding


def new_intake(state, label, ordinal):
    submission = event(state['heads'][INTAKE]['through'] + 1, ordinal, f'launch-{label}-submission', 'pending')
    checked = event(state['heads'][VALIDATION]['through'] + 1, ordinal, f'launch-{label}-verification', 'recognized',
                    prior=submission, predecessor=event_digest(INTAKE, submission))
    return submission, checked


def _increment(lab, state, label, ordinal):
    submission, checked = new_intake(state, label, ordinal)
    append_segment(lab, state, INTAKE, [submission])
    append_segment(lab, state, VALIDATION, [checked])


@contextmanager
def intake_during_correction(lab, state):
    submission, checked = new_intake(state, 'before-final-barrier', SIZE + 16)
    body = ingest(INTAKE, [submission])
    with open_transaction(lab, 'writer', 'begin;' + body) as connection:
        assert lab.query("select count(*) from activation_catchup.intake where identity="
                         + lit(event_digest(INTAKE, submission)), role='admin') == '0'
        yield
        _, error = connection.communicate('commit;\n', timeout=15)
        assert connection.returncode == 0, error
    head = state['heads'][INTAKE]
    verify = verification(INTAKE, head['through'], head['identity'], [submission])
    assert lab.query(body, role='writer') == '0'
    assert lab.query(verify, role='qualification') == 't'
    state['heads'][INTAKE] = {**head, 'through': submission[0],
        'identity': segment_digest(INTAKE, head['through'], head['identity'], [submission])}
    state['rows'][INTAKE].append(submission)
    append_segment(lab, state, VALIDATION, [checked])
    state['launch_evidence']['concurrentCorrectionIntake'] = {
        'submission': event_digest(INTAKE, submission), 'verification': event_digest(VALIDATION, checked),
        'precommitIsolation': True, 'exactIntakeRetryInserted': 0,
    }


def admit_reordered_intake(lab, state, outstanding, expiry, journal):
    submission, checked = new_intake(state, 'after-final-barrier', SIZE + 17)
    verify = append_segment(lab, state, VALIDATION, [checked])
    cuts = {stream: head['through'] for stream, head in state['heads'].items()}
    no_parent = prepare('fixture:launch-missing-predecessor', cuts, outstanding, expiry, journal)
    refusal(lab, state['launch_evidence']['refusals'], 'successor_delayed_predecessor_refused',
            'begin isolation level repeatable read;' + no_parent, 'projection',
            'missing event predecessor or authorized correction')
    append_segment(lab, state, INTAKE, [submission])
    assert lab.query(ingest(VALIDATION, [checked]), role='writer') == '0'
    assert lab.query(verify, role='qualification') == 'f'
    state['launch_evidence']['reorderedIntake'] = {
        'submission': event_digest(INTAKE, submission), 'verification': event_digest(VALIDATION, checked),
        'verificationArrivedFirst': True, 'exactVerificationRetryInserted': 0,
    }


def note_replacement_initial(lab, state):
    snapshot = json.loads(lab.query(statement('launch_facts'), role='admin'))
    checked_native_binding(snapshot, state, 'replacement', 'initial')
    assert set(snapshot['ledger']) == set(snapshot['native']) == set(EFFECTS['ownership'] + EFFECTS['replacement'])
    append_segment(lab, state, VALIDATION, priority_rows(state, 'replacement', 'initial', snapshot))
    mark_launch_stale(state, lab=lab)


def reconcile_population(lab, state, epoch):
    rows = sorted((stream, row[0], row[5], row[6], row[8], event_digest(stream, row))
                  for stream, entries in state['rows'].items() for row in entries)
    projection = {}
    for _, _, item, revision, _, identity in rows:
        if revision > projection.get(item, (0, None))[0]:
            projection[item] = (revision, identity)
    durable = json.loads(lab.query("""
      select jsonb_agg(jsonb_build_array(source,position,item,revision,disposition,identity)
                       order by source collate "C",position) from activation_catchup.intake;
    """, role='admin'))
    assert durable == [list(row) for row in rows]
    actual = json.loads(lab.query("select jsonb_agg(jsonb_build_array(item,identity) order by item collate \"C\") "
                                  "from activation_catchup.projection where epoch=" + lit(epoch), role='admin'))
    assert actual == [[item, projection[item][1]] for item in sorted(projection)]
    revisions = [
        {'source': stream, 'position': position, 'item': item, 'revision': revision, 'disposition': disposition,
         'event': identity, 'projectedRevision': projection[item][0], 'projectedEvent': projection[item][1]}
        for stream, position, item, revision, disposition, identity in rows if projection[item][0] != revision
    ]
    assert len(rows) == len(projection) + len(revisions)
    return {'eventCensus': digest(rows), 'sourceEvents': len(rows), 'projectedItems': len(projection),
            'supersededRevisions': revisions, 'perSource': dict(Counter(row[0] for row in rows))}


def publish_launch_cut(lab, state, phase):
    """Publish an exact prepared cut after the ordinary writer and native approval complete."""
    started = perf_counter()
    evidence = state['launch_evidence']
    phases = evidence['phases']
    assert phase == ('initial', 'corrected', 'withdrawn', 'replacement-activated')[len(phases)]
    final = phase == 'replacement-activated'
    generation = state['generation']
    refusals = evidence['refusals']
    pointers = []
    snapshot = json.loads(lab.query(statement('launch_facts'), role='admin'))
    checked_native_binding(snapshot, state, 'ownership', 'withdrawn' if final else phase)
    expected_effects = EFFECTS['ownership']
    if final:
        checked_native_binding(snapshot, state, 'replacement', 'corrected')
        expected_effects += EFFECTS['replacement']
    assert set(snapshot['ledger']) == set(snapshot['native']) == set(expected_effects)
    if phase != 'initial':
        previous = next(reversed(phases.values()))
        assert read(lab, generation) == {'status': 'stale', 'generation': generation}
        pointers.append({'staleGeneration': generation, 'epoch': previous['receipt']['manifest']['epoch']})
    if phase == 'corrected':
        for stream, verify in state['last_verification'].items():
            assert lab.query(verify, role='qualification') == 'f', stream
        before = phases['initial']['receipt']
        assert json.loads(lab.query(statement('prepared', lit(before['manifest']['epoch'])), role='authority')) == before
        refusal(lab, refusals, 'journal_mismatch_switch_refused',
                scoped_switch(generation, before['manifest']['epoch'], digest(['rolled reference', before]), True),
                'authority', 'launch cut no longer matches ordinary native recognition and the exact journal')
        recovery = scoped_switch(generation, None, digest(['fictional legacy fallback', before['identity']]), True)
        assert lab.query(recovery, role='authority') == str(generation + 1)
        assert lab.query(recovery, role='authority') == str(generation + 1)
        generation += 1
        assert read(lab) == {'status': 'legacy', 'generation': generation}
        pointers.append({'legacyFallback': generation})
        _increment(lab, state, 'after', SIZE + 1)
    priority_events = priority_rows(state, 'replacement' if final else 'ownership', 'corrected' if final else phase, snapshot)
    if phase == 'initial':
        # An independently labelled background cohort gives the native activation tab a second page.
        first = state['heads'][INTAKE]['through'] + 1
        extra = [event(first + index, SIZE + 2 + index, 'launch-page', 'recognized') for index in range(14)]
        for row in extra:
            row[10] = state['problem']
        append_segment(lab, state, INTAKE, extra)
    append_segment(lab, state, VALIDATION, priority_events)
    for row in priority_events:
        if row[13]:
            lab.query(amendment(VALIDATION, row), role='authority')
    epoch = 'fixture:launch-' + phase
    if final:
        outdated = 'fixture:launch-replacement-before-late-intake'
        stale, _, stale_binding = prepare_cut(lab, state, outdated, snapshot, phase, admit_late=True)
        stale_approval = digest(['bounded fictional launch authorization', stale['identity'], stale_binding])
        lab.query(approve(outdated, stale['identity'], stale_approval), role='authority')
        refusal(lab, refusals, 'successor_source_advanced_switch_refused',
                scoped_switch(generation, outdated, stale_approval), 'authority',
                'prepared successor no longer covers the verified source frontier')
        assert read(lab, generation) == {'status': 'stale', 'generation': generation}
        evidence['supersededPreparedSuccessor'] = stale
        prepare_cut(lab, state, epoch, snapshot, phase, interrupt=True)
    receipt, disposition, binding = prepare_cut(lab, state, epoch, snapshot, phase)
    approval = digest(['bounded fictional launch authorization', receipt['identity'], binding])
    transition = scoped_switch(generation, epoch, approval)
    refusal(lab, refusals, f'{phase}_unapproved_switch', transition, 'authority', 'exact epoch publication approval required')
    lab.query(approve(epoch, receipt['identity'], approval), role='authority')
    if phase == 'initial':
        with open_transaction(lab, 'authority', 'begin;' + transition) as connection:
            assert read(lab) == {'status': 'legacy', 'generation': 0}
            _, error = connection.communicate('select 1/0;\n', timeout=15)
            assert connection.returncode and 'division by zero' in error
            refusals['initial_uncommitted_switch_rolled_back'] = error.strip()
        assert read(lab) == {'status': 'legacy', 'generation': 0}
    if final:
        intake_retry = ingest(INTAKE, state['rows'][INTAKE][-1:])
        with open_transaction(lab, 'writer', 'begin;' + intake_retry) as held:
            refusal(lab, refusals, 'successor_switch_retries_inflight_intake', transition, 'authority',
                    'could not obtain lock')
            _, error = held.communicate('rollback;\n', timeout=15)
            assert held.returncode == 0, error
        # Execute a committed switch and deliberately discard the client's result.
        with open_transaction(lab, 'authority', 'begin;' + transition) as connection:
            assert read(lab) == {'status': 'stale', 'generation': generation}
            connection.stdin.write('commit;\n')
            connection.stdin.flush()
            deadline = perf_counter() + 8
            while read(lab)['generation'] != generation + 1:
                assert perf_counter() < deadline, 'visibility switch did not commit'
        assert read(lab, generation + 1)['status'] == 'current'
    else:
        assert lab.query(transition, role='authority') == str(generation + 1)
    assert lab.query(transition, role='authority') == str(generation + 1)
    assert read(lab, generation) == {'status': 'changed', 'generation': generation + 1}
    generation += 1
    aggregate = read(lab, generation)
    assert aggregate['epoch'] == epoch and aggregate['manifest'] == receipt['identity'] and aggregate['summary'] == disposition
    profiles = {person: read(lab, generation, 'profile', person) for person in (ALPHA, BETA)}
    problem = read(lab, generation, 'problem', state['problem'], limit=13)
    continuation = read(lab, generation, 'problem', state['problem'], after=problem['records'][-1]['item'], limit=13)
    assert all(view['manifest'] == aggregate['manifest'] and view['generation'] == generation
               for view in (*profiles.values(), problem, continuation))
    target_items = [r for view in (problem, continuation) for r in view['records']]
    shared = next(r for r in target_items if r['item'] == SHARED)
    residual = next(r for r in target_items if r['item'] == RESIDUAL)
    assert len(target_items) == len({row['item'] for row in target_items}) == 14 + len(expected_effects)
    assert shared in profiles[shared['person']]['records'] and residual in profiles[BETA]['records']
    assert shared['person'] == (BETA if phase == 'initial' else ALPHA)
    assert shared['disposition'] == ('withdrawn' if final else priority_events[0][8])
    assert (shared in profiles[BETA]['records']) is (phase == 'initial')
    assert residual['disposition'] == 'recognized'
    journal = receipt['manifest']['journal']
    if phase == 'withdrawn':
        assert journal == phases['corrected']['receipt']['manifest']['journal']
    if phase == 'corrected':
        assert journal != phases['initial']['receipt']['manifest']['journal']
    census = reconcile_population(lab, state, epoch) if phase == 'withdrawn' or final else None
    if final:
        corrected = next(r for r in target_items if r['item'] == REPLACEMENT)
        retained = next(r for r in target_items if r['item'] == REPLACEMENT_RESIDUAL)
        assert corrected in profiles[ALPHA]['records'] and corrected['disposition'] == 'corrected'
        assert retained in profiles[BETA]['records'] and retained['disposition'] == 'recognized'
        joined = {row['item']: row for row in aggregate['reconciliation']}
        assert set(joined) == set(expected_effects)
        assert {k: (v['originalAmount'], v['amount'], v['recognizedContributor'], v['formerContributor'])
                for k, v in joined.items()} == {
            SHARED: ('7/3', None, ALPHA, BETA), RESIDUAL: ('5/7', '5/7', BETA, None),
            REPLACEMENT: ('7/3', '13/5', ALPHA, BETA), REPLACEMENT_RESIDUAL: ('5/7', '5/7', BETA, None),
        }
    state['generation'] = generation
    state['accounting_changed'] = False
    phases[phase] = {
        'receipt': receipt, 'binding': binding, 'approval': approval, 'sourceEvents': sum(
            boundary['through'] for boundary in receipt['manifest']['sourcePopulation'].values()),
        'seconds': round(perf_counter()-started, 6), 'generation': generation, 'summary': disposition,
        'pointers': pointers, 'journal': snapshot['ledger'], 'ordinaryNative': snapshot['native'],
        'shared': shared, 'residual': residual, 'profileItems': {
            person: [row['item'] for row in profile['records']] for person, profile in profiles.items()},
        'problemPages': [len(problem['records']), len(continuation['records'])],
    }
    if census:
        phases[phase]['populationCensus'] = census
    if final:
        phases[phase]['reconciliation'] = aggregate['reconciliation']
        phases[phase]['visibilityCommitReceiptLostAndRetried'] = True
    return phases[phase]


def publish_post_switch_cut(lab, state):
    """Reconcile intake that committed after the first joined generation became visible."""
    started = perf_counter()
    evidence = state['launch_evidence']
    first = evidence['phases']['replacement-activated']
    generation = state['generation']
    before = read(lab, generation)
    assert before['status'] == 'current'
    _increment(lab, state, 'after-durable-switch', SIZE + 18)
    assert read(lab, generation) == before
    before_epoch = first['receipt']['manifest']['epoch']
    assert lab.query(scoped_switch(generation - 1, before_epoch, first['approval']),
                     role='authority') == str(generation)
    epoch = 'fixture:launch-replacement-caught-up'
    snapshot = json.loads(lab.query(statement('launch_facts'), role='admin'))
    receipt, disposition, binding = prepare_cut(lab, state, epoch, snapshot, 'replacement-caught-up')
    assert binding == first['binding'] and receipt['manifest']['journal'] == first['receipt']['manifest']['journal']
    approval = digest(['bounded fictional launch authorization', receipt['identity'], binding])
    transition = scoped_switch(generation, epoch, approval)
    refusal(lab, evidence['refusals'], 'post_switch_unapproved_switch', transition, 'authority',
            'exact epoch publication approval required')
    lab.query(approve(epoch, receipt['identity'], approval), role='authority')
    assert lab.query(transition, role='authority') == str(generation + 1)
    assert read(lab, generation) == {'status': 'changed', 'generation': generation + 1}
    generation += 1
    state['generation'] = generation
    aggregate = read(lab, generation)
    assert aggregate['epoch'] == epoch and aggregate['manifest'] == receipt['identity'] and aggregate['summary'] == disposition
    assert aggregate['reconciliation'] == before['reconciliation']
    assert {**before['summary'], 'recognized': before['summary']['recognized'] + 1} == aggregate['summary']
    census = reconcile_population(lab, state, epoch)
    evidence['phases']['replacement-caught-up'] = outcome = {
        'receipt': receipt, 'binding': binding, 'approval': approval, 'sourceEvents': census['sourceEvents'],
        'populationCensus': census, 'generation': generation, 'summary': disposition,
        'seconds': round(perf_counter()-started, 6), 'reconciliation': aggregate['reconciliation'],
        'previousCutCoherentAfterIntake': True, 'previousSwitchExactRetryAfterIntake': True,
        'postSwitchIntake': {stream: event_digest(stream, state['rows'][stream][-1]) for stream in (INTAKE, VALIDATION)},
    }
    return outcome
