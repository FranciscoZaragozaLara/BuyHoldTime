'use client';
// Calculadora de interés compuesto en la home (la misma del simulador, en modo compacto). Recharts se descarga solo
// en el navegador, después del resto de la página.
import dynamic from 'next/dynamic';

const CalculatorPanel = dynamic(() => import('@/components/backtesting/CalculatorPanel').then((m) => ({ default: m.CalculatorPanel })), {
  ssr: false,
  loading: () => <div className="h-[520px] bg-slate-900 border border-slate-800 rounded-xl animate-pulse" />,
});

export function HomeCalculator() {
  return <CalculatorPanel compact />;
}
