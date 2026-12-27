import { expect, test } from 'vitest';
import { cores } from '../src/engine/cores';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1';

test('uses up to four cores, leaving one free, and one where shared memory is missing or untested', () => {
  expect(cores(true, CHROME, 8)).toBe(4);
  expect(cores(true, CHROME, 4)).toBe(3);
  expect(cores(true, CHROME, 1)).toBe(1);
  expect(cores(false, CHROME, 8)).toBe(1);
  expect(cores(true, IPHONE, 6)).toBe(1);
});
