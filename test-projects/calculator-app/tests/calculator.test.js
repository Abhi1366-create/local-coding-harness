import assert from 'node:assert';
import { add, subtract, multiply } from '../src/calculator.js';

console.log('Running calculator tests...');

assert.strictEqual(add(2, 3), 5, 'add(2, 3) should equal 5');
assert.strictEqual(subtract(10, 4), 6, 'subtract(10, 4) should equal 6');

if (typeof multiply !== 'function') {
  console.error('FAIL: multiply is not implemented!');
  process.exit(1);
}

assert.strictEqual(multiply(3, 4), 12, 'multiply(3, 4) should equal 12');
assert.strictEqual(multiply(-2, 5), -10, 'multiply(-2, 5) should equal -10');

console.log('ALL TESTS PASSED! 100% verified.');
process.exit(0);
