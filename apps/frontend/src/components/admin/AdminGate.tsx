'use client';
// Muestra su contenido solo a administradores (mismo criterio que /admin y /lab): mientras carga la sesión, un
// indicador; sin rol ADMIN, el aviso de acceso restringido. Los datos de las páginas que envuelve son públicos en el
// API; esto solo las saca de la navegación pública.
import type { ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export function AdminGate({ children, locale }: { children: ReactNode; locale: string }) {
  const { user, role, loading } = useAuth();
  if (loading) return <div className="flex justify-center py-24"><RefreshCw className="animate-spin text-accent-400" size={32} /></div>;
  if (!user || role !== 'ADMIN') {
    return (
      <div className="max-w-4xl mx-auto px-4 py-20 text-center">
        <div className="inline-flex p-4 rounded-full bg-risk-500/10 border border-risk-500/20 text-risk-400 mb-4"><ShieldAlert size={48} /></div>
        <h1 className="text-2xl font-bold text-white mb-2">{locale === 'es' ? 'Acceso restringido' : 'Restricted access'}</h1>
        <p className="text-slate-400">{locale === 'es' ? 'Esta sección es exclusiva para administradores.' : 'This section is for administrators only.'}</p>
      </div>
    );
  }
  return <>{children}</>;
}
