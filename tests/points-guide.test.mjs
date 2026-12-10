import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {readFictionalPolicy} from '../lib/native-recognition/rc2-policy-preview.mjs';
import {CATEGORY_CONTRACTS} from '../contribution-points/scoring-completion-rc/scoring/category-contracts.mjs';

const read = file => JSON.parse(readFileSync(new URL('../lib/native-recognition/' + file, import.meta.url), 'utf-8'));

test('all guide codes have complete public descriptions and exact comparator names', () => {
  const catalogue = Object.values(read('categories.json')).flat();
  const guide = read('category-guide.json');
  assert.equal(catalogue.length, 52);
  assert.deepEqual(Object.keys(guide).sort(), Object.keys(CATEGORY_CONTRACTS).sort());
  assert.deepEqual(catalogue.map(row => row.id).sort(), Object.keys(guide).sort());
  for (const [id, row] of Object.entries(guide)) {
    assert.equal(row.comparator, CATEGORY_CONTRACTS[id].assay);
    for (const field of ['meaning', 'qualifying', 'insufficient', 'evidence', 'measurement', 'overlap', 'correction', 'unit']) {
      assert.ok(row[field].length > 20, id + ' is missing ' + field);
    }
  }
  assert.deepEqual(Object.keys(CATEGORY_CONTRACTS).filter(id => !CATEGORY_CONTRACTS[id].priced), ['A10', 'B06']);
});

test('same evidence distinguishes zero, hold, and two proposed anchors', () => {
  const current = readFictionalPolicy('additional', 'current');
  const earlier = readFictionalPolicy('additional', 'illustrative');
  assert.deepEqual(current.effects, earlier.effects);
  assert.deepEqual(current.policies.map(policy => policy.delta), ['5/3', '10/3']);
  assert.deepEqual(earlier.policies.map(policy => policy.delta), ['7/3', '14/3']);
  assert.deepEqual(readFictionalPolicy('repeat', 'current').policies.map(policy => policy.delta), ['0/1', '0/1']);
  assert.deepEqual(readFictionalPolicy('outside-window', 'current').policies.map(policy => policy.delta), [null, null]);
  for (const result of [current, earlier]) {
    assert.equal(result.posting, false);
    assert.equal(result.officialPoints, null);
  }
  assert.throws(() => readFictionalPolicy(['partition'], 'current'), /Unsupported fictional comparison/);
  assert.throws(() => readFictionalPolicy('partition', 'unavailable'), /Unsupported fictional rule set/);
});

test('partition, participant shares and supported range preserve exact arithmetic', () => {
  const partition = readFictionalPolicy('partition', 'current');
  assert.deepEqual(partition.policies.map(policy => policy.partition), [
    {first:'5/3', second:'5/3', total:'10/3'},
    {first:'5/3', second:'10/3', total:'5/1'},
  ]);
  assert.deepEqual(partition.policies.map(policy => policy.after), ['10/3', '5/1']);
  const collaboration = readFictionalPolicy('collaboration', 'current');
  assert.deepEqual(collaboration.policies.map(policy => policy.allocation.map(row => row.amount)), [
    ['10/9', '5/9'], ['20/9', '10/9'],
  ]);
  const exceptional = readFictionalPolicy('exceptional', 'current');
  assert.deepEqual(exceptional.measures, {before:0, after:13});
  assert.equal(exceptional.heldRange, true);
  assert.deepEqual(exceptional.policies.map(policy => policy.after), ['65/3', '455/3']);
});
