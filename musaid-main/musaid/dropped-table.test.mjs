// لا يجوز أن يبقى كود يستعلم من جدول حُذف (store_technicians): الحذف في core.js فقط
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';

const walk = d => readdirSync(d).flatMap(f => {
  const p = join(d, f);
  if (f === 'node_modules' || f.startsWith('.git')) return [];
  return statSync(p).isDirectory() ? walk(p) : [p];
});

test('لا يوجد كود يستعلم من جدول store_technicians المحذوف', () => {
  const hits = walk('.')
    .filter(f => /\.(js|mjs)$/.test(f) && !f.endsWith('dropped-table.test.mjs'))
    .filter(f => f !== join('src', 'core.js'))
    .filter(f => readFileSync(f, 'utf8').includes('store_technicians'));
  assert.deepEqual(hits, []);
});
