import { describe, expect, test } from 'vitest';
import { signupPasswordError } from './password';

describe('signupPasswordError', () => {
  test('mínimo 8, letras y números, y que coincida la confirmación', () => {
    expect(signupPasswordError('abc123', 'abc123')).toBe('tooShort');
    expect(signupPasswordError('abcdefgh', 'abcdefgh')).toBe('needsMix');
    expect(signupPasswordError('12345678', '12345678')).toBe('needsMix');
    expect(signupPasswordError('abcd1234', 'abcd1235')).toBe('mismatch');
    expect(signupPasswordError('abcd1234', 'abcd1234')).toBeNull();
  });
});
