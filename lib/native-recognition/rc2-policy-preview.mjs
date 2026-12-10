// Native import paths for the reviewed fictional policy simulator.
import {scoreFictional} from '../../contribution-points/engine/scoring.mjs';
import {fixtureAuthority, vector} from '../../contribution-points/engine/vectors.mjs';
import {exactCarry} from '../../contribution-points/fractional/allocation.mjs';
import {Q, wire} from '../../contribution-points/fractional/arith.mjs';
import {ASSAYS, datum} from '../../contribution-points/scoring-completion-rc/scoring/assays.mjs';
import {
  additiveProposal, categoryProposal, CATEGORY_ADDITIVE, CATEGORY_NONLINEAR,
  SUBSTANTIVE_ADDITIVE, SUBSTANTIVE_NONLINEAR,
} from '../../contribution-points/scoring-completion-rc/scoring/proposed-policy.mjs';

const frame = {
  id: 'fixture:ordinary-policy-preview', subject: 'fixture:bounded-sum-of-squares',
  assay: 'registered-squares/v1', domain: {minimum: 1, max: 100}, category: 'A06',
};
const fixtures = [
  {coordinate: '25', witnesses: [[3, 4], [0, 5]]},
  {coordinate: '65', witnesses: [[1, 8]]},
];
const examples = new Set(['additional', 'repeat', 'outside-window', 'current-category', 'partition', 'collaboration', 'exceptional']);
const display = ({n, d}) => `${n}/${d}`;

function categoryRules(active, versions) {
  return versions.map((id, index) => {
    const policy = categoryProposal(active, id);
    return {
      id, label: index === 0 ? 'Category additive proposal' : 'Category nonlinear challenger',
      base: policy.base, exception: policy.tail, scale: policy.scale,
    };
  });
}

// Fixed fictional inputs. The caller selects an enrolled scenario and rule pair only.
export function readFictionalPolicy(example = 'additional', selection = example === 'current-category' ? 'current' : 'illustrative') {
  if (!examples.has(example)) throw new Error('Unsupported fictional comparison.');
  if (!['current', 'illustrative'].includes(selection)) throw new Error('Unsupported fictional rule set.');

  const exceptional = example === 'exceptional';
  const active = exceptional ? {...frame, domain: {minimum: 1, max: 169}} : frame;
  const proposal = additiveProposal(active);
  const enrolled = exceptional
    ? Array.from({length: 13}, (_, i) => ({coordinate: String((i + 1) ** 2), witnesses: [[0, i + 1]]}))
    : example === 'repeat' ? fixtures.slice(0, 1) : fixtures;
  const measures = enrolled.map(({coordinate, witnesses}) => ({
    coordinate, witnesses, atoms: witnesses.map(witness => datum(active, coordinate, witness)),
  }));
  const first = [measures[0].atoms[0].id];
  const all = [...new Set(measures.flatMap(measure => measure.atoms.map(atom => atom.id)))];
  const startsEmpty = exceptional || example === 'partition';
  const before = startsEmpty ? [] : first;
  const rules = selection === 'current' ? categoryRules(active, [SUBSTANTIVE_ADDITIVE, SUBSTANTIVE_NONLINEAR]) : [
    {id: proposal.version, label: 'Additive marginal proposal', base: proposal.base, exception: proposal.tail, scale: proposal.scale},
    {id: 'nonlinear-squares-challenger-v2', label: 'Nonlinear challenger',
      base: {...proposal.base, quadratic: '7', denominator: '6'}, exception: proposal.tail, scale: proposal.scale},
  ];

  function score(rule, prior, next) {
    const sample = vector({
      scenario: active.id,
      axisUnit: ASSAYS[active.assay].unit, before: prior.length, after: next.length,
      witness: {before: prior, after: next}, duplicate: !exceptional && next.length > 0,
      blank: prior.length === 0, strictWindow: example !== 'outside-window',
    });
    sample.policy = {...sample.policy, version: rule.id, base: rule.base, exception: rule.exception, scale: rule.scale};
    const result = scoreFictional(sample, fixtureAuthority(sample));
    if (result.posting !== false || result.points !== null) throw new Error('The fictional comparison is unavailable.');
    return result;
  }

  const policies = rules.map(rule => {
    const {id, label, base} = rule;
    const result = score(rule, before, all);
    // Both polynomial rules have the same first-unit anchor within each pair.
    const referenceAnchor = display(wire(Q(BigInt(base.linear) + BigInt(base.quadratic), BigInt(base.denominator))));
    if (example === 'outside-window') {
      if (result.status !== 'HOLD' || result.reason !== 'unverified-or-cross-version-trigger-window') {
        throw new Error('The fictional comparison did not hold on the receipt window.');
      }
      return {id, label, referenceAnchor, before: null, after: null, delta: null};
    }
    if (result.status !== 'HYPOTHETICAL') throw new Error('The fictional comparison is unavailable.');
    let partition;
    let allocation;
    if (example === 'partition') {
      const firstFiling = score(rule, [], first);
      const secondFiling = score(rule, first, all);
      if (firstFiling.status !== 'HYPOTHETICAL' || secondFiling.status !== 'HYPOTHETICAL' ||
          JSON.stringify(firstFiling.verified.afterAtoms) !== JSON.stringify(secondFiling.verified.beforeAtoms) ||
          JSON.stringify(result.verified.afterAtoms) !== JSON.stringify(secondFiling.verified.afterAtoms) ||
          display(firstFiling.exact.after) !== display(secondFiling.exact.before) ||
          display(result.exact.after) !== display(secondFiling.exact.after)) {
        throw new Error('The fictional partition did not reconcile.');
      }
      partition = {
        first: display(firstFiling.exact.delta), second: display(secondFiling.exact.delta),
        total: display(secondFiling.exact.after),
      };
    }
    if (example === 'collaboration') {
      const carried = exactCarry({pool: result.exact.delta, weights: [
        {person: 'fixture:formalizer', weight: {n: '2', d: '1'}},
        {person: 'fixture:reviewer', weight: {n: '1', d: '1'}},
      ]});
      allocation = carried.exact.rows.map(({person, entitlement}) => ({
        person, share: display(carried.shareVector.find(row => row.person === person).weight), amount: display(entitlement),
      }));
    }
    return {
      id, label, referenceAnchor,
      before: display(result.exact.before), after: display(result.exact.after), delta: display(result.exact.delta),
      partition, allocation,
    };
  });
  const heldRange = exceptional ? categoryRules(active, [CATEGORY_ADDITIVE, CATEGORY_NONLINEAR]).every(rule => {
    const control = score(rule, [], all);
    return control.status === 'HOLD' && control.reason === 'outside-supported-anchor-envelope' && control.verified !== null;
  }) : false;
  if (exceptional && !heldRange) throw new Error('The earlier frame did not hold outside its supported range.');
  return {
    status: 'fictional-reference', posting: false, officialPoints: null, example,
    measures: {before: before.length, after: all.length},
    effects: measures.map(({coordinate, witnesses}) => ({
      label: `${coordinate} is a sum of two squares`,
      support: witnesses.map(([a, b]) => `${a}² + ${b}² = ${coordinate}`),
    })),
    heldRange,
    policies,
  };
}
