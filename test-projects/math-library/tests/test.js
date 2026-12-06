import assert from 'node:assert';
import { add, subtract, multiply } from '../src/math.js';

console.log('Running math-library test suite...');

assert.strictEqual(add(2, 3), 5, 'add(2, 3) must equal 5');
assert.strictEqual(subtract(10, 4), 6, 'subtract(10, 4) must equal 6');

if (typeof multiply !== 'function') {
  console.error('FAIL: multiply function is not exported!');
  process.exit(1);
}

assert.strictEqual(multiply(6, 7), 42, 'multiply(6, 7) must equal 42');
assert.strictEqual(multiply(-3, 4), -12, 'multiply(-3, 4) must equal -12');

console.log('ALL TESTS PASSED! Verification complete.');
process.exit(0);
