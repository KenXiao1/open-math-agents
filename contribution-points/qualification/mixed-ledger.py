"""Exercise the privately authorized mixed-version reservation cut on PostgreSQL 16.16."""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from fractions import Fraction
import json
from pathlib import Path
import signal
import sys
from threading import Barrier
from time import monotonic, sleep

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from portable import Local, jlit, lit, pin
from portable_rc import boot_native, frozen, install, rc

ALPHA, BETA = 'fixture:mixed-alpha', 'fixture:mixed-beta'
OWNER = 'fixture:mixed-owner'
SCOPE = 'fixture:mixed-authorized-scope'
OLD_POLICY, NEW_POLICY = 'fixture:mixed-earlier-policy', 'fixture:mixed-successor-policy'
ATOM = {name: pin(['fictional versioned representation', name]) for name in (
    'a01-old', 'a01-new', 'a01-contradiction', 'a01-bundle', 'a01-residual', 'a01-further',
    'a01-removable', 'a01-removable-alias', 'a01-grow', 'a01-grow-alias', 'f03-old', 'f03-new', 'f02-new', 'sentinel-alias',
    'race-old', 'race-new', 'recovery', 'recovery-alias')}
A01_RESIDUAL, A01_FIRST = sorted([pin(['a01 cell 5']), pin(['a01 cell 13'])])
A01_SECOND = pin(['a01 cell 17'])
A01 = [A01_FIRST, A01_SECOND]
F03 = pin(['catalogue service', 'canonical enrolled lookup'])
RACE = pin(['previously unreserved service'])
LEDGER_TABLES = ('atom_interlock', 'reservation_components', 'commands', 'legs', 'active_lots')


def query(lab, function, role, body):
    return lab.query(rc(function, jlit(body)), role=role)


def refuse(result, reason):
    assert result.returncode and reason in result.stderr, (reason, result.stdout, result.stderr)
    return result.stderr.strip()


def denied(lab, function, role, body, reason):
    return refuse(lab.outcome(rc(function, jlit(body)), role=role), reason)


def snapshot(lab, tables):
    return {table: json.loads(lab.query(f"""select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),'[]')
      from scoringrc.{table} x;""", role='admin')) for table in tables}


def raw_census(lab):
    return json.loads(lab.query("""select coalesce(jsonb_agg(jsonb_build_object('atom',atom,'lane',lane,'owner',canonical_owner)
      order by atom collate "C"),'[]') from scoringrc.atom_interlock;""", role='admin'))


def install_mixed(lab):
    lab.query(frozen('sql/mixed-reservations.sql'), role='admin')


def record(atom, components):
    return {'atom': atom, 'components': sorted(components), 'evidence': pin(['independent synthetic coverage', atom, sorted(components)])}


def packet(name, representations, predecessor=None, census=None):
    return dict(id='fixture:mixed-map-' + name, predecessor=predecessor, census=census, representations=representations)


def authorize_packet(lab, data):
    assert query(lab, 'qualify_reservations', 'qualification', data) == 't'
    assert query(lab, 'approve_reservations', 'authority', data) == 't'


def qualify(lab, name, revision, atom_names, shares, prior=None, *,
            operation='establish', status='accrued', policy=OLD_POLICY, scope=SCOPE, supported=None, authorize=True):
    effect = 'fixture:mixed-' + name
    frame = 'fixture:mixed-checked-frame'
    atoms = sorted(ATOM[key] for key in atom_names)
    if prior is None:
        enrollment = 'array[' + ','.join(map(lit, atoms)) + ']::text[]'
        assert lab.query(rc('enroll_effect', *map(lit, (effect, frame, policy, scope, OWNER)), enrollment), role='setup') == 't'
    previous_quote, previous_command = prior or (None, None)
    before = previous_quote['successor'] if prior else '0/1'
    amount = sum(map(Fraction, shares.values()), Fraction())
    quote = dict(quote_id=f'{effect}-q{revision}', effect_id=effect, frame_id=frame, policy_id=policy,
                 scope=scope, revision=f'r{revision}', operation=operation, baseline=before,
                 successor=format(amount, '#'), delta=format(amount-Fraction(before), '#'), atoms=atoms,
                 before_state=previous_quote and previous_quote['after_state'], after_state=pin([effect, revision]),
                 supported_atoms=atoms if supported is None else sorted(ATOM[key] for key in supported),
                 prior_quote_id=previous_quote and previous_quote['quote_id'], purpose='fictional-nonposting',
                 source='independent-typed-arithmetic-controls')
    command = {key: quote[key] for key in ('effect_id', 'frame_id', 'policy_id', 'scope', 'revision', 'quote_id', 'operation')}
    command.update(command_id=f'{effect}-command-{revision}', owner_authority=OWNER,
                   allocation_authority='fixture:mixed-independent-allocation', quote_sha256=pin(quote),
                   expected_predecessor=previous_command and previous_command['command_id'], support_status=status,
                   allocations=shares)
    assert query(lab, 'qualify_quote', 'qualification', quote) == 't'
    if authorize:
        assert query(lab, 'approve', 'authority', command) == 't'
    return quote, command


def apply(lab, plan):
    quote, command = plan
    outcome = json.loads(query(lab, 'apply', 'writer', command))
    assert outcome['collective_exact'] == quote['successor'] and outcome['head'] == command['command_id']
    assert outcome['posted'] is False and outcome['official_points'] is None
    return outcome


def project(lab, plan):
    quote, command = plan
    args = (lit(quote['effect_id']), lit(command['command_id']), '0')
    assert lab.query(rc('approve_projection', *args), role='authority') == 't'
    lab.query(rc('project', *args), role='projection')
    return read(lab, plan)


def read(lab, plan):
    quote, _ = plan
    return json.loads(lab.query(rc('read_effect', lit(quote['effect_id']), lit(quote['revision'])), role='reader'))


def check_journal(doc, history, expected):
    assert len(doc['history']) == len(history)
    details = {}
    net = defaultdict(Fraction)
    for row, (plan, delta, count) in zip(doc['history'], history):
        quote, command = plan
        assert row['command_id'] == command['command_id'] and row['quote_id'] == quote['quote_id']
        assert len(row['legs']) == count and Fraction(delta) == sum(Fraction(l['exact']) for l in row['legs'])
        for leg in row['legs']:
            participant, exact = leg['participant_id'], Fraction(leg['exact'])
            net[participant] += exact
            if exact < 0:
                assert details.pop((leg['reverses_command'], leg['reverses_leg'])) == (participant, -exact)
            else:
                details[(row['command_id'], leg['leg'])] = (participant, exact)
    assert {k: v for k, v in net.items() if v} == {k: Fraction(v) for k, v in expected.items()}
    assert sum(net.values()) == Fraction(doc['collective_exact'])
    assert {r['participant_id']: r['accrued_exact'] for r in doc['participants']} == expected
    assert doc['posted'] is False and doc['genuine_earned'] is None
    assert all(r['authorized_realization'] == '0/1' for r in doc['participants'])


def people(lab):
    for person in (ALPHA, BETA):
        assert lab.query(rc('new_person', lit(person)), role='setup') == 't'


def baseline(pg):
    with Local(pg) as lab:
        install(lab)
        people(lab)
        old = apply(lab, qualify(lab, 'defect-old', 1, ['a01-old'], {ALPHA: '5/3'}))
        new = apply(lab, qualify(lab, 'defect-new', 1, ['a01-new'], {BETA: '7/3'}, policy=NEW_POLICY))
        census = raw_census(lab)
        install_mixed(lab)
        review = packet('prior-conflict', [record(ATOM[key], A01) for key in ('a01-old', 'a01-new')], census=census)
        authorize_packet(lab, review)
        conflict = denied(lab, 'reconcile_reservations', 'writer', review, 'stable coverage already reserved')
        false_disposition = dict(review, id='fixture:false-retirement', retirements=[dict(atom=ATOM['a01-new'],
            retainedAtom=ATOM['a01-old'], withdrawal=new['head'], evidence=pin('counterfactual unsupported withdrawal'))])
        authorize_packet(lab, false_disposition)
        refused_disposition = denied(lab, 'reconcile_reservations', 'writer', false_disposition, 'lacks exact withdrawn-zero disposition')
        assert raw_census(lab) == census
        assert snapshot(lab, ('reservation_representations', 'reservation_components')) == {
            'reservation_representations': [], 'reservation_components': []}
        return dict(pg=lab.version, reproducedDuplicateBeforeOverlay=True, rawReservations=census,
                    unmodifiedOriginal=old, unmodifiedDuplicate=new, refusedConflictingHistoricalCut=conflict,
                    refusedNonzeroRetirement=refused_disposition)


def corrected_preexisting(pg):
    with Local(pg) as lab:
        install(lab)
        people(lab)
        earlier = qualify(lab, 'prior-kept', 1, ['a01-old'], {ALPHA: '5/3'})
        erroneous = qualify(lab, 'prior-duplicate', 1, ['a01-new'], {BETA: '7/3'}, policy=NEW_POLICY)
        original, duplicate = apply(lab, earlier), apply(lab, erroneous)
        census = raw_census(lab)
        install_mixed(lab)
        representations = [record(ATOM[key], A01) for key in ('a01-old', 'a01-new')]
        conflicted = packet('prior-existing-conflict', representations, census=census)
        authorize_packet(lab, conflicted)
        bound = denied(lab, 'reconcile_reservations', 'writer', conflicted, 'stable coverage already reserved')
        increase = qualify(lab, 'prior-duplicate', 'bypass', ['a01-new'], {BETA: '8/3'}, erroneous,
                            operation='correction', policy=NEW_POLICY)
        pending_upward = denied(lab, 'apply', 'writer', increase[1], 'lacks independently reviewed stable coverage')
        altered = qualify(lab, 'prior-duplicate', 'other-atoms', ['a01-new', 'recovery'], {}, erroneous, operation='withdraw',
                          status='withdrawn', policy=NEW_POLICY, supported=[])
        pending_extra = denied(lab, 'apply', 'writer', altered[1], 'lacks independently reviewed stable coverage')
        withdrawal = qualify(lab, 'prior-duplicate', 2, ['a01-new'], {}, erroneous, operation='withdraw',
                             status='withdrawn', policy=NEW_POLICY, supported=[], authorize=False)
        unapproved = denied(lab, 'apply', 'writer', withdrawal[1], 'exact independent accounting approval unavailable')
        assert query(lab, 'approve', 'authority', withdrawal[1]) == 't'
        corrected = apply(lab, withdrawal)
        assert corrected['collective_exact'] == '0/1' and corrected['movement_count'] == 1
        doc = project(lab, withdrawal)
        check_journal(doc, [(erroneous, '7/3', 1), (withdrawal, '-7/3', 1)], {})
        assert raw_census(lab) == census
        review = packet('prior-disposition', representations, census=census)
        review['retirements'] = [dict(atom=ATOM['a01-new'], retainedAtom=ATOM['a01-old'], withdrawal=corrected['head'],
                                     evidence=pin(['separately reviewed historical duplicate', earlier[0], withdrawal[0]]))]
        partial_cover = dict(review, id='fixture:undercovered-retirement', representations=[
            record(ATOM['a01-old'], [A01_FIRST]), record(ATOM['a01-new'], A01)])
        authorize_packet(lab, partial_cover)
        refused_partial = denied(lab, 'reconcile_reservations', 'writer', partial_cover, 'lacks exact withdrawn-zero disposition and retained coverage')
        authorize_packet(lab, review)
        resolved = json.loads(query(lab, 'reconcile_reservations', 'writer', review))
        assert raw_census(lab) == census and read(lab, withdrawal) == doc
        assert apply(lab, earlier) == original and apply(lab, erroneous) == duplicate and apply(lab, withdrawal) == corrected
        records = snapshot(lab, ('reservation_components', 'reservation_retirements'))
        assert {r['canonical_owner'] for r in records['reservation_components']} == {earlier[0]['effect_id']}
        assert records['reservation_retirements'] == [dict(atom=ATOM['a01-new'], retained_atom=ATOM['a01-old'], correction=corrected['head'])]
        reactivation = qualify(lab, 'prior-duplicate', 3, ['a01-new'], {BETA: '7/3'}, withdrawal,
                               operation='correction', policy=NEW_POLICY)
        refused_reactivation = denied(lab, 'apply', 'writer', reactivation[1], 'retired historical reservation cannot be reactivated')
        assert read(lab, withdrawal) == doc and raw_census(lab) == census
        return dict(cut=resolved, original=original, historicalDuplicate=duplicate, withdrawnJournal=doc,
                    reservations=records, pendingConflictingCut=bound, pendingUpwardCorrection=pending_upward,
                    pendingExtraReservation=pending_extra, undercoveredRetirement=refused_partial,
                    unapprovedCorrection=unapproved, reactivation=refused_reactivation)


def partial_retirement(pg):
    with Local(pg) as lab:
        install(lab)
        people(lab)
        atoms = ['a01-new', 'a01-residual']
        name = 'historical-partially-overlapping'
        original = qualify(lab, 'partially-retained-prior', 1, ['a01-old'], {ALPHA: '5/3'})
        combined = qualify(lab, name, 1, atoms, {BETA: '7/3'})
        kept, old = apply(lab, original), apply(lab, combined)
        census = raw_census(lab)
        install_mixed(lab)
        zero = qualify(lab, name, 2, atoms, {}, combined, operation='withdraw', status='withdrawn', supported=[])
        withdrawn = apply(lab, zero)
        representations = [record(ATOM[k], xs) for k, xs in (('a01-old', A01), ('a01-new', A01),
                            ('a01-residual', [A01_RESIDUAL]), ('a01-further', [pin('unrelated independent coverage')]))]
        review = packet('partial-retirement', representations, census=census)
        review['retirements'] = [dict(atom=ATOM['a01-new'], retainedAtom=ATOM['a01-old'], withdrawal=withdrawn['head'],
                                     evidence=pin('independently reviewed duplicate, disjoint residual remains held by its original owner'))]
        authorize_packet(lab, review)
        cut = json.loads(query(lab, 'reconcile_reservations', 'writer', review))
        assert cut['seq'] == 1 and raw_census(lab) == census
        blocked = 'retired historical reservation cannot be reactivated'
        other = qualify(lab, 'partially-retired-other-owner', 1, ['a01-new', 'a01-further'], {BETA: '2/3'},
                        supported=['a01-further'])
        foreign_carry = denied(lab, 'apply', 'writer', other[1], blocked)
        bad = qualify(lab, name, 'both', atoms, {BETA: '7/3'}, zero, operation='correction')
        combined_revived = denied(lab, 'apply', 'writer', bad[1], blocked)
        restored = qualify(lab, name, 3, atoms, {BETA: '2/3'}, zero, operation='correction',
                           status='partial', supported=['a01-residual'], authorize=False)
        unapproved = denied(lab, 'apply', 'writer', restored[1], 'exact independent accounting approval unavailable')
        assert query(lab, 'approve', 'authority', restored[1]) == 't'
        receipt = apply(lab, restored)
        refusals = {}
        for operation, status in (('restatement', 'partial'), ('reaffirm', 'reaffirmed')):
            attempted = qualify(lab, name, operation, atoms, {BETA: '2/3'}, restored, operation=operation,
                                status=status, supported=['a01-new'])
            refusals[operation] = denied(lab, 'apply', 'writer', attempted[1], blocked)
        doc = project(lab, restored)
        check_journal(doc, [(combined, '7/3', 1), (zero, '-7/3', 1), (restored, '2/3', 1)], {BETA: '2/3'})
        assert apply(lab, combined) == old and apply(lab, original) == kept and apply(lab, restored) == receipt
        assert raw_census(lab) == census and doc['supported_atoms'] == [ATOM['a01-residual']]
        coverage = snapshot(lab, ('reservation_components', 'reservation_retirements'))
        expected_owners = {**{k: original[0]['effect_id'] for k in A01}, A01_RESIDUAL: restored[0]['effect_id']}
        assert {r['component']: r['canonical_owner'] for r in coverage['reservation_components']} == expected_owners
        assert coverage['reservation_retirements'] == [dict(atom=ATOM['a01-new'], retained_atom=ATOM['a01-old'], correction=withdrawn['head'])]
        return dict(cut=cut, kept=kept, reconciledResidual=doc, immutableRawCensus=census, coverage=coverage,
                    refusedCombinedReadmission=combined_revived, refusedForeignCarry=foreign_carry,
                    refusedUnapprovedResidual=unapproved, refusedSupportingRetiredAlias=refusals)


def new_integer_book(lab, atom):
    d, s, w = ('fixture:mixed-cross-lane-' + suffix for suffix in ('domain', 'scope', 'work'))
    person = 'fixture:mixed-cross-lane-author'
    lab.seed(d, s)
    lab.ctl('new_participant', 'setup', lit(person))
    marker = pin('fictional bookkeeping qualification')
    support = dict(reserved=[atom], supported=[atom], unsupported=[], unresolved=[], coverage_digest=marker)
    change = dict(scope=s, work=w, workPredecessor=None, economicGroup=w, category='F03', policy=marker,
                  comparison=marker, source=marker, support=support, visibility=True, roles=[], routes=[],
                  rule=dict(kind='sealed-endpoint', currency='fictional-minor-v1', evidence=marker,
                            entries=[dict(atoms=[], minor=0), dict(atoms=[atom], minor=200)]),
                  valuation=dict(valued=[atom], minor=200, measurement=marker, effectAllocations=None),
                  allocations={person: 200})
    command = dict(id='fixture:mixed-v5-collision', kind='book', domain=d, predecessor=None,
                   scopePredecessors={s: None}, changes=[change], authorityBasis=marker,
                   supportCheckpoint=dict(cut=marker, predecessor=None, complete=True, evidence=marker, coverageByWork={w: support}))
    lab.ctl('qualify', 'qualification', jlit(command))
    lab.ctl('approve', 'authority', jlit(command))
    return refuse(lab.outcome('select scoring4.apply('+jlit(command)+');', role='writer'), 'stable coverage already reserved')


def integer_coverage_controls(pg):
    with Local(pg) as lab:
        install(lab)
        people(lab)
        atoms = sorted(pin(['integer coverage alias', i]) for i in range(3))
        zero_alias = atoms[2]
        component = pin('integer aliases cover one stable component')
        marker = pin('independent priced roster control')

        def integer_command(name, valued, earlier=None, reserved=atoms):
            d, s, w, p = (f'fixture:mixed-integer-{name}-{suffix}' for suffix in ('domain', 'scope', 'work', 'person'))
            total = sum(100 for atom in valued if atom != zero_alias)
            valuation = dict(valued=valued, minor=total, measurement=marker,
                             effectAllocations={a: ({} if a == zero_alias else {p: 100}) for a in valued})
            allocations = {p: total} if total else {}
            if earlier:
                command = deepcopy(earlier)
                command.update(id=earlier['id']+'-reprice-'+pin(valued)[:8], kind='reprice', predecessor=earlier['id'],
                               scopePredecessors={s: earlier['id']}, supportCheckpoint=None)
                command['changes'][0].update(workPredecessor=earlier['id'], valuation=valuation, allocations=allocations)
            else:
                lab.seed(d, s)
                lab.ctl('new_participant', 'setup', lit(p))
                support = dict(reserved=reserved, supported=reserved, unresolved=[], unsupported=[], coverage_digest=marker)
                rule = dict(kind='separable', currency='fictional-minor-v1', evidence=marker,
                            entries=[dict(atoms=[a], minor=0 if a == zero_alias else 100) for a in reserved])
                change = dict(scope=s, work=w, workPredecessor=None, economicGroup=w, category='F03', policy=marker,
                              comparison=marker, source=marker, support=support, visibility=True, roles=[], routes=[],
                              rule=rule, valuation=valuation, allocations=allocations)
                command = dict(id=w+'-book', kind='book', domain=d, predecessor=None, scopePredecessors={s: None},
                               changes=[change], authorityBasis=marker,
                               supportCheckpoint=dict(cut=marker, predecessor=None, complete=True, evidence=marker, coverageByWork={w: support}))
            lab.ctl('qualify', 'qualification', jlit(command))
            lab.ctl('approve', 'authority', jlit(command))
            return command

        def integer_apply(command):
            return lab.outcome('select scoring4.apply('+jlit(command)+');', role='writer')

        def positive_total():
            return lab.query('select coalesce(sum(minor),0) from scoring4.movements;', role='admin')

        historical = integer_command('historical', atoms)
        old_receipt = integer_apply(historical)
        assert old_receipt.returncode == 0 and positive_total() == '200'
        exact = qualify(lab, 'historical-double-support', 1, ['race-old','race-new'], {ALPHA: '2/1'})
        apply(lab, exact)
        restated = qualify(lab, 'historical-double-support', 2, ['race-old','race-new'], {ALPHA: '2/1'}, exact,
                           operation='restatement', supported=['race-new'])
        assert apply(lab, restated)['movement_count'] == 0
        census = raw_census(lab)
        install_mixed(lab)
        upcoming = sorted(pin(['new integer coverage alias', i]) for i in range(2))
        sections = ['a01-old','a01-removable','a01-residual']
        representations = ([record(a,[component]) for a in atoms] + [record(a,[pin('second integer component')]) for a in upcoming]
                           + [record(ATOM[k],[RACE]) for k in ('race-old','race-new')]
                           + [record(ATOM[k],[pin(['independent pre-reserved section', k])]) for k in sections])
        review = packet('historical-priced-rosters', representations, census=census)
        authorize_packet(lab, review)
        overlap = 'supported atoms overlap in stable coverage'
        missed_integer = denied(lab, 'reconcile_reservations', 'writer', review, overlap)
        assert positive_total() == '200' and raw_census(lab) == census
        zero = integer_command('historical', [], earlier=historical)
        assert integer_apply(zero).returncode == 0 and positive_total() == '0'
        missed_exact = denied(lab, 'reconcile_reservations', 'writer', review, overlap)
        assert raw_census(lab) == census and not snapshot(lab, ('reservation_components',))['reservation_components']
        withdrawal = qualify(lab, 'historical-double-support', 3, ['race-old','race-new'], {}, restated,
                             operation='withdraw', status='withdrawn', supported=[])
        assert apply(lab, withdrawal)['collective_exact'] == '0/1'
        cut = json.loads(query(lab, 'reconcile_reservations', 'writer', review))
        assert cut['seq'] == 1 and raw_census(lab) == census and positive_total() == '0'
        fresh_double = integer_command('fresh-duplicated', upcoming, reserved=upcoming)
        refused_book = refuse(integer_apply(fresh_double), overlap)
        assert positive_total() == '0' and raw_census(lab) == census
        reprice = integer_command('historical', atoms, earlier=zero)
        post_cut = refuse(integer_apply(reprice), overlap)
        assert positive_total() == '0' and raw_census(lab) == census
        valid = integer_command('historical', [atoms[0],zero_alias], earlier=zero)
        assert integer_apply(valid).returncode == 0 and positive_total() == '100'
        assert json.loads(integer_apply(historical).stdout) == {**json.loads(old_receipt.stdout), 'replay': True}
        assert positive_total() == '100'
        start = qualify(lab, 'pre-reserved', 1, sections[:2], {ALPHA: '1/1'}, status='partial', supported=sections[:1])
        assert apply(lab, start)['collective_exact'] == '1/1'
        further = qualify(lab, 'pre-reserved', 2, sections[:2], {ALPHA: '2/1'}, start, operation='grow')
        assert apply(lab, further)['collective_exact'] == '2/1'
        partial = qualify(lab, 'pre-reserved', 3, sections[:2], {ALPHA: '1/1'}, further, operation='correction',
                          status='partial', supported=sections[:1])
        assert apply(lab, partial)['collective_exact'] == '1/1'
        bundled = qualify(lab, 'pre-reserved', 4, sections, {ALPHA: '3/1'}, partial, operation='grow')
        refused_restoration = denied(lab, 'apply', 'writer', bundled[1], 'growth requires independently reviewed disjoint stable coverage')
        genuinely_new = qualify(lab, 'pre-reserved', '4-disjoint', sections, {ALPHA: '2/1'}, partial,
                                operation='grow', supported=[sections[0],sections[2]])
        confirmed_new = apply(lab, genuinely_new)
        assert confirmed_new['collective_exact'] == '2/1' and confirmed_new['movement_count'] == 1
        return dict(refusedHistoricalInteger=missed_integer, refusedHistoricalExactRestatement=missed_exact,
                    refusedPositiveIntegerBook=refused_book, refusedPositiveIntegerReprice=post_cut, legitimateZeroPricedAlias=True,
                    activation=cut, finalIntegerMinor=100, preReservedDisjointGrowth='2/1',
                    refusedBundledRestoration=refused_restoration, disjointGrowthAfterInvalidation=confirmed_new)


def interrupt(lab, data):
    sql = 'begin; ' + rc('reconcile_reservations', jlit(data)) + ' select pg_sleep(8); commit;'
    with ThreadPoolExecutor(max_workers=1) as clients:
        interrupted = clients.submit(lab.outcome, sql, 'writer')
        deadline = monotonic() + 5
        while monotonic() < deadline:
            pid = lab.query("""select pid from pg_stat_activity where usename='l3_writer' and wait_event='PgSleep';""", role='admin')
            if pid:
                break
            sleep(.025)
        assert pid and pid.isdecimal(), 'writer never reached the post-apply pre-commit boundary'
        assert lab.query(f'select pg_terminate_backend({pid});', role='admin') == 't'
        return refuse(interrupted.result(), 'terminating connection')


def exercise(pg):
    with Local(pg) as lab:
        install(lab)
        d, s, _, legacy_people = boot_native(lab)
        legacy = lab.read(d, s, legacy_people[0])
        people(lab)
        original_shares = {ALPHA: '2/3', BETA: '1/1'}
        ownership_shares = {ALPHA: '1/3', BETA: '4/3'}
        partial_shares = {ALPHA: '1/3', BETA: '1/3'}
        replacement_shares = {ALPHA: '2/3', BETA: '5/3'}
        original_atoms = ['a01-old', 'a01-removable']
        with_alt = [*original_atoms, 'a01-new']
        support = ['a01-new', 'a01-removable']
        old = qualify(lab, 'historical-a01', 1, original_atoms, original_shares)
        original = apply(lab, old)
        f03 = qualify(lab, 'historical-f03', 1, ['f03-old'], {BETA: '5/4'})
        original_f03 = apply(lab, f03)
        census = raw_census(lab)
        sentinel = [entry['atom'] for entry in census if entry['lane'] == 'integer-v5']
        install_mixed(lab)
        refusals = {}
        unauthorized = qualify(lab, 'uncensused', 1, ['a01-residual'], {ALPHA: '2/3'})
        refusals['beforeCensus'] = denied(lab, 'apply', 'writer', unauthorized[1], 'lacks independently reviewed stable coverage')
        reps = [record(atom, [pin(['integer sentinel raw', atom])]) for atom in sentinel]
        reps.append(record(ATOM['sentinel-alias'], [pin(['integer sentinel raw', sentinel[0]])]))
        for aliases, components in ((('a01-old', 'a01-new', 'a01-contradiction'), A01),
                                    (('a01-bundle',), [A01_FIRST, A01_RESIDUAL]),
                                    (('a01-residual',), [A01_RESIDUAL]), (('a01-further',), [pin('a01 distinct further')]),
                                    (('a01-removable', 'a01-removable-alias'), [pin('a01 independently invalidatable cell')]),
                                    (('a01-grow', 'a01-grow-alias'), [pin('a01 independently measured additional cell')]),
                                    (('f03-old', 'f03-new', 'f02-new'), [F03]), (('race-old', 'race-new'), [RACE])):
            reps.extend(record(ATOM[key], components) for key in aliases)
        first = packet('initial', reps, census=census)
        refusals['writerQualifies'] = denied(lab, 'qualify_reservations', 'writer', first, 'permission denied')
        refusals['writerClaims'] = refuse(lab.outcome(rc('claim_reservation_components', lit(ATOM['f03-old']),
                                            lit('exact-rc'), lit('fixture:other'), 'array[]::text[]'), role='writer'), 'permission denied')
        refusals['noQualification'] = denied(lab, 'approve_reservations', 'authority', first, 'no exact independently qualified')
        refusals['noApproval'] = denied(lab, 'reconcile_reservations', 'writer', first, 'no exact independently approved')
        invalid = packet('malformed', [record(ATOM['a01-old'], ['unreviewable-stable-component'])], census=census)
        refusals['malformed'] = denied(lab, 'qualify_reservations', 'qualification', invalid, 'invalid stable coverage components')
        missing_census = packet('short-census', reps, census=census[:-1])
        authorize_packet(lab, missing_census)
        refusals['missingCensus'] = denied(lab, 'reconcile_reservations', 'writer', missing_census, 'lacks exact historical census')
        missing_mapping = packet('short-map', [r for r in reps if r['atom'] != ATOM['a01-old']], census=census)
        authorize_packet(lab, missing_mapping)
        refusals['unmappedOriginal'] = denied(lab, 'reconcile_reservations', 'writer', missing_mapping, 'leaves historical coverage unmapped')
        authorize_packet(lab, first)
        refusals['staleBytes'] = denied(lab, 'reconcile_reservations', 'writer', {**first, 'representations': reps[:-1]}, 'no exact independently approved')
        assert raw_census(lab) == census and snapshot(lab, ('reservation_representations',))['reservation_representations'] == []
        established = json.loads(query(lab, 'reconcile_reservations', 'writer', first))
        assert established == dict(id=first['id'], seq=1, representations=len(reps), posting=False)
        assert raw_census(lab) == census and apply(lab, old) == original and apply(lab, f03) == original_f03
        before = snapshot(lab, LEDGER_TABLES)
        for alias in ('a01-new', 'a01-contradiction', 'a01-bundle', 'f03-new', 'f02-new', 'sentinel-alias', 'recovery'):
            quote = qualify(lab, 'rejected-' + alias, 1, [alias], {ALPHA: '11/5'}, policy=NEW_POLICY, scope='fictional:mixed-other-scope')
            reason = 'lacks independently reviewed stable coverage' if alias == 'recovery' else 'stable coverage already reserved'
            refusals[alias] = denied(lab, 'apply', 'writer', quote[1], reason)
        refusals['integerCrossLane'] = new_integer_book(lab, ATOM['f03-new'])
        assert snapshot(lab, LEDGER_TABLES) == before
        double_establish = qualify(lab, 'same-work-establish-twice', 1, ['race-old', 'race-new'], {ALPHA: '8/3'})
        refusals['pairwiseEstablish'] = denied(lab, 'apply', 'writer', double_establish[1], 'supported atoms overlap in stable coverage')
        false_grow = qualify(lab, 'historical-a01', 'bypass', with_alt, {ALPHA: '5/3', BETA: '1/1'}, old, operation='grow',
                             supported=['a01-new', 'a01-removable'])
        refusals['aliasGrowth'] = denied(lab, 'apply', 'writer', false_grow[1], 'growth requires independently reviewed disjoint stable coverage')
        double_correct = qualify(lab, 'historical-a01', 'duplicate-correction', with_alt, {ALPHA: '5/3', BETA: '1/1'}, old, operation='correction')
        refusals['pairwiseCorrection'] = denied(lab, 'apply', 'writer', double_correct[1], 'supported atoms overlap in stable coverage')
        assert snapshot(lab, LEDGER_TABLES) == before
        restate = qualify(lab, 'historical-a01', 2, with_alt, original_shares, old, operation='restatement')
        ownership = qualify(lab, 'historical-a01', 3, with_alt, ownership_shares, restate, operation='correction', supported=support)
        invalidation = qualify(lab, 'historical-a01', 4, with_alt, partial_shares, ownership,
                               operation='correction', status='partial', supported=['a01-new'])
        readmission = qualify(lab, 'historical-a01', 5, with_alt, ownership_shares, invalidation,
                              operation='correction', supported=support, authorize=False)
        replacement = qualify(lab, 'historical-a01', 6, with_alt, replacement_shares, readmission, operation='correction', supported=support)
        steps = [(old, '5/3', 2), (restate, '0/1', 0), (ownership, '0/1', 4), (invalidation, '-1/1', 2),
                 (readmission, '1/1', 2), (replacement, '2/3', 4)]
        for plan, _, legs in steps[1:4]:
            assert apply(lab, plan)['movement_count'] == legs
        removed = qualify(lab, 'trying-to-take-withdrawn-cell', 1, ['a01-removable-alias'], {ALPHA: '1/1'}, policy=NEW_POLICY)
        refusals['invalidationKeepsReservation'] = denied(lab, 'apply', 'writer', removed[1], 'stable coverage already reserved')
        refusals['readmissionApproval'] = denied(lab, 'apply', 'writer', readmission[1], 'exact independent accounting approval unavailable')
        assert query(lab, 'approve', 'authority', readmission[1]) == 't'
        for plan, _, legs in steps[4:]:
            assert apply(lab, plan)['movement_count'] == legs
        doc = project(lab, replacement)
        check_journal(doc, steps, replacement_shares)
        residual = qualify(lab, 'same-policy-residual', 1, ['a01-residual'], {ALPHA: '2/3'})
        further = qualify(lab, 'successor-policy-benefit', 1, ['a01-further'], {BETA: '7/5'}, policy=NEW_POLICY)
        distinct = [apply(lab, plan) for plan in (residual, further)]
        assert [r['collective_exact'] for r in distinct] == ['2/3', '7/5']
        grow_atoms = ['a01-residual', 'a01-grow', 'a01-grow-alias']
        double_grow = qualify(lab, 'same-policy-residual', 'double', grow_atoms, {ALPHA: '4/3'}, residual, operation='grow')
        refusals['pairwiseGrow'] = denied(lab, 'apply', 'writer', double_grow[1], 'supported atoms overlap in stable coverage')
        grown = qualify(lab, 'same-policy-residual', 2, grow_atoms, {ALPHA: '1/1'}, residual, operation='grow',
                        supported=['a01-residual', 'a01-grow'])
        growth = apply(lab, grown)
        assert growth['collective_exact'] == '1/1' and growth['movement_count'] == 1
        assert doc == read(lab, replacement) and apply(lab, f03) == original_f03
        trials = [qualify(lab, alias, 1, [alias], {BETA: '4/3'}, policy=policy, scope=scope)
                  for alias, policy, scope in [('race-old', OLD_POLICY, SCOPE), ('race-new', NEW_POLICY, 'fictional:mixed-race')]]
        start = Barrier(2, timeout=5)

        def compete(plan):
            start.wait()
            return lab.outcome(rc('apply', jlit(plan[1])), role='writer')

        before = snapshot(lab, LEDGER_TABLES)
        with ThreadPoolExecutor(max_workers=2) as clients:
            race = list(clients.map(compete, trials))
        after = snapshot(lab, LEDGER_TABLES)
        assert sum(r.returncode == 0 for r in race) == 1
        assert all(len(after[t]) == len(before[t]) + 1 for t in LEDGER_TABLES)
        winner = next(json.loads(r.stdout) for r in race if r.returncode == 0)
        assert winner['collective_exact'] == '4/3'
        refusals['raceLoser'] = refuse(next(r for r in race if r.returncode), 'stable coverage already reserved')
        remap = packet('remap', [record(ATOM['a01-old'], [pin('incorrect new scope')])], predecessor=first['id'])
        authorize_packet(lab, remap)
        refusals['remap'] = denied(lab, 'reconcile_reservations', 'writer', remap, 'previously reviewed representation is immutable')
        second = packet('recovery', [record(ATOM[key], [pin('verified new recovery scope')]) for key in ('recovery', 'recovery-alias')],
                        predecessor=first['id'])
        authorize_packet(lab, second)
        before = snapshot(lab, (*LEDGER_TABLES, 'reservation_representations', 'reservation_reconciliations'))
        refusals['interrupted'] = interrupt(lab, second)
        assert snapshot(lab, before) == before
        recovered = json.loads(query(lab, 'reconcile_reservations', 'writer', second))
        assert recovered == dict(id=second['id'], seq=2, representations=2, posting=False)
        fresh = qualify(lab, 'recovery-book', 1, ['recovery', 'recovery-alias'], {ALPHA: '11/5'}, supported=['recovery'])
        receipt = apply(lab, fresh)
        stale = packet('stale-predecessor', [record(pin('unbooked stale mapping'), [pin('unbooked stable component')])], predecessor=first['id'])
        authorize_packet(lab, stale)
        refusals['stalePredecessor'] = denied(lab, 'reconcile_reservations', 'writer', stale, 'reservation reconciliation predecessor mismatch')
        before = snapshot(lab, (*LEDGER_TABLES, 'reservation_representations', 'reservation_reconciliations'))
        lab.proc.send_signal(signal.SIGQUIT)
        lab.proc.wait(timeout=12)
        lab._start()
        assert snapshot(lab, before) == before
        assert apply(lab, fresh) == receipt and read(lab, replacement) == doc and lab.read(d, s, legacy_people[0]) == legacy
        assert json.loads(query(lab, 'reconcile_reservations', 'writer', first)) == established
        assert json.loads(query(lab, 'reconcile_reservations', 'writer', second)) == recovered
        journal = {row['command_id']: row for row in doc['history']}
        assert sum(Fraction(row['successor_exact']) - Fraction(row['previous_exact']) for row in journal.values()) == Fraction('7/3')
        return dict(pg=lab.version, originalCensus=census, activation=established, refusals=refusals,
                    reconciledA01=doc, immutableF03=original_f03, distinctBenefits=distinct, concurrentWinner=winner,
                    growth=growth, recoveredReconciliation=recovered, recoveredBooking=receipt,
                    recoveredExactState=True, originalV5ProjectionUnchanged=True,
                    totals={t: len(data) for t, data in before.items()})


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--pg-bin', type=Path, required=True)
    cli.add_argument('--baseline', action='store_true')
    args = cli.parse_args()
    result = baseline(args.pg_bin) if args.baseline else {**exercise(args.pg_bin),
        'correctedPriorDuplicate': corrected_preexisting(args.pg_bin), 'sameOwnerPricing': integer_coverage_controls(args.pg_bin),
        'partialRetirement': partial_retirement(args.pg_bin)}
    print(json.dumps(result, indent=2, sort_keys=True))
