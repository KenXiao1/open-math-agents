"""Reproduce an uncertain singleton commit followed by a group link in disposable PostgreSQL."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import secrets
import subprocess

from portable import DB, Local, jlit, lit, pin
from portable_rc import install, rc, require


def bridge(name, *args):
    return 'select scoringbridge.' + name + '(' + ','.join(args) + ');'


def established(lab, suffix, amount, approved_quote=None):
    domain = f'fixture:retry-domain-{suffix}'
    scope = f'fixture:retry-scope-{suffix}'
    effect = f'fixture:retry-effect-{suffix}'
    participant = f'fixture:retry-participant-{suffix}'
    role = f'rclink_owner_{suffix}'
    password = secrets.token_urlsafe(27)
    lab.query(f"create role {role} login password '{password}' in role scoringbridge_domain_owner;"
              f"grant connect on database {DB} to {role};", role='admin')
    lab.seed(domain, scope)
    require(lab.query(bridge('enroll', lit(domain), lit(role)), role='setup') == 't', 'independent domain role')
    owner = f'fixture:retry-account-authority-{suffix}'
    atom = pin(['retry atom', suffix])
    frame = f'fixture:retry-frame-{suffix}'
    policy = f'fixture:retry-policy-{suffix}'
    quote = {
        'quote_id': f'fixture:retry-quote-{suffix}', 'effect_id': effect, 'frame_id': frame,
        'policy_id': policy, 'scope': scope, 'operation': 'establish', 'revision': 'r1',
        'baseline': '0/1', 'successor': amount, 'delta': amount, 'before_state': None,
        'after_state': pin(['retry state', suffix]), 'atoms': [atom], 'supported_atoms': [atom],
        'purpose': 'fictional-nonposting', 'source': 'independent-typed-arithmetic-controls',
    }
    if approved_quote is not None:
        quote = approved_quote
        effect, frame, policy, scope = (quote[k] for k in ('effect_id','frame_id','policy_id','scope'))
        amount = quote['successor']
    require(lab.query(rc('new_person', lit(participant)), role='setup') == 't', 'participant enrollment')
    atoms = ','.join(lit(a) for a in quote['atoms'])
    args = [lit(x) for x in (effect, frame, policy, scope, owner)] + [f'array[{atoms}]::text[]']
    require(lab.query(rc('enroll_effect', *args), role='setup') == 't', 'effect enrollment')
    if approved_quote is not None:
        bind = bridge('enroll_effect_domain', lit(effect), lit(domain))
        require(lab.outcome(bind, role='reader').returncode != 0, 'reader cannot enroll an effect domain')
        require(lab.query(bind, role='setup') == 't', 'immutable detached scorer effect domain')
        require(lab.outcome(bind, role='setup').returncode != 0, 'binding cannot be restated')
    command = {key: quote[key] for key in ('quote_id', 'effect_id', 'frame_id', 'policy_id', 'scope', 'operation', 'revision')}
    command.update(
        command_id=f'fixture:retry-command-{suffix}', owner_authority=owner, quote_sha256=pin(quote),
        expected_predecessor=None, allocations={participant: amount}, support_status='accrued',
        allocation_authority=f'fixture:retry-allocation-{suffix}',
    )
    require(lab.query(rc('qualify_quote', jlit(quote)), role='qualification') == 't', 'exact typed quote')
    require(lab.query(rc('approve', jlit(command)), role='authority') == 't', 'separate exact approval')
    result = json.loads(lab.query(rc('apply', jlit(command)), role='writer'))
    require(result['collective_exact'] == amount and result['movement_count'] == 1 and not result['posted'], 'once-only exact commit')
    effect_head = {
        'scope': scope, 'head': command['command_id'], 'frame_id': frame, 'policy_id': policy,
        'atoms': quote['atoms'], 'semantic_head': quote['after_state'], 'visibility_revision': 0,
    }
    return domain, scope, effect, role, password, command, result, effect_head


def consent(lab, item, plan):
    domain, _, _, role, password, *_ = item
    env = {**lab.base, 'PGHOST': '127.0.0.1', 'PGPORT': str(lab.port),
           'PGDATABASE': DB, 'PGUSER': role, 'PGPASSWORD': password}
    result = subprocess.run(
        [lab.pg / 'psql', '-X', '-w', '-qAt', '-v', 'ON_ERROR_STOP=1'],
        input=bridge('consent', jlit(plan), lit(domain)), env=env, text=True, capture_output=True, timeout=15,
    )
    require(result.returncode == 0 and result.stdout.strip() == 't', 'independent domain consent')


def exercise(pg, approved_quotes=()):
    with Local(pg) as lab:
        install(lab)
        first = established(lab, 'alpha', '7/3', approved_quotes[0] if approved_quotes else None)
        second = established(lab, 'beta', '5/7')
        first_head = first[7]
        movements = 2
        if approved_quotes:
            growth = approved_quotes[1]
            command = {
                **first[5], **{key:growth[key] for key in ('quote_id','effect_id','frame_id','policy_id','scope','operation','revision')},
                'command_id':'fixture:retry-growth-alpha', 'quote_sha256':pin(growth),
                'expected_predecessor':first[5]['command_id'],
                'allocations':{'fixture:retry-participant-alpha':growth['successor']},
            }
            require(lab.query(rc('qualify_quote', jlit(growth)), role='qualification') == 't', 'exact growth quote')
            require(lab.query(rc('approve', jlit(command)), role='authority') == 't', 'independent growth approval')
            growth_result = json.loads(lab.query(rc('apply', jlit(command)), role='writer'))
            require(growth_result['collective_exact'] == '7/1' and growth_result['movement_count'] == 1, 'positive growth')
            first_head = {**first_head,'head':command['command_id'],'atoms':growth['atoms'],'semantic_head':growth['after_state']}
            movements += 1
        left, right = sorted('effect:' + x[2] for x in (first, second))
        plan = {
            'version': 'lts-fictional-connected-closure-v1', 'id': 'fixture:retry-group',
            'domain_heads': {f'fixture:retry-domain-{suffix}': {
                'head': None, 'support': None, 'scopes': {f'fixture:retry-scope-{suffix}': None},
            } for suffix in ('alpha','beta')},
            'works': {}, 'effects': {first[2]: first_head, second[2]: second[7]},
            'edges': [{'left': left, 'right': right, 'kind': 'checked-prerequisite', 'evidence': pin(['retry edge'])}],
            'resolutions': [], 'previous': [], 'evidence': pin(['retry exact cohort']), 'completeness': 'complete-finite',
            'disposition': 'observed-unpriced', 'commands': [],
        }
        require(lab.query(bridge('qualify', jlit(plan)), role='qualification') == 't', 'bounded qualified link')
        require(lab.query(bridge('authorize', jlit(plan)), role='authority') == 't', 'independent group approval')
        consent(lab, first, plan)
        missing_consent = lab.outcome(bridge('commit_link', jlit(plan)), role='writer')
        require(missing_consent.returncode != 0 and 'missing exact domain approval' in missing_consent.stderr,
                'one domain cannot authorize a linked transition alone')
        consent(lab, second, plan)
        linked = json.loads(lab.query(bridge('commit_link', jlit(plan)), role='writer'))
        require(linked['economicCommands'] == 0 and linked['currentAuthority'] is False, 'unpriced link grants no authority')
        for domain, scope, effect, role, password, command, original, head in (first, second):
            result = lab.outcome(rc('apply', jlit(command)), role='writer')
            require(result.returncode == 0, 'exact singleton replay after later independent linking: ' + result.stderr.strip())
            require(json.loads(result.stdout) == original, 'immutable original acknowledgment, no new accounting')
            altered = {**command, 'allocations': {**command['allocations'], 'fixture:other': '1/3'}}
            require(lab.outcome(rc('apply', jlit(altered)), role='writer').returncode != 0, 'reject altered replay')
            new = {**command, 'command_id': 'fixture:new-singleton-after-link'}
            require(lab.outcome(rc('apply', jlit(new)), role='writer').returncode != 0, 'reject new singleton after link')
            require(lab.query(rc('read_effect', lit(effect)), role='reader') ==
                    '{"serve_status": "linked_group_hold"}', 'ordinary reads stay held')
        lab.restart()
        require(json.loads(lab.query(rc('apply', jlit(first[5])), role='writer')) == first[6], 'exact replay survives restart')
        require(lab.query('select count(*) from scoringrc.commands;', role='admin') == str(movements), 'immutable accrual receipts')
        require(lab.query('select count(*) from scoringrc.legs;', role='admin') == str(movements), 'no duplicate movement')
        return {'postgres': lab.version, 'exact_retries': 3, 'commands': movements, 'journal_legs': movements,
                'retained_scorer_quote': bool(approved_quotes), 'independent_owner_refusal':True,
                'reserved_link_atoms':len(first_head['atoms']), 'posting': False}


if __name__ == '__main__':
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('--pg-bin', type=Path, required=True)
    cli.add_argument('--retained-fictional-portfolio', type=Path)
    args = cli.parse_args()
    quotes = ()
    if args.retained_fictional_portfolio:
        path = args.retained_fictional_portfolio
        require(path.is_file() and not path.is_symlink() and path.stat().st_size <= 1_000_000, 'bounded detached portfolio')
        raw = path.read_bytes()
        require(sha256(raw).hexdigest() == 'd2fd828d18a4fd291acfdfc97859a0f89c5a036a35a8257a11981734bae937f8',
                'exact retained independent fictional scorer bytes')
        quotes = json.loads(raw)['quotes'][:2]
    print(json.dumps(exercise(args.pg_bin, quotes), sort_keys=True))
