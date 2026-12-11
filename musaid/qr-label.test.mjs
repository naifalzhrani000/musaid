// اسم المستخدم داخل عنوان رمز QR يجب أن يُهرَّب كي لا يخرج من السمة
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {TextEncoder, TextDecoder} from 'node:util';

const load = () => {
  const ctx = {module: {exports: {}}, TextEncoder, TextDecoder};
  vm.createContext(ctx);
  vm.runInContext(readFileSync('public/qr.js', 'utf8'), ctx);
  return ctx.module.exports;
};

test('تهريب عنوان رمز QR', () => {
  const QR = load();
  const evil = 'x"><img src=x onerror=alert(1)>';
  const out = QR.dotsSvg('https://example.com/u/1', {label: 'رمز QR لملف ' + evil});
  assert.ok(!out.includes('"><img'), 'لا يجوز أن يخرج النص من السمة');
  assert.ok(out.includes('&quot;&gt;&lt;img'));
});
