import type { EvalResult } from './matrix.ts';

export function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

export function renderReport(results: EvalResult[], generatedAt: Date = new Date()): string {
  const lines: string[] = [
    '# Eval matrix report',
    '',
    `Generated: ${generatedAt.toISOString()}`,
    '',
    '| Prompt | Fixture | Cases | Accuracy | Precision | Recall | F1 |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const row of results) {
    lines.push(`| ${row.prompt} | ${row.fixture} | ${row.cases} | ${percent(row.accuracy)} | ${percent(row.precision)} | ${percent(row.recall)} | ${percent(row.f1)} |`);
  }
  lines.push('', 'Confusion counts are computed against each fixture line expected label.', '');
  return lines.join(String.fromCharCode(10));
}
