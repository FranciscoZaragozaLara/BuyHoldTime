import { redirect } from 'next/navigation';

// El simulador se movió a /admin/backtesting (solo administradores mientras no sea público). Redirige los enlaces y
// marcadores viejos conservando ?tab=.
export default async function OldBacktestingPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const tab = (await searchParams).tab;
  redirect(`/${locale}/admin/backtesting${typeof tab === 'string' ? `?tab=${encodeURIComponent(tab)}` : ''}`);
}
