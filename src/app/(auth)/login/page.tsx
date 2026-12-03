'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import { APP_BRAND_NAME, LOGO_MANAGERWISE } from '@/assets/brand';
import { resolveSafeRedirectTarget } from '@/lib/permissions';
import { Btn, Field } from '@/components/ui';
import { useFormValidation } from '@/hooks/useFormValidation';
import { validateEmail, validateRequiredText } from '@/lib/validation';

export default function LoginPage() {
  const router = useRouter();
  const { login, erro, retryAfterSeconds } = useAuth();
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  const loginValidation = useFormValidation<{ email: string; senha: string }>(
    (draft) => {
      const errs: Record<string, string> = {};
      const emailErr = validateEmail(draft.email);
      if (emailErr) errs.email = emailErr;
      const pwdErr = validateRequiredText(draft.senha, 'Informe sua senha.');
      if (pwdErr) errs.senha = pwdErr;
      return errs;
    },
    { fieldOrder: ['email', 'senha'] }
  );

  useEffect(() => {
    if (retryAfterSeconds && retryAfterSeconds > 0) {
      setCooldown(retryAfterSeconds);
    }
  }, [retryAfterSeconds]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando || cooldown > 0) return;
    if (!loginValidation.validateAll({ email, senha })) return;

    setEnviando(true);
    const loggedUser = await login(email.trim(), senha);
    setEnviando(false);

    if (loggedUser) {
      const rawRedirect =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('redirect')
          : null;
      const safeTarget = resolveSafeRedirectTarget(rawRedirect, loggedUser.capabilities);
      router.replace(safeTarget);
      router.refresh();
    }
  };

  return (
    <div
      className="ef min-h-screen flex items-center justify-center p-6"
      style={{ background: 'linear-gradient(180deg,#0B2342 0%,#08192F 100%)' }}
    >
      <div className="card w-full max-w-md p-8 space-y-6 ef-pop">
        <div
          className="px-6 py-5 rounded-xl flex justify-center items-center"
          style={{ background: 'linear-gradient(135deg,#0B2342 0%,#0F2C52 100%)' }}
        >
          <img
            src={LOGO_MANAGERWISE}
            alt={APP_BRAND_NAME}
            draggable={false}
            className="h-9 w-auto max-w-[230px] object-contain"
          />
        </div>
        <div className="text-center">
          <h1 className="ef-t22 font-semibold">Acesso Corporativo {APP_BRAND_NAME}</h1>
          <p className="ef-t13 mt-1" style={{ color: 'var(--mute)' }}>
            Gestão de Frotas, Chassi Interativo, Custos e Financeiro
          </p>
        </div>
        <form ref={loginValidation.formRef} noValidate onSubmit={handleSubmit} className="space-y-4">
          <Field label="E-mail Corporativo" error={loginValidation.errorFor('email')}>
            <input
              name="email"
              data-field="email"
              type="email"
              required
              autoComplete="username"
              placeholder="voce@empresa.com.br"
              className="inp"
              value={email}
              onBlur={() => loginValidation.handleFieldBlur('email', { email, senha })}
              onChange={(e) => {
                setEmail(e.target.value);
                loginValidation.handleFieldChange('email', { email: e.target.value, senha });
              }}
            />
          </Field>
          <Field label="Senha" error={loginValidation.errorFor('senha')}>
            <input
              name="senha"
              data-field="senha"
              type="password"
              required
              autoComplete="current-password"
              className="inp"
              value={senha}
              onBlur={() => loginValidation.handleFieldBlur('senha', { email, senha })}
              onChange={(e) => {
                setSenha(e.target.value);
                loginValidation.handleFieldChange('senha', { email, senha: e.target.value });
              }}
            />
          </Field>
          {erro && (
            <p role="alert" className="ef-t13" style={{ color: 'var(--red-ink)' }}>
              {erro}
              {cooldown > 0
                ? ` (${cooldown >= 60 ? `${Math.floor(cooldown / 60)}m ${cooldown % 60}s` : `${cooldown}s`})`
                : ''}
            </p>
          )}
          <Btn
            type="submit"
            v="primary"
            className="w-full ef-py3"
            disabled={cooldown > 0}
            loading={enviando}
            loadingLabel="Entrando…"
          >
            {cooldown > 0 ? `Aguarde (${cooldown}s)` : `Entrar no ${APP_BRAND_NAME}`}
          </Btn>
        </form>
      </div>
    </div>
  );
}
