/** Finite, fictional mathematical and research comparisons. All populations and
 * historical frontiers are limited to the independently enrolled scope. */
import {arr, canonical, hash, ID, need, same, shape, uniq, WHOLE} from './wire.mjs';
import {FINITE_OBLIGATIONS} from './finite-obligations.mjs';

const natural = (x, max = 10000) => Number.isSafeInteger(x) && x >= 0 && x <= max;
const population = (x, min = 1) => arr(x, min, 32) &&
 x.every((n, i) => natural(n) && (i === 0 || n > x[i - 1]));
const exact = (ok, reason) => need(ok, 'unsupported-typed-witness:' + reason);
const predicate = p => shape(p, ['power', 'modulus', 'residue']) && [1, 2].includes(p.power) &&
 natural(p.modulus, 100) && p.modulus >= 2 && natural(p.residue, p.modulus - 1);
const holds = (p, n) => n ** p.power % p.modulus === p.residue;
const table = (d, p) => d.map(n => [n, holds(p, n)]);
const nonconstant = rows => rows.some(([, yes]) => yes) && rows.some(([, yes]) => !yes);
const entails = (d, a, b) => d.every(n => !holds(a, n) || holds(b, n));
const claimRows = (d, ...predicates) => d.map(n => [n, ...predicates.map(p => holds(p, n))]);
const hashSource = source => hash('registered-finite-research-source', source);

// A modular predicate repeats over its modulus. Its smallest period gives
// the same slot to equivalent target functions without relying on spelling.
function predicateCycle(p) {
 const residues = Array.from({length: p.modulus}, (_, n) => holds(p, n));
 const period = residues.findIndex((_, i) => {
  const size = i + 1;
  return p.modulus % size === 0 && residues.every((yes, j) => yes === residues[j % size]);
 }) + 1;
 return residues.slice(0, period);
}
const researchFootprint = task => ({type:'finite-target-derivation', consumer:task.consumer,
 environment:task.environment, goal:predicateCycle(task.goal)});
const consumerIdentity = (task, capability, output) =>
 ({assay: capability, guarantee: {environment: task.environment, consumer: task.consumer, output}});
const measure = (identity, quantity = '1') => ({quantity, identity, guarantee: identity.guarantee});

const INTERMEDIATE = 'finite-intermediate-lemma/v2';
const REDUCTION = 'finite-reduction-discharge/v2';
const EXTENSION = 'finite-domain-extension/v2';
const STATEMENT = 'finite-statement-enablement/v2';
const BLOCKER = 'finite-actionable-blocker/v2';
const STRATEGY = 'finite-strategy/v2';
const TRANSFER = 'finite-research-transfer/v2';
const CONSTRUCTION = 'finite-construction-capability/v2';
const ASSEMBLY = 'finite-joint-assembly/v2';

export const MATHEMATICAL_CATEGORIES = Object.freeze({
 A04: {assay: INTERMEDIATE}, A05: {assay: REDUCTION}, A11: {assay: EXTENSION},
 B01: {assay: STATEMENT}, B04: {assay: BLOCKER}, B05: {assay: STRATEGY}, B07: {assay: TRANSFER},
 C01: {assay: TRANSFER}, C02: {assay: TRANSFER}, C03: {assay: TRANSFER}, C04: {assay: TRANSFER},
 C05: {assay: TRANSFER}, C07: {assay: TRANSFER}, C08: {assay: TRANSFER},
});

const alternate = reference => ({family: 'mathematical-progress', reference, priced: true});
export const MATHEMATICAL_ALTERNATES = Object.freeze({
 A10: {[CONSTRUCTION]: alternate('one separately useful, independently executed finite quotient-construction capability')},
 B06: {[ASSEMBLY]: alternate('one irreducible registered joined-output capability with preserved standalone outcomes')},
});

const axes = {
 [INTERMEDIATE]: ['mathematical-progress', 'exact-usable-finite-intermediate-obligation'],
 [REDUCTION]: ['mathematical-progress', 'exact-registered-finite-reduction-obligation-discharged'],
 [EXTENSION]: ['mathematical-progress', 'distinct-registered-sum-of-squares-capability'],
 [STATEMENT]: ['mathematical-progress', 'independently-usable-faithful-finite-statement'],
 [BLOCKER]: ['mathematical-progress', 'verified-actionable-open-proof-obligation'],
 [STRATEGY]: ['transfer-reuse', 'exact-registered-computation-enabled-under-matched-budget'],
 [TRANSFER]: ['transfer-reuse', 'exact-registered-target-task-enabled-by-source'],
 [CONSTRUCTION]: ['mathematical-progress', 'exact-registered-quotient-construction-capability'],
 [ASSEMBLY]: ['mathematical-progress', 'exact-registered-irreducible-joined-output-capability'],
};
export const MATHEMATICAL_COMPARATORS = Object.freeze(Object.fromEntries(
 Object.entries(axes).map(([name, [family, unit]]) =>
  [name, Object.freeze({family, unit, aggregation: 'disjoint-sum', better: 'increase'})])
));

const sourceKind = Object.freeze({
 B07: 'interface', C01: 'prior-solution', C02: 'published-theorem', C03: 'mathlib-lemma',
 C04: 'formal-proof', C05: 'paper-technique', C07: 'prior-component', C08: 'related-result',
});

function transferContext(task) {
 if (!shape(task, ['id', 'domain', 'environment', 'consumer', 'premise', 'goal', 'cutoff', 'sources', 'prior'])) return false;
 if (!population(task.domain, 2) || ![task.id, task.environment, task.consumer].every(ID) ||
  !WHOLE(task.cutoff) ||
  !predicate(task.premise) || !predicate(task.goal) || !arr(task.sources, 1, 8) ||
  !arr(task.prior, 0, 8) || !uniq(task.prior)) return false;
 const sources = task.sources;
 return sources.every(s => shape(s, ['kind', 'locator', 'release', 'availableAt', 'environment', 'domain', 'input', 'output']) &&
  Object.values(sourceKind).includes(s.kind) && [s.locator, s.release, s.environment].every(ID) &&
  WHOLE(s.availableAt) && BigInt(s.availableAt) <= BigInt(task.cutoff) &&
  population(s.domain, 2) && predicate(s.input) && predicate(s.output) &&
  nonconstant(table(s.domain, s.input)) && entails(s.domain, s.input, s.output)) &&
  uniq(sources.map(hashSource)) && task.prior.every(r => sources.some(s => r === hashSource(s)));
}

const simpleContext = (task, keys) => shape(task, ['domain', 'environment', 'consumer', ...keys]) &&
 population(task.domain, 2) && [task.environment, task.consumer].every(ID);

const obligation = r => shape(r, ['premise', 'claim', 'available']) &&
 predicate(r.premise) && predicate(r.claim) && typeof r.available === 'boolean';

export function validateMathematicalDomain(name, domain) {
 if (name === EXTENSION) {
  exact(shape(domain, ['prior', 'extension']) && arr(domain.prior, 1, 16) &&
   domain.prior.every(r => arr(r, 2, 2) && natural(r[0]) && validSquares(String(r[0]), r[1])) &&
   population(domain.prior.map(r => r[0])) && population(domain.extension) &&
   domain.prior.every(([n]) => domain.extension.includes(n)) &&
   domain.extension.length > domain.prior.length, 'incompatible-domain-extension');
  return;
 }
 if (name === TRANSFER) {
  exact(shape(domain, ['tasks']) && arr(domain.tasks, 1, 8) &&
   domain.tasks.every(transferContext) && uniq(domain.tasks.map(t => t.id)),
  'incompatible-research-source-or-cutoff');
  // Within an enrolled transfer frame, either separate consumer/environment
  // boundaries or disjoint input ranges must justify aggregate additionality.
  const cells = domain.tasks.flatMap(t => t.domain.map(n => canonical([t.consumer, t.environment, n])));
  exact(uniq(cells) && uniq(domain.tasks.map(t => canonical(researchFootprint(t)))),
   'overlapping-research-consumer-obligations');
  return;
 }
 exact(shape(domain, ['task']), 'missing-exact-mathematical-task');
 const t = domain.task;
 let ok = false;
 switch (name) {
 case INTERMEDIATE:
 case REDUCTION:
  ok = simpleContext(t, ['premise', 'claim', 'goal', 'before']) &&
   [t.premise, t.claim, t.goal].every(predicate) && (t.before === null || predicate(t.before));
  break;
 case STATEMENT:
  ok = simpleContext(t, ['original', 'before']) && predicate(t.original) &&
   (t.before === null || predicate(t.before));
  break;
 case BLOCKER:
  ok = simpleContext(t, ['premise', 'goal', 'obligations', 'paths', 'priorDiagnoses']) &&
   [t.premise, t.goal].every(predicate) && arr(t.obligations, 1, 8) && t.obligations.every(obligation) &&
   arr(t.paths, 1, 8) && t.paths.every(p => arr(p, 1, 8) &&
    p.every(i => natural(i, t.obligations.length - 1)) && uniq(p)) &&
   uniq(t.paths.map(canonical)) && arr(t.priorDiagnoses, 0, 8) && uniq(t.priorDiagnoses) &&
   t.priorDiagnoses.every(i => natural(i, t.obligations.length - 1));
  break;
 case STRATEGY:
  ok = simpleContext(t, ['target', 'budget']) && predicate(t.target) && t.target.power === 1 &&
   natural(t.budget, 32) && t.budget > 0;
  break;
 case CONSTRUCTION:
  ok = simpleContext(t, ['divisor', 'prior']) && natural(t.divisor, 100) && t.divisor >= 2 &&
   shape(t.prior, ['decisions', 'quotients']) && arr(t.prior.decisions, 2, 32) &&
   (t.prior.quotients === null || arr(t.prior.quotients, 2, 32));
  break;
 case ASSEMBLY:
  ok = shape(t, ['environment', 'consumer', 'inputs', 'before']) && [t.environment, t.consumer].every(ID) &&
   FINITE_OBLIGATIONS['finite-assembly/v1'].enroll(t.inputs) &&
   shape(t.before, ['left', 'right', 'joint']) && [t.before.left, t.before.right, t.before.joint].every(x => arr(x, 0, 32));
  break;
 }
 exact(ok, 'incompatible-enrolled-mathematical-task');
}

export function mathematicalMaximum(frame) {
 if (frame.assay === EXTENSION) return frame.domain.extension.length - frame.domain.prior.length;
 if (frame.assay === TRANSFER) return frame.domain.tasks.length;
 return 1;
}

function validSquares(coordinate, witness) {
 return WHOLE(coordinate) && arr(witness, 2, 2) && witness.every(z => natural(z, 100)) &&
  BigInt(witness[0]) ** 2n + BigInt(witness[1]) ** 2n === BigInt(coordinate);
}

function extension(frame, coordinate, witness) {
 const d = frame.domain;
 exact(d.extension.some(n => String(n) === coordinate) && validSquares(coordinate, witness),
  'wrong-or-outside-extended-squares-result');
 // Extension populates the same mathematical cells as a special-case result.
 return measure({assay: 'registered-squares/v1', guarantee: {
  coordinate, proposition: 'exists two nonnegative integer squares summing to n within registered domain',
 }}, d.prior.some(([n]) => String(n) === coordinate) ? '0' : '1');
}

function intermediate(task, witness, requiresRegisteredBridge) {
 const {domain, premise, claim, goal, before} = task;
 const rows = claimRows(domain, premise, claim, goal);
 const selected = rows.filter(([, p]) => p);
 const standalone = table(domain, claim);
 const downstream = selected.map(([n, , , result]) => [n, result]);
 exact(nonconstant(table(domain, premise)) && nonconstant(table(domain, claim)) &&
  entails(domain, premise, claim) && entails(domain, claim, goal) &&
  nonconstant(table(domain, goal)) && shape(witness, ['registration', 'checked', 'consumer', 'delivered']) &&
  witness.registration === hash('finite-prerequisite-consumer', {
   environment: task.environment, domain, premise, claim, goal, consumer: task.consumer,
  }) && witness.consumer === task.consumer && same(witness.checked, rows) &&
  same(witness.delivered, requiresRegisteredBridge ? downstream : standalone),
 'unproved-intermediate-proposition-or-registered-dependency');
 const result = {hypotheses: table(domain, premise), intermediate: table(domain, claim)};
 const known = before !== null && same(table(domain, before), result.intermediate);
 return measure(consumerIdentity(task, 'finite-intermediate-obligation/v2', result), known ? '0' : '1');
}

function statement(task, witness) {
 const {domain, original, before} = task;
 const intended = table(domain, original);
 exact(nonconstant(intended) && shape(witness, ['encoding', 'consumer', 'executed']) &&
  predicate(witness.encoding) && witness.consumer === task.consumer &&
  same(table(domain, witness.encoding), intended) && same(witness.executed, intended),
 'missing-faithful-formal-statement-or-consumer');
 exact(before === null || same(table(domain, before), intended), 'prior-misstatement-requires-repair-comparison');
 return measure(consumerIdentity(task, 'finite-statement-access/v2', intended), before === null ? '1' : '0');
}

function blocker(task, witness) {
 const {domain, obligations, paths, premise, goal, priorDiagnoses} = task;
 const signature = p => canonical(table(domain, p));
 const normalized = obligations.map(x => ({
  from: signature(x.premise), to: signature(x.claim), available: x.available,
 }));
 exact(uniq(normalized.map(x => canonical([x.from, x.to]))) &&
  paths.every(path => {
   let known = signature(premise);
   for (const i of path) {
    if (known !== normalized[i].from || !entails(domain, obligations[i].premise, obligations[i].claim)) return false;
    known = normalized[i].to;
   }
   return known === signature(goal);
  }), 'unbound-finite-blocker-paths');
 const missing = paths.map(p => p.filter(i => !obligations[i].available));
 exact(shape(witness, ['blocker', 'missing', 'consumer']) && witness.consumer === task.consumer &&
  natural(witness.blocker, obligations.length - 1) &&
  missing.every(p => p.includes(witness.blocker)) && same(witness.missing, missing),
 'no-verified-critical-open-obligation');
 const b = obligations[witness.blocker];
 return measure(consumerIdentity(task, 'finite-actionable-blocker/v2', {
  goal: table(domain, goal), given: table(domain, premise),
  prerequisite: claimRows(domain, b.premise, b.claim),
 }), priorDiagnoses.includes(witness.blocker) ? '0' : '1');
}

function strategy(task, witness) {
 const {domain, target, budget} = task;
 exact(shape(witness, ['guard', 'callsBefore', 'callsAfter', 'before', 'after']) &&
  predicate(witness.guard) && witness.guard.power === 1 && entails(domain, target, witness.guard),
 'strategy-changes-registered-goal');
 const before = domain.slice(0, budget);
 const after = domain.filter(n => holds(witness.guard, n));
 const result = table(domain, target);
 const prior = result.map(([n, answer]) => [n, before.includes(n) ? answer : null]);
 exact(nonconstant(result) && after.length <= budget && (before.length === domain.length || after.length < domain.length) &&
  same(witness.callsBefore, before) && same(witness.callsAfter, after) &&
  same(witness.before, prior) && same(witness.after, result), 'unproved-matched-strategy-output-or-budget');
 return measure(consumerIdentity(task, 'finite-budgeted-result/v2', result),
  before.length === domain.length ? '0' : '1');
}

// Bounded entailment justifies the checked bridge. Source version, variables,
// selected inputs and execution still have to match the enrolled consumer.
function researchStep(task, source, scale) {
 const {domain, environment} = task;
 const portable = source.kind === 'interface';
 if (portable ? source.environment === environment : source.environment !== environment) return null;
 if (scale === 2 ? source.kind !== 'paper-technique' : scale !== 1) return null;
 const inputs = domain.map(n => n * scale);
 if (!inputs.every(n => source.domain.includes(n))) return null;
 return {
  before: table(inputs, source.input).map(([, yes]) => yes),
  after: table(inputs, source.output).map(([, yes]) => yes),
  rows: domain.map((n, i) => [n, inputs[i], holds(source.input, inputs[i]), holds(source.output, inputs[i])]),
 };
}
const subset = (a, b) => a.every((yes, i) => !yes || b[i]);
const vector = (domain, p) => domain.map(n => holds(p, n));
const pathKey = row => canonical(row);

function stepsReach(initial, steps, goal, {exactInputs = false} = {}) {
 const known = new Map([[pathKey(initial), initial]]);
 for (const step of steps) {
  const applies = exactInputs ? known.has(pathKey(step.before)) :
   [...known.values()].some(predicateVector => subset(predicateVector, step.before));
  if (!applies) return false;
  known.set(pathKey(step.after), step.after);
 }
 return known.has(pathKey(goal));
}
function priorReaches(task, sources, initial, goal) {
 const known = new Map([[pathKey(initial), initial]]);
 for (let pass = 0; pass < task.prior.length; pass++) {
  for (const ref of task.prior) {
   const source = sources.get(ref);
   const attempts = source.kind === 'paper-technique' ? [1, 2] : [1];
   for (const scale of attempts) {
    const step = researchStep(task, source, scale);
    if (step && [...known.values()].some(p => subset(p, step.before))) {
     known.set(pathKey(step.after), step.after);
    }
   }
  }
 }
 return known.has(pathKey(goal));
}

function researchTransfer(frame, task, witness) {
 const category = frame.category;
 const kind = sourceKind[category];
 const from = vector(task.domain, task.premise);
 const to = vector(task.domain, task.goal);
 const called = task.domain.filter((_, i) => from[i]);
 const executed = called.map(n => [n, holds(task.goal, n)]);
 exact(!!kind && from.some(Boolean) && from.some(x => !x) && to.some(x => !x) &&
  executed.every(([, yes]) => yes) && shape(witness, ['steps', 'consumer', 'executed', 'environment']) &&
  witness.consumer === task.consumer && witness.environment === task.environment && same(witness.executed, executed) &&
  arr(witness.steps, category === 'C07' ? 2 : 1, category === 'C07' ? 8 : 1) &&
  witness.steps.every(s => shape(s, ['ref', 'scale', 'rows'])) &&
  uniq(witness.steps.map(s => s.ref)), 'missing-compatible-source-consumer-or-execution');
 const sources = new Map(task.sources.map(s => [hashSource(s), s]));
 const steps = witness.steps.map(s => {
  const source = sources.get(s.ref);
  const step = source?.kind === kind && researchStep(task, source, s.scale);
  exact(step && same(s.rows, step.rows), 'unbound-source-version-or-invalid-transport');
  return step;
 });
 if (category === 'C01') {
  exact(same(steps[0].before, from) && same(steps[0].after, to) && same(task.sources.find(s =>
   hashSource(s) === witness.steps[0].ref).domain, task.domain), 'prior-solution-is-not-exact-target');
 }
 if (category === 'C05') exact(witness.steps[0].scale === 2, 'missing-material-technique-adaptation');
 if (category === 'C08') exact(!same(steps[0].before, from), 'no-distinct-related-result-transport');
 // C07 confirms the actual ordered interface handoff. Alternate existing
 // routes are still tested liberally for prior reach, including subset use.
 exact(stepsReach(from, steps, to, {exactInputs:category==='C07'}),'sources-do-not-establish-registered-target');
 const result = measure(consumerIdentity(task, 'finite-research-target-availability/v2', {
  premise: table(task.domain, task.premise), goal: table(task.domain, task.goal),
 }), priorReaches(task, sources, from, to) ? '0' : '1');
 return {...result, footprint: researchFootprint(task)};
}

function construction(task, witness) {
 const quotients = task.domain.map(n => [n, n % task.divisor === 0 ? n / task.divisor : null]);
 const decisions = quotients.map(([n, quotient]) => [n, quotient !== null]);
 exact(same(task.prior.decisions, decisions) && (task.prior.quotients === null ||
  same(task.prior.quotients, quotients)), 'incompatible-prior-construction-guarantee');
 exact(nonconstant(decisions) && shape(witness, ['division', 'quotients', 'consumer']) &&
  witness.consumer === task.consumer && same(witness.quotients, quotients) &&
  same(witness.division, task.domain.map(n => [n, Math.floor(n / task.divisor), n % task.divisor])),
 'no-independent-usable-construction-beyond-truth');
 return measure(consumerIdentity(task, 'finite-quotient-construction/v2', {divisor: task.divisor, quotients}),
  task.prior.quotients === null ? '1' : '0');
}

function assembly(task, witness) {
 exact(shape(witness, ['consumer', 'coalitions']) && witness.consumer === task.consumer,
  'unbound-joint-assembly-consumer');
 const result = FINITE_OBLIGATIONS['finite-assembly/v1'].verify(task.inputs, witness.coalitions);
 exact(same(task.before.left, result.standaloneLeft) && same(task.before.right, result.standaloneRight) &&
  (task.before.joint.length === 0 || same(task.before.joint, result.joint)), 'incompatible-assembly-counterfactual');
 // Only the prespecified joint query is measured. The standalone guarantees
 // are assessed and preserved but never charged to this unit.
 return measure(consumerIdentity(task, 'finite-irreducible-joint-query/v2', {
  inputs: [task.inputs.left, task.inputs.right], eligible: [task.before.left, task.before.right], result: result.joint,
 }), task.before.joint.length === 0 ? '1' : '0');
}

export function measureMathematicalWitness(frame, coordinate, witness) {
 if (frame.assay === EXTENSION) return extension(frame, coordinate, witness);
 if (frame.assay === TRANSFER) {
  const task = frame.domain.tasks.find(t => t.id === coordinate);
  exact(task, 'unregistered-research-target-task');
  return researchTransfer(frame, task, witness);
 }
 exact(coordinate === 'fixed-obligation', 'unregistered-mathematical-obligation');
 const task = frame.domain.task;
 switch (frame.assay) {
 case INTERMEDIATE: return intermediate(task, witness, false);
 case REDUCTION: return intermediate(task, witness, true);
 case STATEMENT: return statement(task, witness);
 case BLOCKER: return blocker(task, witness);
 case STRATEGY: return strategy(task, witness);
 case CONSTRUCTION: return construction(task, witness);
 case ASSEMBLY: return assembly(task, witness);
 default: throw new Error('unsupported-mathematical-assay');
 }
}
