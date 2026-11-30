import { getApiBase } from '@/lib/apiBase';
import { Layout } from '@/components/Layout';
import { AdminGate } from '@/components/admin/AdminGate';
import { BacktestingClient } from './BacktestingClient';

// Simulador de estrategias (backtesting): solo administradores mientras no sea público (fuera de buscadores).
export const metadata = { title: 'Simulador de estrategias', robots: { index: false, follow: false } };

async function getStrategies() {
  try {
    const base = getApiBase();
    const res = await fetch(`${base}/api/backtesting/strategies`, { cache: 'no-store' });
    if (res.ok) return await res.json();
  } catch {}
  return null;
}
async function getRuns() {
  try {
    const base = getApiBase();
    const res = await fetch(`${base}/api/backtesting/runs`, { cache: 'no-store' });
    if (res.ok) return await res.json();
  } catch {}
  return null;
}

export default async function BacktestingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const strategies = await getStrategies();
  const runs = await getRuns();

  // fallback mock si API no disponible (dev sin backend)
  const fallbackStrategies = [
    { code: 'MALLIK_TQQQ', name: 'Mallik TQQQ (QQQ signal)', version: '1.0' },
    { code: 'BH_QQQ', name: 'Buy & Hold QQQ', version: '1.0' },
    { code: 'BH_TQQQ', name: 'Buy & Hold TQQQ', version: '1.0' },
  ];

  return (
    <Layout>
      <AdminGate locale={locale}>
        <BacktestingClient initialStrategies={strategies || fallbackStrategies} initialRuns={runs} />
      </AdminGate>
    </Layout>
  );
}
