'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useLocale, useTranslations } from 'next-intl';
import { AlertCircle, CheckCircle2, Loader2, LogOut, MailCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getApiBase } from '@/lib/apiBase';
import { termsPath } from '@/lib/legal';
import { ANALYTICS_EVENTS, track } from '@/lib/analytics';
import {
  BROKER_LABELS, UCITS_INSTRUMENTS, countryOptions, initialForm, missingFields, toPayload, toggle,
  type OnboardingForm,
} from '@/lib/onboarding';

const field = 'w-full py-2 px-3 rounded-xl bg-slate-950 border text-white text-xs focus:outline-none focus:border-accent-400 transition';
const chip = (on: boolean) =>
  `px-2.5 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${on ? 'border-accent-400 bg-accent-500/15 text-accent-300' : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'}`;

/** Cuestionario obligatorio tras el alta (o al cambiar la versión de los términos). Solo se sale cerrando sesión. */
export const OnboardingModal: React.FC = () => {
  const t = useTranslations('Onboarding');
  const locale = useLocale();
  const { user, onboarding, refreshOnboarding, resendVerification, logout } = useAuth();
  const [form, setForm] = useState<OnboardingForm | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [serverFields, setServerFields] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const countries = useMemo(() => countryOptions(locale), [locale]);

  useEffect(() => {
    if (onboarding?.needed && !form) setForm(initialForm(onboarding.profile, user?.displayName ?? ''));
  }, [onboarding, form, user]);

  // Aviso breve tras guardar (el modal ya se cerró porque `needed` pasó a false).
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => setDone(null), 6000);
    return () => clearTimeout(id);
  }, [done]);

  // Con el cuestionario abierto, la página de fondo no se desplaza (solo el cuerpo del modal).
  const open = Boolean(user && onboarding?.needed && form && !done);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (done) {
    return (
      <div className="fixed bottom-4 right-4 z-[60] max-w-sm p-3 rounded-xl border border-accent-500/40 bg-slate-900 text-xs text-slate-200 shadow-xl flex gap-2">
        <CheckCircle2 size={16} className="text-accent-400 shrink-0" /> {done}
      </div>
    );
  }
  if (!user || !onboarding?.needed || !form) return null;

  const reaccept = Boolean(onboarding.profile?.favoriteBroker); // ya tenía perfil: solo cambió la versión de los términos
  const missing = new Set([...(showErrors ? missingFields(form, onboarding.clauses) : []), ...serverFields]);
  const bad = (k: string) => (missing.has(k) ? 'border-risk-500/70' : 'border-slate-800');
  const set = <K extends keyof OnboardingForm>(k: K, v: OnboardingForm[K]) => setForm({ ...form, [k]: v });
  const isEmailUser = user.providerData.some((p) => p.providerId === 'password');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setServerFields([]);
    if (missingFields(form, onboarding.clauses).length) { setShowErrors(true); setError(t('missing')); return; }
    setSaving(true);
    try {
      const res = await fetch(`${getApiBase()}/auth/onboarding`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await user.getIdToken()}` },
        body: JSON.stringify(toPayload(form, locale)),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const fields = data?.message?.fields ?? data?.fields;
        if (Array.isArray(fields)) { setServerFields(fields); setError(t('missing')); } else setError(t('error'));
        return;
      }
      track(ANALYTICS_EVENTS.onboardingCompleted, { locale });
      setDone(data.welcomeEmail === 'sent' ? t('welcomeSent') : t('welcomeDone'));
      await refreshOnboarding();
    } catch {
      setError(t('error'));
    } finally {
      setSaving(false);
    }
  };

  const select = (k: keyof OnboardingForm, values: string[], label: (v: string) => string) => (
    <select value={form[k] as string} onChange={(e) => set(k, e.target.value as any)} className={`${field} ${bad(k)}`}>
      <option value="">{t('select')}</option>
      {values.map((v) => <option key={v} value={v}>{label(v)}</option>)}
    </select>
  );
  const level = (group: string) => (v: string) => t(`levels.${group}.${v}` as any);
  const brokerLabel = (b: string) => BROKER_LABELS[b] ?? t('other');
  const instrumentLabel = (i: string) => (i === 'STOCKS' ? t('stocks') : i === 'OTHER' ? t('other') : i);
  const Label = ({ children, req }: { children: React.ReactNode; req?: boolean }) => (
    <label className="text-[11px] font-bold text-slate-300">{children}{req && <span className="text-risk-400"> *</span>}</label>
  );

  return (
    // Alto limitado a la ventana: encabezado y pie fijos, solo el cuerpo hace scroll. (Centrar con items-center un
    // formulario más alto que la ventana recortaba el encabezado sin poder llegar a él.)
    <div role="dialog" aria-modal="true" aria-labelledby="onboarding-title" className="fixed inset-0 z-[60] flex items-center justify-center p-2 sm:p-6 bg-slate-950/85 backdrop-blur-md">
      <form onSubmit={submit} className="relative w-full max-w-2xl max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-3rem)] flex flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl text-slate-100 overflow-hidden">
        <div className="shrink-0 flex flex-col gap-1 px-5 sm:px-6 pt-5 pb-4 border-b border-slate-800">
          <h2 id="onboarding-title" className="text-lg sm:text-xl font-extrabold text-white">{reaccept ? t('titleTerms') : t('title')}</h2>
          <p className="text-xs text-slate-400">{reaccept ? t('subtitleTerms') : t('subtitle')}</p>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5 flex flex-col gap-5">

        {isEmailUser && !onboarding.emailVerified && !user.emailVerified && (
          <div className="p-3 rounded-xl border border-caution-500/30 bg-caution-500/5 text-xs text-caution-200 flex flex-wrap items-center gap-2">
            <MailCheck size={14} className="shrink-0" /> <span className="flex-1">{t('verifyBanner')}</span>
            <button type="button" disabled={resent} onClick={async () => { try { await resendVerification(); setResent(true); } catch { /* límite de Firebase */ } }} className="font-bold text-accent-400 hover:underline disabled:opacity-60 cursor-pointer">
              {resent ? t('verifyResent') : t('verifyResend')}
            </button>
          </div>
        )}

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <h3 className="sm:col-span-2 text-xs font-black uppercase tracking-wider text-slate-500">{t('sectionProfile')}</h3>
          <div className="flex flex-col gap-1">
            <Label req>{t('displayName')}</Label>
            <input value={form.displayName} maxLength={80} onChange={(e) => set('displayName', e.target.value)} placeholder={t('displayNamePh')} className={`${field} ${bad('displayName')}`} />
          </div>
          <div className="flex flex-col gap-1">
            <Label req>{t('country')}</Label>
            <select value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value, taxCountry: form.taxCountry || e.target.value })} className={`${field} ${bad('country')}`}>
              <option value="">{t('select')}</option>
              {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <Label req>{t('taxResidency')}</Label>
            <div className="flex gap-2">
              {(['US', 'OTHER'] as const).map((v) => (
                <button key={v} type="button" onClick={() => set('taxResidency', v)} className={`${chip(form.taxResidency === v)} flex-1 py-2 ${missing.has('taxResidency') ? 'border-risk-500/70' : ''}`}>
                  {v === 'US' ? t('taxUS') : t('taxOther')}
                </button>
              ))}
            </div>
          </div>
          {form.taxResidency === 'OTHER' && (
            <div className="flex flex-col gap-1">
              <Label req>{t('taxCountry')}</Label>
              <select value={form.taxCountry} onChange={(e) => set('taxCountry', e.target.value)} className={`${field} ${bad('taxCountry')}`}>
                <option value="">{t('select')}</option>
                {countries.filter((c) => c.code !== 'US').map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
          )}
          {form.taxResidency === 'OTHER' && <p className="sm:col-span-2 text-[11px] text-accent-300/90">{t('ucitsHint')}</p>}
          <div className="flex flex-col gap-1">
            <Label req>{t('favoriteBroker')}</Label>
            {select('favoriteBroker', onboarding.options.brokers, brokerLabel)}
          </div>
          <div className="sm:col-span-2 flex flex-col gap-1.5">
            <Label>{t('brokers')}</Label>
            <div className="flex flex-wrap gap-1.5">
              {onboarding.options.brokers.map((b) => (
                <button key={b} type="button" onClick={() => set('brokers', toggle(form.brokers, b))} className={chip(form.brokers.includes(b) || form.favoriteBroker === b)}>{brokerLabel(b)}</button>
              ))}
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <h3 className="sm:col-span-2 text-xs font-black uppercase tracking-wider text-slate-500">{t('sectionExperience')}</h3>
          <div className="flex flex-col gap-1"><Label req>{t('experience')}</Label>{select('experience', onboarding.options.experience, level('experience'))}</div>
          <div className="flex flex-col gap-1"><Label req>{t('optionsExperience')}</Label>{select('optionsExperience', onboarding.options.optionsExperience, level('optionsExperience'))}</div>
          <div className="flex flex-col gap-1"><Label>{t('riskTolerance')}</Label>{select('riskTolerance', onboarding.options.riskTolerance, level('riskTolerance'))}</div>
          <div className="flex flex-col gap-1"><Label>{t('horizon')}</Label>{select('horizon', onboarding.options.horizon, level('horizon'))}</div>
          <div className="sm:col-span-2 flex flex-col gap-1.5">
            <Label>{t('instruments')}</Label>
            <div className="flex flex-wrap gap-1.5">
              {onboarding.options.instruments.map((i) => (
                <button key={i} type="button" onClick={() => set('instruments', toggle(form.instruments, i))} className={chip(form.instruments.includes(i))}>
                  {instrumentLabel(i)}{UCITS_INSTRUMENTS.has(i) && <span className="ml-1 text-[9px] text-slate-500">UCITS</span>}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className={`flex flex-col gap-2 p-4 rounded-xl border ${missing.has('acceptedClauses') ? 'border-risk-500/60' : 'border-slate-800'} bg-slate-950/60`}>
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-500">{t('sectionTerms')}</h3>
            <span className="text-[10px] text-slate-500">{t('termsVersion', { version: onboarding.termsVersion })}</span>
          </div>
          {onboarding.clauses.map((c) => (
            <label key={c.key} className="flex items-start gap-2.5 text-xs leading-relaxed text-slate-300 cursor-pointer">
              <input type="checkbox" checked={form.acceptedClauses.includes(c.key)} onChange={() => set('acceptedClauses', toggle(form.acceptedClauses, c.key))} className="mt-0.5 h-4 w-4 shrink-0 accent-teal-500" />
              <span>{c.text}{c.required && <span className="text-risk-400"> *</span>}</span>
            </label>
          ))}
          <Link href={termsPath(locale)} target="_blank" className="text-xs font-bold text-accent-400 hover:underline">{t('termsLink')} ↗</Link>
        </section>
        </div>

        <div className="shrink-0 flex flex-col gap-3 px-5 sm:px-6 py-4 border-t border-slate-800 bg-slate-900">
        {error && (
          <div className="p-2.5 rounded-xl bg-risk-500/10 border border-risk-500/30 text-risk-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" /> {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={() => logout()} className="text-xs text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer">
            <LogOut size={13} /> {t('logout')}
          </button>
          <button type="submit" disabled={saving} className="py-2.5 px-5 rounded-xl bg-accent-500 hover:bg-accent-400 text-slate-950 font-black text-xs flex items-center gap-2 disabled:opacity-50 cursor-pointer">
            {saving ? <><Loader2 size={14} className="animate-spin" /> {t('saving')}</> : t('submit')}
          </button>
        </div>
        </div>
      </form>
    </div>
  );
};
