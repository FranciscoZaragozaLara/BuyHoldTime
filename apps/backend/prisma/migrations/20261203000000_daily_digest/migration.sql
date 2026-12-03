-- Resumen diario por correo: sesión del último envío por usuario (evita duplicados al reintentar). Idempotente.
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "last_digest_date" DATE;
