'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { termsPath } from '@/lib/legal';
import { TrendingUp, BarChart3, Compass, Briefcase, LayoutGrid, Menu, X, Mail, Globe, LogIn, FlaskConical } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { UserMenu } from '@/components/UserMenu';
import { AuthModal } from '@/components/AuthModal';
import { OnboardingModal } from '@/components/OnboardingModal';

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const t = useTranslations('Navigation');
  const tLegal = useTranslations('Legal');
  const tFooter = useTranslations('Footer');
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const { user, role } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  const navItems = [
    { name: t('home'), path: `/${locale}`, icon: <Compass size={18} /> },
    { name: t('prices'), path: `/${locale}/prices`, icon: <TrendingUp size={18} /> },
    { name: t('indicators'), path: `/${locale}/indicators`, icon: <BarChart3 size={18} /> },
    ...(role === 'ADMIN' ? [{ name: 'Admin', path: `/${locale}/admin`, icon: <Briefcase size={18} /> }] : []),
    // Laboratorio Canary & Phoenix (experimental): solo administradores.
    ...(role === 'ADMIN' ? [{ name: locale === 'es' ? 'Laboratorio' : 'Lab', path: `/${locale}/lab`, icon: <FlaskConical size={18} /> }] : []),
  ];


  // Extracts current page path without locale, and switches the locale prefix
  const switchLocale = (newLocale: string) => {
    if (newLocale === locale) return;
    const parts = pathname.split('/');
    parts[1] = newLocale; // replace locale segment
    router.push(parts.join('/'));
  };

  const currentPathWithoutLocale = pathname.replace(`/${locale}`, '') || '/';

  return (
    <div className="flex flex-col min-h-screen bg-slate-950 text-slate-100 font-sans">
      {/* Auth Modal Component */}
      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
      {/* Cuestionario de alta: perfil de inversionista + aceptación de términos */}
      <OnboardingModal />

      {/* Premium Navbar */}
      <header className="sticky top-0 z-50 border-b border-slate-900 bg-slate-950/80 backdrop-blur-md transition-all duration-300">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between">
          
          {/* Logo */}
          <Link href={`/${locale}`} className="flex items-center gap-2">
            <TrendingUp size={28} className="text-accent-500" />
            <span className="text-xl font-extrabold tracking-tight bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">
              BuyHold<span className="text-accent-500">Time</span>.com
            </span>
          </Link>

          {/* Desktop Nav Links */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => {
              // Exact or start-with matching for active state
              const isHome = item.path === `/${locale}`;
              const isActive = isHome 
                ? pathname === `/${locale}`
                : pathname.startsWith(item.path);

              return (
                <Link
                  key={item.name}
                  href={item.path}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 border ${
                    isActive
                      ? 'bg-accent-500/10 text-accent-400 border-accent-500/20'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/50 border-transparent'
                  }`}
                >
                  {item.icon}
                  {item.name}
                </Link>
              );
            })}
          </nav>

          {/* Right Header Actions */}
          <div className="hidden md:flex items-center gap-3">
            {/* Language Selector */}
            <div className="flex items-center gap-1 text-slate-400 border border-slate-800 rounded-lg px-2 py-1.5 bg-slate-900/30 text-xs">
              <Globe size={13} className="text-slate-500" />
              <button 
                onClick={() => switchLocale('en')}
                className={`hover:text-slate-100 font-semibold px-1 py-0.5 rounded transition ${locale === 'en' ? 'text-accent-400 bg-slate-800' : ''}`}
              >
                EN
              </button>
              <span className="text-slate-800">|</span>
              <button 
                onClick={() => switchLocale('es')}
                className={`hover:text-slate-100 font-semibold px-1 py-0.5 rounded transition ${locale === 'es' ? 'text-accent-400 bg-slate-800' : ''}`}
              >
                ES
              </button>
            </div>

            {/* Auth Button or User Menu */}
            {user ? (
              <UserMenu />
            ) : (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-accent-500/30 bg-accent-500/10 hover:bg-accent-500/20 text-accent-300 text-xs font-extrabold transition cursor-pointer"
              >
                <LogIn size={14} />
                <span>{locale === 'es' ? 'Iniciar Sesión' : 'Sign In'}</span>
              </button>
            )}

            {/* Subscribe Action */}
            <a 
              href="#subscribe" 
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-xs font-bold text-slate-950 bg-accent-400 hover:bg-accent-300 transition-colors shadow-lg shadow-accent-500/10"
            >
              <Mail size={14} />
              {t('ctaSubscribe')}
            </a>
          </div>

          {/* Mobile Actions Container */}
          <div className="flex items-center gap-2 md:hidden">
            {/* Mobile Lang Selector */}
            <div className="flex items-center gap-1 text-slate-400 border border-slate-800 rounded-lg px-2 py-1 bg-slate-900/30 text-xs">
              <button 
                onClick={() => switchLocale('en')}
                className={`hover:text-slate-100 px-1 py-0.5 rounded ${locale === 'en' ? 'text-accent-400 bg-slate-800 font-bold' : ''}`}
              >
                EN
              </button>
              <button 
                onClick={() => switchLocale('es')}
                className={`hover:text-slate-100 px-1 py-0.5 rounded ${locale === 'es' ? 'text-accent-400 bg-slate-800 font-bold' : ''}`}
              >
                ES
              </button>
            </div>

            {/* Auth en móvil (antes solo existía en escritorio: en móvil no había forma de entrar ni registrarse) */}
            {user ? (
              <UserMenu />
            ) : (
              <button
                onClick={() => setIsAuthModalOpen(true)}
                aria-label={locale === 'es' ? 'Iniciar Sesión' : 'Sign In'}
                className="p-2 rounded-lg border border-accent-500/30 bg-accent-500/10 text-accent-300 hover:bg-accent-500/20"
              >
                <LogIn size={18} />
              </button>
            )}

            {/* Hamburger Button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-100 bg-slate-900/50"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>

        </div>
      </header>

      {/* Mobile Sidebar / Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-y-0 right-0 z-40 w-full max-w-xs bg-slate-950 border-l border-slate-900 shadow-2xl p-6 pt-24 flex flex-col gap-4 animate-in slide-in-from-right duration-250">
          <nav className="flex flex-col gap-2">
            {navItems.map((item) => {
              const isHome = item.path === `/${locale}`;
              const isActive = isHome 
                ? pathname === `/${locale}`
                : pathname.startsWith(item.path);

              return (
                <Link
                  key={item.name}
                  href={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center gap-3 p-3 rounded-xl text-sm font-semibold transition-all border ${
                    isActive
                      ? 'bg-accent-500/10 text-accent-400 border-accent-500/20'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900/30 border-transparent'
                  }`}
                >
                  {item.icon}
                  {item.name}
                </Link>
              );
            })}
          </nav>
          {!user && (
            <button
              onClick={() => { setMobileMenuOpen(false); setIsAuthModalOpen(true); }}
              className="flex items-center justify-center gap-2 p-3 mt-4 rounded-xl text-sm font-bold border border-accent-500/30 bg-accent-500/10 text-accent-300 hover:bg-accent-500/20 transition"
            >
              <LogIn size={16} />
              {locale === 'es' ? 'Iniciar Sesión' : 'Sign In'}
            </button>
          )}
          <a
            href="#subscribe"
            onClick={() => setMobileMenuOpen(false)}
            className="flex items-center justify-center gap-2 p-3 mt-4 rounded-xl text-sm font-bold text-slate-950 bg-accent-400 hover:bg-accent-300 transition"
          >
            <Mail size={16} />
            {t('ctaSubscribe')}
          </a>
        </div>
      )}

      {/* Main Content Area */}
      <main className="flex-grow">
        {children}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-900 bg-slate-950/40 py-14 text-slate-500 text-xs" aria-label="Site footer">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 flex flex-col gap-10">
          
          {/* Footer Top Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            
            {/* Brand Column */}
            <div className="flex flex-col gap-3">
              <p className="font-black text-slate-200 text-base tracking-tight">
                BuyHold<span className="text-accent-500">Time</span>.com
              </p>
              <p className="text-slate-500 leading-relaxed text-[11px]">
                {tFooter('description')}
              </p>
            </div>

            {/* Tools Column */}
            <nav aria-label="Tools navigation">
              <p className="font-bold text-slate-400 uppercase tracking-widest text-[10px] mb-3">{tFooter('tools')}</p>
              <ul className="flex flex-col gap-2">
                {[
                  { label: tFooter('toolPrices'), path: `/${locale}/prices` },
                  { label: tFooter('toolCape'), path: `/${locale}/indicators` },
                  { label: tFooter('toolValue'), path: `/${locale}/indicators` },
                  { label: tFooter('toolMargin'), path: `/${locale}/indicators#apalancamiento` },
                  { label: tFooter('toolCalc'), path: `/${locale}#calculadora` },
                ].map(({ label, path }) => (
                  <li key={label}>
                    <Link href={path} className="hover:text-accent-400 transition text-[11px]">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            {/* Popular Stocks Column */}
            <nav aria-label="Popular stocks">
              <p className="font-bold text-slate-400 uppercase tracking-widest text-[10px] mb-3">{tFooter('popular')}</p>
              <ul className="flex flex-col gap-2">
                {['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA'].map((sym) => (
                  <li key={sym}>
                    <Link href={`/${locale}/prices/${sym}`} className="hover:text-accent-400 transition text-[11px]">
                      {tFooter('stockLink', { symbol: sym })}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>

            {/* ETFs & Indexes Column */}
            <nav aria-label="ETF and index analysis">
              <p className="font-bold text-slate-400 uppercase tracking-widest text-[10px] mb-3">{tFooter('etfs')}</p>
              <ul className="flex flex-col gap-2">
                {['SPY', 'QQQ'].map((sym) => (
                  <li key={sym}>
                    <Link href={`/${locale}/prices/${sym}`} className="hover:text-accent-400 transition text-[11px]">
                      {tFooter('etfLink', { symbol: sym })}
                    </Link>
                  </li>
                ))}
                <li className="mt-2 pt-2 border-t border-slate-900">
                  <p className="text-[10px] text-slate-600 leading-relaxed">
                    {tLegal('dataSources')}
                  </p>
                </li>
              </ul>
            </nav>
          </div>

          {/* Footer Bottom */}
          <div className="border-t border-slate-900 pt-6 flex flex-col sm:flex-row justify-between items-center gap-3 text-[11px]">
            <p>
              © {new Date().getFullYear()} BuyHoldTime.com. {tLegal('footer')}{' '}
              <Link href={termsPath(locale)} className="underline decoration-slate-700 underline-offset-2 hover:text-accent-400">
                {tLegal('termsLink')}
              </Link>
            </p>
            <p className="text-slate-700">{tFooter('builtWith')}</p>
          </div>

        </div>
      </footer>

    </div>
  );
};
