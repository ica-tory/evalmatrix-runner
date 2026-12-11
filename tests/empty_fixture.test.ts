import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonl, parsePrompt, scorePrompt } from '../src/matrix.ts';

test('empty fixtures keep zero scores', () => {
  const rule = parsePrompt('label: refund' + String.fromCharCode(10) + 'include: refund' + String.fromCharCode(10), 'baseline');
  const result = scorePrompt(rule, 'empty', parseJsonl('', 'empty'));
  assert.equal(result.cases, 0);
  assert.equal(result.accuracy, 0);
  assert.equal(result.f1, 0);
});
