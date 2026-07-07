import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { evaluateMatrix, MatrixError, parseJsonl, parseMatrix, parsePrompt, scorePrompt } from '../src/matrix.ts';
import { renderReport } from '../src/report.ts';

test('parseMatrix reads fixture and prompt sections', () => {
  const config = parseMatrix('[fixture:refunds]' + String.fromCharCode(10) + 'path = fixtures/refunds.jsonl' + String.fromCharCode(10) + '[prompt:baseline]' + String.fromCharCode(10) + 'path = prompts/baseline.prompt' + String.fromCharCode(10));
  assert.equal(config.fixtures.length, 1);
  assert.equal(config.prompts[0]?.name, 'baseline');
  assert.throws(() => parseMatrix('path = nope'), MatrixError);
});

test('parsePrompt normalizes keyword lists', () => {
  const rule = parsePrompt('label: Refund' + String.fromCharCode(10) + 'include: Refund, Failed' + String.fromCharCode(10) + 'exclude: Test' + String.fromCharCode(10), 'baseline');
  assert.equal(rule.label, 'refund');
  assert.deepEqual(rule.include, ['refund', 'failed']);
  assert.deepEqual(rule.exclude, ['test']);
});

test('parseJsonl rejects missing fields', () => {
  assert.throws(() => parseJsonl('{"id":"evt_1"}', 'fixtures'), MatrixError);
});

test('scorePrompt counts confusion cells', () => {
  const rule = parsePrompt('label: refund' + String.fromCharCode(10) + 'include: refund, failed' + String.fromCharCode(10) + 'exclude: test' + String.fromCharCode(10), 'baseline');
  const cases = parseJsonl([
    JSON.stringify({ id: 'evt_1', expected: 'refund', payload: { type: 'refund.failed' } }),
    JSON.stringify({ id: 'evt_2', expected: 'other', payload: { type: 'refund.test' } }),
    JSON.stringify({ id: 'evt_3', expected: 'refund', payload: { type: 'invoice.paid' } }),
  ].join(String.fromCharCode(10)), 'fixtures');
  const result = scorePrompt(rule, 'webhooks', cases);
  assert.equal(result.truePositive, 1);
  assert.equal(result.falseNegative, 1);
  assert.equal(result.trueNegative, 1);
  assert.equal(result.accuracy, 2 / 3);
});

test('renderReport includes score rows', () => {
  const markdown = renderReport([{ prompt: 'baseline', fixture: 'webhooks', cases: 2, truePositive: 1, falsePositive: 0, falseNegative: 0, trueNegative: 1, accuracy: 1, precision: 1, recall: 1, f1: 1 }], new Date('2026-01-01T00:00:00.000Z'));
  assert.ok(markdown.includes('| baseline | webhooks |'));
  assert.ok(markdown.includes('100.0%'));
});

test('evaluateMatrix reads files relative to matrix', () => {
  const dir = mkdtempSync(join(tmpdir(), 'evalmatrix-'));
  try {
    mkdirSync(join(dir, 'fixtures'), { recursive: true });
    mkdirSync(join(dir, 'prompts'), { recursive: true });
    writeFileSync(join(dir, 'fixtures', 'webhooks.jsonl'), JSON.stringify({ id: 'evt_1', expected: 'refund', payload: { type: 'refund.failed' } }) + String.fromCharCode(10));
    writeFileSync(join(dir, 'prompts', 'baseline.prompt'), 'label: refund' + String.fromCharCode(10) + 'include: refund' + String.fromCharCode(10));
    writeFileSync(join(dir, 'matrix.ini'), '[fixture:webhooks]' + String.fromCharCode(10) + 'path = fixtures/webhooks.jsonl' + String.fromCharCode(10) + '[prompt:baseline]' + String.fromCharCode(10) + 'path = prompts/baseline.prompt' + String.fromCharCode(10));
    const results = evaluateMatrix(join(dir, 'matrix.ini'));
    assert.equal(results.length, 1);
    assert.equal(results[0]?.fixture, 'webhooks');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
