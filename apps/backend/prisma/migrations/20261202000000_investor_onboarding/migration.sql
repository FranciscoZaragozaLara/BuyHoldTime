-- Cuestionario de alta (perfil de inversionista) y evidencia de aceptación de términos. Idempotente.

ALTER TABLE "users"
  ADD COLUMN IF NOT EXISTS "display_name" TEXT,
  ADD COLUMN IF NOT EXISTS "country" TEXT,
  ADD COLUMN IF NOT EXISTS "tax_residency" TEXT,
  ADD COLUMN IF NOT EXISTS "tax_country" TEXT,
  ADD COLUMN IF NOT EXISTS "favorite_broker" TEXT,
  ADD COLUMN IF NOT EXISTS "brokers" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "experience" TEXT,
  ADD COLUMN IF NOT EXISTS "instruments" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN IF NOT EXISTS "options_experience" TEXT,
  ADD COLUMN IF NOT EXISTS "risk_tolerance" TEXT,
  ADD COLUMN IF NOT EXISTS "horizon" TEXT,
  ADD COLUMN IF NOT EXISTS "marketing_opt_in" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "onboarded_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "welcome_email_at" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "terms_acceptances" (
  "id" TEXT NOT NULL,
  "user_id" TEXT NOT NULL,
  "version" TEXT NOT NULL,
  "locale" TEXT NOT NULL,
  "clauses" TEXT[],
  "ip" TEXT,
  "user_agent" TEXT,
  "accepted_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "terms_acceptances_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "terms_acceptances_user_id_idx" ON "terms_acceptances"("user_id");

DO $$ BEGIN
  ALTER TABLE "terms_acceptances" ADD CONSTRAINT "terms_acceptances_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
