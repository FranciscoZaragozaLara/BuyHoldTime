/** Mínimo para crear cuenta con correo (Firebase acepta 6; pedimos 8). */
export const MIN_PASSWORD = 8;

/** Error de la contraseña al crear cuenta, o null si es válida. */
export function signupPasswordError(password: string, confirm: string): 'tooShort' | 'needsMix' | 'mismatch' | null {
  if (password.length < MIN_PASSWORD) return 'tooShort';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return 'needsMix';
  if (password !== confirm) return 'mismatch';
  return null;
}
