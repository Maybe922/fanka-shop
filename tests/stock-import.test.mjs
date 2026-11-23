import test from 'node:test';
import assert from 'node:assert/strict';
import { parseStockImport } from '../src/lib/stock-import.ts';

test('restocking accepts Windows / Mac line endings and UTF-8 BOM, removes whitespace and duplicates', () => {
  assert.deepEqual(parseStockImport('\uFEFF ABC\r\nDEF\rABC\n  \nXYZ '), { secrets: ['ABC','DEF','XYZ'], duplicates: 1, error: '' });
});
test('restocking preserves case and whole secrets; blank imports stay empty', () => {
  assert.deepEqual(parseStockImport('ab cd\nAB CD').secrets, ['ab cd', 'AB CD']);
  assert.deepEqual(parseStockImport(' \r\n ').secrets, []);
});
test('restocking rejects oversized batches without partially importing', () => {
  assert.equal(parseStockImport(Array.from({length:500},(_,i)=>`key-${i}`).join('\n')).secrets.length,500);
  assert.ok(parseStockImport('key\n'.repeat(501)).error);
  const huge = parseStockImport('密'.repeat(70_000));
  assert.ok(huge.error);
  assert.deepEqual(huge.secrets, []);
});
