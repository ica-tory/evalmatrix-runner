import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export interface FixtureSpec {
  name: string;
  path: string;
}

export interface PromptSpec {
  name: string;
  path: string;
}

export interface MatrixConfig {
  fixtures: FixtureSpec[];
  prompts: PromptSpec[];
}

export interface PromptRule {
  name: string;
  label: string;
  include: string[];
  exclude: string[];
}

export interface FixtureCase {
  id: string;
  expected: string;
  payload: Record<string, unknown>;
}

export interface EvalResult {
  prompt: string;
  fixture: string;
  cases: number;
  truePositive: number;
  falsePositive: number;
  falseNegative: number;
  trueNegative: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
}

export class MatrixError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MatrixError';
  }
}

interface RawSection {
  kind: string;
  name: string;
  values: Record<string, string>;
}

function splitList(value: string): string[] {
  return value.split(',').map((part) => part.trim().toLowerCase()).filter(Boolean);
}

function parseHeader(header: string): { kind: string; name: string } {
  const body = header.slice(1, -1).trim();
  const colon = body.indexOf(':');
  if (colon <= 0 || colon === body.length - 1) {
    throw new MatrixError(`invalid section header: [${body}]`);
  }
  const kind = body.slice(0, colon).trim().toLowerCase();
  const name = body.slice(colon + 1).trim();
  if (!/^[a-z0-9][a-z0-9_-]{0,31}$/.test(name)) {
    throw new MatrixError(`invalid section name: ${name}`);
  }
  return { kind, name };
}

export function parseMatrix(text: string): MatrixConfig {
  const sections: RawSection[] = [];
  let current: RawSection | null = null;
  const lines = text.split(String.fromCharCode(10));
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith(';')) continue;
    if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
      const header = parseHeader(trimmed);
      current = { ...header, values: {} };
      sections.push(current);
      continue;
    }
    if (current === null) throw new MatrixError(`line ${index + 1}: value outside a section`);
    const equals = trimmed.indexOf('=');
    if (equals <= 0) throw new MatrixError(`line ${index + 1}: expected key = value`);
    const key = trimmed.slice(0, equals).trim().toLowerCase();
    const value = trimmed.slice(equals + 1).trim();
    if (key === '' || value === '') throw new MatrixError(`line ${index + 1}: empty key or value`);
    if (key in current.values) throw new MatrixError(`line ${index + 1}: duplicate key ${key}`);
    current.values[key] = value;
  }
  const fixtures: FixtureSpec[] = [];
  const prompts: PromptSpec[] = [];
  for (const section of sections) {
    if (section.kind !== 'fixture' && section.kind !== 'prompt') {
      throw new MatrixError(`unsupported section kind: ${section.kind}`);
    }
    const path = section.values.path;
    if (path === undefined) throw new MatrixError(`[${section.kind}:${section.name}] is missing path`);
    if (section.kind === 'fixture') fixtures.push({ name: section.name, path });
    else prompts.push({ name: section.name, path });
  }
  if (fixtures.length === 0) throw new MatrixError('matrix needs at least one [fixture:name] section');
  if (prompts.length === 0) throw new MatrixError('matrix needs at least one [prompt:name] section');
  return { fixtures, prompts };
}

export function parsePrompt(text: string, name: string): PromptRule {
  const rule: PromptRule = { name, label: '', include: [], exclude: [] };
  const lines = text.split(String.fromCharCode(10));
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) throw new MatrixError(`${name}: line ${index + 1}: expected key: value`);
    const key = trimmed.slice(0, colon).trim().toLowerCase();
    const value = trimmed.slice(colon + 1).trim();
    if (key === 'label') rule.label = value.toLowerCase();
    else if (key === 'include') rule.include = splitList(value);
    else if (key === 'exclude') rule.exclude = splitList(value);
    else throw new MatrixError(`${name}: line ${index + 1}: unknown key ${key}`);
  }
  if (rule.label === '') throw new MatrixError(`${name}: missing label`);
  if (rule.include.length === 0) throw new MatrixError(`${name}: include needs at least one keyword`);
  return rule;
}

export function readPrompt(path: string, name: string): PromptRule {
  return parsePrompt(readFileSync(path, 'utf8'), name);
}

export function parseJsonl(text: string, source: string): FixtureCase[] {
  const cases: FixtureCase[] = [];
  const lines = text.split(String.fromCharCode(10));
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (trimmed === '') continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new MatrixError(`${source}: line ${index + 1}: invalid JSON`);
    }
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new MatrixError(`${source}: line ${index + 1}: expected an object`);
    }
    const record = parsed as Record<string, unknown>;
    if (typeof record.id !== 'string' || record.id === '') throw new MatrixError(`${source}: line ${index + 1}: missing id`);
    if (typeof record.expected !== 'string' || record.expected === '') throw new MatrixError(`${source}: line ${index + 1}: missing expected`);
    if (typeof record.payload !== 'object' || record.payload === null || Array.isArray(record.payload)) {
      throw new MatrixError(`${source}: line ${index + 1}: payload must be an object`);
    }
    cases.push({ id: record.id, expected: record.expected.toLowerCase(), payload: record.payload as Record<string, unknown> });
  }
  return cases;
}

function matches(rule: PromptRule, payload: Record<string, unknown>): boolean {
  const text = JSON.stringify(payload).toLowerCase();
  if (!rule.include.every((keyword) => text.includes(keyword))) return false;
  return rule.exclude.every((keyword) => !text.includes(keyword));
}

export function scorePrompt(rule: PromptRule, fixture: string, cases: FixtureCase[]): EvalResult {
  let truePositive = 0;
  let falsePositive = 0;
  let falseNegative = 0;
  let trueNegative = 0;
  for (const item of cases) {
    const expected = item.expected === rule.label;
    const predicted = matches(rule, item.payload);
    if (predicted && expected) truePositive += 1;
    else if (predicted) falsePositive += 1;
    else if (expected) falseNegative += 1;
    else trueNegative += 1;
  }
  const total = cases.length;
  const accuracy = total === 0 ? 0 : (truePositive + trueNegative) / total;
  const precision = truePositive + falsePositive === 0 ? 0 : truePositive / (truePositive + falsePositive);
  const recall = truePositive + falseNegative === 0 ? 0 : truePositive / (truePositive + falseNegative);
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { prompt: rule.name, fixture, cases: total, truePositive, falsePositive, falseNegative, trueNegative, accuracy, precision, recall, f1 };
}

export function evaluateMatrix(configPath: string): EvalResult[] {
  const config = parseMatrix(readFileSync(configPath, 'utf8'));
  const base = dirname(configPath);
  const results: EvalResult[] = [];
  for (const promptSpec of config.prompts) {
    const rule = readPrompt(resolve(base, promptSpec.path), promptSpec.name);
    for (const fixtureSpec of config.fixtures) {
      const cases = parseJsonl(readFileSync(resolve(base, fixtureSpec.path), 'utf8'), fixtureSpec.name);
      results.push(scorePrompt(rule, fixtureSpec.name, cases));
    }
  }
  return results;
}
