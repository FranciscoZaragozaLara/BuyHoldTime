import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { promises as fs } from 'fs';
import * as path from 'path';
import { PrismaService } from '../../prisma/prisma.service';
import { DataFreshnessService } from '../admin/data-freshness.service';
import { alertChannels } from './notifier';
import { type AlertState, type BackupFiles, backupProblems, decideAlert, freshnessProblems, type Problem, runProblems, type RunRow } from './ops-checks';

/**
 * Alertas de operación por Telegram y/o correo (src/modules/ops/notifier.ts): fuentes de datos vencidas, corridas
 * fallidas y respaldos de Postgres. Revisa a las 08:30 ET todos los días y a las 23:45 ET entre semana (después de
 * los crons de la noche). Avisa cuando aparece o se resuelve un problema y recuerda cada 24 h mientras siga.
 *   ALERTS_CRON=off           apaga la revisión programada (como los demás crons: un solo backend con crons).
 *   ALERT_IGNORE_SOURCES=a,b  fuentes o corridas que no alertan (p. ej. gurufocus si el scraper no corre en la VPS).
 *   BACKUP_STATUS_DIR         carpeta con los archivos de estado de deploy/db-backup.sh (sin ella no se revisan).
 *   ALERT_LABEL               nombre en el asunto (por defecto BuyHoldTime + DOMAIN).
 * El estado de lo ya avisado vive en memoria: tras reiniciar, un problema vigente se avisa una vez más.
 */
@Injectable()
export class OpsAlertsService {
  private readonly logger = new Logger(OpsAlertsService.name);
  private state: AlertState | null = null;
  private running = false;

  constructor(private readonly prisma: PrismaService, private readonly freshness: DataFreshnessService) {}

  private get cronOn() { return (process.env.ALERTS_CRON ?? 'on').trim().toLowerCase() !== 'off'; }
  private get label() { return process.env.ALERT_LABEL?.trim() || `BuyHoldTime${process.env.DOMAIN ? ` (${process.env.DOMAIN})` : ''}`; }
  private get ignore() { return new Set((process.env.ALERT_IGNORE_SOURCES ?? '').split(',').map((s) => s.trim()).filter(Boolean)); }

  @Cron('30 8 * * *', { timeZone: 'America/New_York' })
  async morning() { if (this.cronOn) await this.check(); }

  @Cron('45 23 * * 1-5', { timeZone: 'America/New_York' })
  async evening() { if (this.cronOn) await this.check(); }

  /** Problemas actuales (sin enviar nada). */
  async problems(): Promise<Problem[]> {
    const ignore = this.ignore;
    const report = await this.freshness.report();
    // Última corrida de cada fuente de los últimos 3 días (incluye las del laboratorio y el P/E del Nasdaq).
    const runs = await this.prisma.$queryRawUnsafe<RunRow[]>(
      `SELECT DISTINCT ON (source) source, process, status, finished_at AS "finishedAt", message
       FROM data_source_runs WHERE finished_at > now() - interval '3 days' ORDER BY source, finished_at DESC`,
    ).catch(() => [] as RunRow[]);
    const out = [...freshnessProblems(report.sources, ignore), ...runProblems(runs, ignore)];
    const dir = process.env.BACKUP_STATUS_DIR?.trim();
    if (dir) out.push(...backupProblems(await this.readBackupFiles(dir), Date.now()));
    return out;
  }

  private async readBackupFiles(dir: string): Promise<BackupFiles> {
    const read = (f: string) => fs.readFile(path.join(dir, f), 'utf8').catch(() => undefined);
    const [lastOk, lastError, lastRestoreTest] = await Promise.all([read('last_ok'), read('last_error'), read('last_restore_test')]);
    return { lastOk, lastError, lastRestoreTest };
  }

  /** Revisa y envía si corresponde. */
  async check(): Promise<{ problems: Problem[]; sent: string[]; errors: string[] }> {
    if (this.running) return { problems: [], sent: [], errors: ['ya hay una revisión en curso'] };
    this.running = true;
    try {
      const problems = await this.problems();
      const d = decideAlert(this.state, problems, Date.now(), this.label);
      if (!d.send) return { problems, sent: [], errors: [] };
      const r = await this.deliver(d.subject, d.text);
      // Si ningún canal entregó, no se marca como avisado: se reintenta en la siguiente revisión.
      if (r.sent.length) this.state = d.state;
      this.logger.log(`alerta ${d.kind}: ${problems.length} problema(s) → ${r.sent.join(', ') || 'sin canales'}${r.errors.length ? ` · errores: ${r.errors.join('; ')}` : ''}`);
      return { problems, ...r };
    } catch (e: any) {
      this.logger.error(`revisión de alertas falló: ${e?.message ?? e}`);
      return { problems: [], sent: [], errors: [String(e?.message ?? e)] };
    } finally {
      this.running = false;
    }
  }

  /** Mensaje de prueba por todos los canales configurados (botón de admin). */
  async sendTest() {
    const problems = await this.problems().catch(() => [] as Problem[]);
    const text = `Prueba de alertas de ${this.label}.\n\nProblemas detectados ahora: ${problems.length}${problems.length ? `\n${problems.map((p) => `• ${p.text}`).join('\n')}` : ''}`;
    return { channels: alertChannels().map((c) => c.name), ...(await this.deliver(`${this.label}: prueba de alertas`, text)) };
  }

  private async deliver(subject: string, text: string): Promise<{ sent: string[]; errors: string[] }> {
    const sent: string[] = [], errors: string[] = [];
    for (const ch of alertChannels()) {
      try { await ch.send(subject, text); sent.push(ch.name); } catch (e: any) { errors.push(`${ch.name}: ${e?.message ?? e}`); }
    }
    if (!sent.length && !errors.length) errors.push('sin canales configurados (TELEGRAM_* o SMTP_*)');
    return { sent, errors };
  }
}
