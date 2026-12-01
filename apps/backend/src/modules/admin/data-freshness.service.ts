import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { DATA_SOURCES, evaluateSource, LAST_RUNS_SQL, summarize, toRunInfo } from './data-freshness';

/** Frescura de datos por fuente (panel de admin y alertas de operación). */
@Injectable()
export class DataFreshnessService {
  constructor(private readonly prisma: PrismaService) {}

  async report() {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
    // Corridas registradas (fase 2); si la tabla aún no existe, el panel sigue funcionando sin ellas.
    const runRows = await this.prisma.$queryRawUnsafe<{ source: string; last: any; last_ok: Date | null }[]>(LAST_RUNS_SQL).catch(() => []);
    const runsBySource = new Map(runRows.map((r) => [r.source, r]));
    const sources = await Promise.all(DATA_SOURCES.map(async (cfg) => {
      const run = toRunInfo(runsBySource.get(cfg.id));
      try {
        const rows = await this.prisma.$queryRawUnsafe<{ series: string; d: string | null; p?: string | null }[]>(cfg.sql);
        return evaluateSource(cfg, rows, today, undefined, run);
      } catch (e: any) {
        return evaluateSource(cfg, [], today, String(e?.message ?? e).slice(0, 200), run);
      }
    }));
    return { today, generatedAt: new Date().toISOString(), summary: summarize(sources), sources };
  }
}
