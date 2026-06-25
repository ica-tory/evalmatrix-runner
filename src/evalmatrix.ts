#!/usr/bin/env node
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { evaluateMatrix, MatrixError } from './matrix.ts';
import { renderReport } from './report.ts';

const USAGE = [
  'Usage: evalmatrix <matrix.ini> --out <report.md>',
  '',
  'Options:',
  '  --out <path>  Markdown report destination',
  '  -h, --help    Show this help',
].join(String.fromCharCode(10));

interface CliOptions {
  configPath: string;
  outPath: string;
  help: boolean;
}

export function parseArgs(argv: string[]): CliOptions {
  let configPath = '';
  let outPath = '';
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '-h' || arg === '--help') return { configPath: '', outPath: '', help: true };
    if (arg === '--out') {
      const value = argv[index + 1];
      if (value === undefined) throw new MatrixError('--out needs a path');
      outPath = value;
      index += 1;
    } else if (arg.startsWith('-')) {
      throw new MatrixError(`unknown option: ${arg}`);
    } else if (configPath === '') {
      configPath = arg;
    } else {
      throw new MatrixError(`unexpected argument: ${arg}`);
    }
  }
  if (configPath === '') throw new MatrixError('matrix.ini path is required');
  if (outPath === '') throw new MatrixError('--out path is required');
  return { configPath, outPath, help: false };
}

export function main(argv: string[]): number {
  try {
    const options = parseArgs(argv);
    if (options.help) {
      console.log(USAGE);
      return 0;
    }
    const results = evaluateMatrix(options.configPath);
    writeFileSync(options.outPath, renderReport(results), 'utf8');
    console.log(`wrote ${results.length} matrix rows to ${options.outPath}`);
    return 0;
  } catch (error) {
    if (error instanceof MatrixError) {
      console.error(`evalmatrix: ${error.message}`);
      return 2;
    }
    throw error;
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  process.exitCode = main(process.argv.slice(2));
}
