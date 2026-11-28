// Chequeos de operación para las alertas (funciones puras; ops-alerts.service.ts junta los datos y envía):
// fuentes vencidas o sin datos (monitor de frescura), corridas fallidas (data_source_runs) y respaldos de Postgres
// (archivos de estado de deploy/db-backup.sh).
import type { SourceFreshness } from '../admin/data-freshness';

export interface Problem {
  /** Identificador estable (para saber si el problema es nuevo o sigue). */
  key: string;
  text: string;
}

/** Fuentes vencidas (stale) o sin datos; "atrasada" (late) no alerta: es normal unos días tras un feriado. */
export function freshnessProblems(sources: SourceFreshness[], ignore: Set<string> = new Set()): Problem[] {
  return sources
    .filter((s) => !ignore.has(s.id) && (s.status === 'stale' || s.status === 'missing'))
    .map((s) => ({
      key: `data:${s.id}`,
      text: s.error
        ? `${s.id}: no se pudo leer (${s.error.slice(0, 120)})`
        : s.status === 'missing'
          ? `${s.id}: sin datos`
          : `${s.id}: vencida — último dato ${s.lastDate} (hace ${s.ageDays} días; vence a los ${s.staleDays})`,
    }));
}

export type RunRow = { source: string; process: string; status: string; finishedAt: Date | string; message: string | null };

/** Última corrida de cada fuente en error (la consulta trae la más reciente por fuente de los últimos días). */
export function runProblems(latestRuns: RunRow[], ignore: Set<string> = new Set()): Problem[] {
  return latestRuns
    .filter((r) => r.status === 'error' && !ignore.has(r.source))
    .map((r) => ({
      key: `run:${r.source}`,
      text: `${r.source}: falló ${r.process} (${new Date(r.finishedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC)${r.message ? ` — ${r.message.slice(0, 160)}` : ''}`,
    }));
}

export type BackupFiles = { lastOk?: string; lastError?: string; lastRestoreTest?: string };

const stamp = (line?: string): number | null => {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z)/.exec(line?.trim() ?? '');
  return m ? Date.parse(m[1]) : null;
};

/** Respaldos: ninguno, el último de hace más de `maxAgeHours`, error posterior al último bueno o prueba de
 *  restauración fallida o vieja (más de 8 días). */
export function backupProblems(f: BackupFiles, nowMs: number, maxAgeHours = 26): Problem[] {
  const out: Problem[] = [];
  const ok = stamp(f.lastOk), err = stamp(f.lastError), rt = stamp(f.lastRestoreTest);
  if (ok == null) out.push({ key: 'backup:none', text: 'respaldos: no hay ninguno registrado' });
  else if (nowMs - ok > maxAgeHours * 3600e3) out.push({ key: 'backup:old', text: `respaldos: el último es de hace ${Math.round((nowMs - ok) / 3600e3)} h (${f.lastOk!.trim().split(' ')[0]})` });
  if (err != null && (ok == null || err > ok)) out.push({ key: 'backup:error', text: `respaldos: falló — ${f.lastError!.trim().split(' ').slice(1).join(' ').slice(0, 160)}` });
  if (rt != null && /\bFALLO\b/.test(f.lastRestoreTest!)) out.push({ key: 'backup:restore', text: 'respaldos: la prueba de restauración falló' });
  else if (rt != null && nowMs - rt > 8.5 * 864e5) out.push({ key: 'backup:restore-old', text: `respaldos: la última prueba de restauración es de hace ${Math.round((nowMs - rt) / 864e5)} días` });
  return out;
}

export type AlertState = { keys: string[]; sentAt: number };
export type AlertDecision = { send: false } | { send: true; kind: 'new' | 'reminder' | 'resolved'; subject: string; text: string; state: AlertState | null };

/**
 * ¿Enviar? Cuando cambia el conjunto de problemas (nuevos o resueltos), y un recordatorio cada `remindHours`
 * mientras sigan. Sin problemas y sin estado previo: nada.
 */
export function decideAlert(prev: AlertState | null, problems: Problem[], nowMs: number, label: string, remindHours = 24): AlertDecision {
  const keys = [...new Set(problems.map((p) => p.key))].sort();
  const prevKeys = prev?.keys ?? [];
  const same = keys.length === prevKeys.length && keys.every((k, i) => k === prevKeys[i]);
  const when = new Date(nowMs).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
  if (!keys.length) {
    if (!prevKeys.length) return { send: false };
    return { send: true, kind: 'resolved', subject: `${label}: todo en orden`, text: `${label} · ${when}\n\nSe resolvieron los problemas anteriores:\n${prevKeys.map((k) => `• ${k}`).join('\n')}`, state: null };
  }
  if (same && prev && nowMs - prev.sentAt < remindHours * 3600e3) return { send: false };
  const isNew = (p: Problem) => !prevKeys.includes(p.key);
  const fresh = problems.filter(isNew), still = problems.filter((p) => !isNew(p));
  const gone = prevKeys.filter((k) => !keys.includes(k));
  const parts = [
    fresh.length ? `Nuevo:\n${fresh.map((p) => `• ${p.text}`).join('\n')}` : '',
    still.length ? `Sigue:\n${still.map((p) => `• ${p.text}`).join('\n')}` : '',
    gone.length ? `Resuelto:\n${gone.map((k) => `• ${k}`).join('\n')}` : '',
  ].filter(Boolean);
  const kind = same ? 'reminder' : 'new';
  return {
    send: true, kind,
    subject: `${label}: ${problems.length} problema${problems.length === 1 ? '' : 's'}${kind === 'reminder' ? ' (recordatorio)' : ''}`,
    text: `${label} · ${when}\n\n${parts.join('\n\n')}`,
    state: { keys, sentAt: nowMs },
  };
}
