/** Bounded fictional comparators derived from the exact V5 category register. */
import {need} from './wire.mjs';
import {MATHEMATICAL_CATEGORIES,MATHEMATICAL_ALTERNATES} from './mathematical-comparators.mjs';

const extensionAssays=Object.freeze({
 D02:'finite-novelty-screen/v2',D03:'finite-independent-confirmation/v2',D04:'finite-adjudicated-repair/v2',
 D06:'finite-integrity-finding/v2',D08:'finite-attempt-reproduction/v2',D09:'finite-discrepancy-resolution/v2',
 D10:'finite-integrity-finding/v2',E01:'matched-proof-encoding/v2',E02:'matched-checker-work/v2',
 E03:'matched-live-storage/v2',E04:'matched-checked-dependencies/v2',E05:'matched-toolchain-failures/v2',
 F01:'finite-open-question/v2',F02:'finite-catalogue-dedup/v2',F04:'finite-workflow-enablement/v2',
 F05:'finite-exposition-correction/v2',F08:'finite-integrity-finding/v2',F09:'finite-workflow-enablement/v2',
 F10:'finite-workflow-enablement/v2',
});

// A null assay names the missing comparator. The signed category still takes
// the same admission path and explicitly abstains before any amount is output.
const rows = {
 A01:['mathematical-progress','finite-root/v1','complete finite modular proof or counterexample'],
 A02:['transfer-reuse','finite-known-interface/v1','faithful formal interface plus an observed consumer in the exact environment'],
 A03:['mathematical-progress','registered-squares/v1','independently useful registered capability within an open domain'],
 A04:['mathematical-progress',null,'standalone useful lemma and exact relation to the root obligation'],
 A05:['mathematical-progress',null,'discharged registered reduction obligation with independently bound dependencies'],
 A06:['mathematical-progress','registered-squares/v1','verified registered integer special case'],
 A07:['mathematical-progress','finite-bound/v1','strict improvement of an upper bound over an unchanged finite domain'],
 A08:['negative-correction','failed-universal/v1','counterexample to a registered finite divisibility claim'],
 A09:['mathematical-progress','finite-equivalence/v1','exhaustive equivalence for a registered finite predicate pair'],
 A10:['mathematical-progress','registered-squares/v1','alternate verified support for the same registered proposition',false],
 A11:['mathematical-progress',null,'strict extension with the earlier proposition and guarantee preserved'],
 B01:['mathematical-progress',null,'faithful independently specified formal statement with independently useful scope'],
 B02:['mathematical-progress','finite-reduction/v1','exhaustive implication from named sufficient predicate to registered target'],
 B03:['transfer-reuse','applied-sieve/v1','executed finite workflow with exact original decisions preserved'],
 B04:['mathematical-progress',null,'exact missing prerequisite and verified impact without claiming its discharge'],
 B05:['transfer-reuse',null,'matched mathematical strategy improvement with protected earlier guarantees'],
 B06:['mathematical-progress','finite-assembly/v1','independent standalone effects and complete separately established coalition counterfactuals',false],
 B07:['transfer-reuse',null,'portable formal interface with independently matched guarantees and exact consumers'],
 C01:['transfer-reuse',null,'exact historical solution locator with same-proposition source authority'],
 C02:['transfer-reuse',null,'independently checked applicability of the exact theorem under its hypotheses'],
 C03:['transfer-reuse',null,'exact library declaration, elaborated application and relevant consumer'],
 C04:['transfer-reuse',null,'verified context-compatible reuse or independently useful exact applicability'],
 C05:['transfer-reuse',null,'exact original source, transformation and independently verified causal use'],
 C06:['negative-correction','failed-universal/v1','verified finite condition under which a proposed approach fails'],
 C07:['transfer-reuse',null,'independently verified handoff and consequential task outcome'],
 C08:['transfer-reuse',null,'verified useful exact relation to target and independently verified earlier work'],
 D01:['assurance','finite-assurance/v1','exhaustive fidelity of a filed parity table against a prescribed predicate'],
 D02:['assurance',null,'exact historical frontier, route identities and independently complete population'],
 D03:['assurance',null,'independent verifier provenance and distinct assurance obligation'],
 D04:['negative-correction',null,'exact objection and adjudication with independently verified consequence'],
 D05:['negative-correction','finite-statement-gap/v1','exact inequivalence between intended and filed finite predicates'],
 D06:['negative-correction',null,'invalid premise plus exact dependent and independently surviving guarantees'],
 D07:['negative-correction','finite-statement-repair/v1','exact prior mismatch and restored statement fidelity under same context'],
 D08:['assurance',null,'exact historical attempt and its material verification failure'],
 D09:['assurance',null,'matched attempts and independent reconciliation of their checked contexts'],
 D10:['negative-correction',null,'independently authorized inert integrity-specific comparator'],
 E01:['efficiency',null,'same proof guarantee, same eligible comparator and exact proof-length metric'],
 E02:['efficiency',null,'same checked guarantee and controlled directly observed elaboration metric'],
 E03:['efficiency',null,'same checked guarantee and controlled directly observed memory metric'],
 E04:['efficiency',null,'exact dependency elimination with unchanged checked guarantees'],
 E05:['efficiency',null,'same proof guarantee across an independently prespecified toolchain matrix'],
 E06:['transfer-reuse','actual-use/v1','exact executed task under a registered consumer for reusable tooling'],
 F01:['programme-service',null,'new independently admitted problem opportunity and fixed benefit definition'],
 F02:['negative-correction',null,'exact publication catalogue duplicate or incorrect entry under an independent comparator'],
 F03:['programme-service','catalogue-resolution/v1','restored exact lookup with unrelated catalogue results preserved'],
 F04:['programme-service',null,'independently measured useful exposition outcome'],
 F05:['negative-correction',null,'consequential corrected exact assertion in a fixed write-up'],
 F06:['transfer-reuse','actual-use/v1','exact executed registered mathematical tool or data consumer'],
 F07:['efficiency','matched-search/v1','exact entry inspections of a toy fixed search service with unchanged result'],
 F08:['negative-correction',null,'independently authorized inert issue-specific comparator'],
 F09:['programme-service',null,'independently verified user reproducibility or accessibility outcome'],
 F10:['programme-service',null,'independently scoped useful function of an exact programme deliverable'],
};

export const CATEGORY_CONTRACTS = Object.freeze(Object.fromEntries(
 Object.entries(rows).map(([id,[family,priorAssay,reference,priced=true]])=>{
  const assay=priorAssay??MATHEMATICAL_CATEGORIES[id]?.assay??extensionAssays[id]??null;
  return [id,Object.freeze({family,assay,reference,priced:priced&&assay!==null})];
 })
));
export const CATEGORY_V5_ARCHIVE_SHA = '0e44f83f309a7d2a1c0cc6a0db0887ba45578d303626af3aff7246e818c359a3';
export const CATEGORY_V5_REGISTER_SHA = '1543596865975a66f4f66184a2ec1070c6fbffe965d79246352179907e7fa183';

export function categoryContract({category,assay}) {
 const c = typeof category==='string' && Object.hasOwn(CATEGORY_CONTRACTS,category) && CATEGORY_CONTRACTS[category];
 need(c,'unregistered-contribution-category');
 need(c.assay!==null,'category-comparator-unavailable:'+category);
 if(assay===c.assay)return c;
 const optional=MATHEMATICAL_ALTERNATES[category];
 need(optional&&Object.hasOwn(optional,assay),'incompatible-category-comparator:'+category);
 return {assay,...optional[assay]};
}
