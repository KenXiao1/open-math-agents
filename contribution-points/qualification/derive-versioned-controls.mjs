/** Fixed source-owned semantic corpus for independently reviewed local reservation qualification. */
import {compareVersionedWitnesses,inspectVersionedWitness} from '../scoring-completion-rc/scoring/versioned-effects.mjs';
import {completionWitnesses,versionedCases} from '../scoring-completion-rc/scoring/versioned-cases.mjs';

const earlier=Object.fromEntries(Object.entries(completionWitnesses).map(([category,input])=>
 [category,inspectVersionedWitness(input)]));
const later=Object.fromEntries(Object.entries(versionedCases).map(([name,input])=>
 [name,compareVersionedWitnesses(completionWitnesses[input.category==='A01'?'A01':'F03'],input)]));
console.log(JSON.stringify({earlier,later}));
