'use client';

import { useState, useEffect, useCallback } from 'react';
import type { AuthenticatedUserDTO, UserCapabilities } from '@/types/domain';
import { httpClient } from '@/lib/http/client';
import { formatRetryAfterWait } from '@/lib/errors';
import { clearSessionScopedCaches } from '@/lib/queryKeys';

export type AuthStatus =
  | 'loading'
  | 'authenticated'
  | 'unauthenticated'
  | 'revoked'
  | 'forbidden';

const DEFAULT_EMPTY_CAPABILITIES: UserCapabilities = Object.freeze({
  canManageVehicles: false,
  canManageTires: false,
  canManageMalha: false,
  canManagePreventiveRules: false,
  canManageFuelings: false,
  canManageMaintenances: false,
  canManageFines: false,
  canImportData: false,
  canExportData: false,
});

export function useAuth() {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthenticatedUserDTO | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState<number | null>(null);

  const fetchSession = useCallback(async (silent = false) => {
    if (!silent) setStatus('loading');
    setErrorMessage(null);
    try {
      const response = await httpClient.get<{ user: AuthenticatedUserDTO }>(
        '/auth/me'
      );
      setUser(response.data.user);
      setStatus('authenticated');
      setRetryAfterSeconds(null);
    } catch (err: unknown) {
      const axiosStatus = (
        err as { response?: { status?: number; data?: { code?: string } } }
      )?.response?.status;
      const errorCode = (err as { response?: { data?: { code?: string } } })
        ?.response?.data?.code;

      // Em erro transitório (429/503) durante revalidação silenciosa, não destrói a sessão atual.
      if (silent && (axiosStatus === 429 || axiosStatus === 503)) {
        return;
      }

      clearSessionScopedCaches();
      setUser(null);

      if (axiosStatus === 403) {
        setStatus('forbidden');
        setErrorMessage(
          'Acesso bloqueado por perfil ou política de rede corporativa.'
        );
      } else if (errorCode === 'SESSION_REVOKED') {
        setStatus('revoked');
        setErrorMessage(
          'Sua sessão foi encerrada porque um novo login foi realizado em outro navegador.'
        );
      } else {
        setStatus('unauthenticated');
      }
    }
  }, []);

  const checkSession = useCallback(async () => {
    await fetchSession(false);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('frotawise:auth-refresh'));
    }
  }, [fetchSession]);

  useEffect(() => {
    void fetchSession(false);
    const onRefresh = () => {
      void fetchSession(true);
    };
    window.addEventListener('frotawise:auth-refresh', onRefresh);
    return () => {
      window.removeEventListener('frotawise:auth-refresh', onRefresh);
    };
  }, [fetchSession]);

  const login = useCallback(async (email: string, password?: string) => {
    setErrorMessage(null);
    setRetryAfterSeconds(null);
    if (!password) {
      setErrorMessage('A senha é obrigatória.');
      return false;
    }

    try {
      clearSessionScopedCaches();
      const response = await httpClient.post<{ user: AuthenticatedUserDTO }>(
        '/auth/login',
        { email, password }
      );
      setUser(response.data.user);
      setStatus('authenticated');
      window.dispatchEvent(new Event('frotawise:session-changed'));
      window.dispatchEvent(new Event('frotawise:auth-refresh'));
      return true;
    } catch (err: unknown) {
      setUser(null);
      const axiosErr = err as {
        response?: {
          status?: number;
          headers?: Record<string, unknown>;
          data?: { detail?: string };
        };
      };
      const statusHttp = axiosErr.response?.status;
      if (statusHttp === 429) {
        const rawRetry = axiosErr.response?.headers?.['retry-after'];
        const seconds =
          typeof rawRetry === 'string' && /^\d+$/.test(rawRetry.trim())
            ? Number(rawRetry.trim())
            : 60;
        setRetryAfterSeconds(seconds);
        setStatus('unauthenticated');
        setErrorMessage(
          `Muitas tentativas de login. ${formatRetryAfterWait(seconds)}`
        );
      } else if (statusHttp === 401) {
        setStatus('unauthenticated');
        setErrorMessage('E-mail ou senha incorretos.');
      } else if (statusHttp === 403) {
        setStatus('forbidden');
        setErrorMessage(
          axiosErr.response?.data?.detail ??
            'Acesso não autorizado para este IP ou perfil.'
        );
      } else {
        setStatus('unauthenticated');
        setErrorMessage(
          typeof axiosErr.response?.data?.detail === 'string'
            ? axiosErr.response.data.detail
            : 'Não foi possível autenticar no momento.'
        );
      }
      return false;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await httpClient.post('/auth/logout');
    } finally {
      clearSessionScopedCaches();
      setUser(null);
      setStatus('unauthenticated');
      window.dispatchEvent(new Event('frotawise:session-ended'));
    }
  }, []);

  return {
    status,
    autenticado: status === 'authenticated' && user !== null,
    carregando: status === 'loading',
    usuario: user,
    capabilities: user?.capabilities ?? DEFAULT_EMPTY_CAPABILITIES,
    erro: errorMessage,
    retryAfterSeconds,
    login,
    logout,
    revalidarSessao: checkSession,
  };
}
