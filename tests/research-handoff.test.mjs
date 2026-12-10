import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {researchHandoff} from '../lib/research-handoff.ts';

const input = {target:'Local.Exact',url:'https://lefttosolve.com/p/Local.Exact',catalogueCommit:'catalogue-version',
  renderedStatement:'theorem fixture : True',statementSource:'https://example.test/statement',
  routes:[],resultAvailable:true,stepsAvailable:true};

test('a handoff pins the rendered statement and preserves alternative route and coverage boundaries', async () => {
  const routes = Array.from({length:10}, (_, index) => ({label:`R${index+1}`,
    proofUrl:`https://example.test/r${index+1}`,refuted:index === 0,
    hypotheses:Array.from({length:8}, (_, step) => ({label:`H${step+1}`,status:step === 0 ? 'Refuted' : 'Open step'})),
  }));
  const text = await researchHandoff({...input, routes, stepsAvailable:false});
  const digest = createHash('sha256').update(input.renderedStatement).digest('hex');
  assert(text.includes(digest));
  assert(text.includes('Reduction R1 · 8 recorded hypotheses · refuted hypothesis'));
  assert(text.includes('Reduction R2 · 8 recorded hypotheses'));
  assert(text.includes('H1 · Refuted'));
  assert(!text.includes('H7'));
  assert(!text.includes('Reduction R9'));
  assert(text.includes('Some reduction or result sources were unavailable'));
  assert(!text.includes('%'));
});

test('a handoff with only a source reference keeps the Lean statement identity unavailable', async () => {
  const text = await researchHandoff({...input,renderedStatement:''});
  assert(text.includes(input.statementSource));
  assert(text.includes('Lean statement text is unavailable in this capture.'));
  assert(!text.includes('Lean statement text SHA-256'));
});
