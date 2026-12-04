'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { AuthenticatedUserDTO, UserCapabilities } from '@/types/domain';
import { httpClient } from '@/lib/http/client';
import { formatRetryAfterWait } from '@/lib/errors';
import { clearSessionScopedCaches } from '@/lib/queryKeys';
import { buildPermissionFingerprint, queryCache } from '@/lib/queryCache';
import { getClientEnv } from '@/config/env';
import { DEMO_ADMIN_CAPABILITIES, EMPTY_CAPABILITIES } from '@/lib/permissions';

export type AuthStatus =
  | 'loading'
  | 'authenticated'
  | 'unauthenticated'
  | 'revoked'
  | 'forbidden';

export interface AuthContextValue {
  status: AuthStatus;
  autenticado: boolean;
  carregando: boolean;
  usuario: AuthenticatedUserDTO | null;
  capabilities: UserCapabilities;
  erro: string | null;
  retryAfterSeconds: number | null;
  login: (email: string, password?: string) => Promise<AuthenticatedUserDTO | null>;
  logout: () => Promise<void>;
  revalidarSessao: (silent?: boolean) => Promise<AuthenticatedUserDTO | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const REVALIDATE_THROTTLE_MS = 12_000;

const DEMO_USER: AuthenticatedUserDTO = Object.freeze({
  id: 'demo-admin',
  nome: 'Administrador Demo',
  email: 'demo@managerwise.local',
  papel: 'ADMIN',
  tenantId: 'demo-tenant',
  nomeEmpresa: 'Operação Demonstrativa',
  dashboardAccess: true,
  canAccessDashboard: true,
  capabilities: DEMO_ADMIN_CAPABILITIES,
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const isApiMode = getClientEnv().appMode === 'API';
  const [status, setStatus] = useState<AuthStatus>(isApiMode ? 'loading' : 'authenticated');
  const [user, setUser] = useState<AuthenticatedUserDTO | null>(isApiMode ? null : DEMO_USER);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryAfterSeconds, setRetryAfterSeconds] = useState<number | null>(null);

  const authGeneration = useRef(0);
  const lastValidationAt = useRef(0);
  const prevDashboardAccess = useRef<boolean | null>(isApiMode ? null : true);
  const inFlightRevalidation = useRef<Promise<AuthenticatedUserDTO | null> | null>(null);
  const userRef = useRef<AuthenticatedUserDTO | null>(user);
  userRef.current = user;

  const applyAuthenticatedUser = useCallback((nextUser: AuthenticatedUserDTO) => {
    const prevDash = prevDashboardAccess.current;
    const nextDash = Boolean(nextUser.capabilities.canAccessDashboard);
    prevDashboardAccess.current = nextDash;
    queryCache.setSessionScope({
      tenantId: nextUser.tenantId,
      userId: nextUser.id,
      permissionFingerprint: buildPermissionFingerprint(
        nextUser.papel,
        nextUser.capabilities as unknown as Record<string, boolean>
      ),
    });
    setUser(nextUser);
    setStatus('authenticated');
    setRetryAfterSeconds(null);
    setErrorMessage(null);
    if (prevDash === true && nextDash === false && typeof window !== 'undefined') {
      queryCache.invalidateDomains(['dashboard']);
      window.dispatchEvent(new Event('frotawise:dashboard-revoked'));
    }
  }, []);

  const fetchSession = useCallback(
    async (silent = false, force = false): Promise<AuthenticatedUserDTO | null> => {
      if (!isApiMode) {
        return DEMO_USER;
      }
      const now = Date.now();
      if (!force && silent && now - lastValidationAt.current < REVALIDATE_THROTTLE_MS) {
        return userRef.current;
      }
      if (inFlightRevalidation.current && silent && !force) {
        return inFlightRevalidation.current;
      }

      const gen = ++authGeneration.current;
      if (!silent) setStatus('loading');
      setErrorMessage(null);

      const task = (async (): Promise<AuthenticatedUserDTO | null> => {
        try {
          const response = await httpClient.get<{ user: AuthenticatedUserDTO }>('/auth/me');
          if (gen !== authGeneration.current) return null;
          lastValidationAt.current = Date.now();
          applyAuthenticatedUser(response.data.user);
          return response.data.user;
        } catch (err: unknown) {
          if (gen !== authGeneration.current) return null;
          const axiosStatus = (
            err as { response?: { status?: number; data?: { code?: string } } }
          )?.response?.status;
          const errorCode = (err as { response?: { data?: { code?: string } } })
            ?.response?.data?.code;

          // Em erro transitório (429/503) durante revalidação silenciosa, preserva estado atual.
          if (silent && (axiosStatus === 429 || axiosStatus === 503)) {
            return null;
          }

          clearSessionScopedCaches();
          prevDashboardAccess.current = null;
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
          return null;
        } finally {
          if (gen === authGeneration.current) {
            inFlightRevalidation.current = null;
          }
        }
      })();

      inFlightRevalidation.current = task;
      return task;
    },
    [isApiMode, applyAuthenticatedUser]
  );

  const checkSession = useCallback(
    async (silent = true) => {
      // Navegações silenciosas respeitam o throttle (12s); chamadas explícitas (silent=false) forçam validação imediata.
      return fetchSession(silent, !silent);
    },
    [fetchSession]
  );

  useEffect(() => {
    if (!isApiMode) return;
    void fetchSession(false, true);

    const onRefresh = () => {
      void fetchSession(true, true);
    };
    const onAuthzMismatch = () => {
      void fetchSession(true, true);
    };
    const onFocus = () => {
      void fetchSession(true, false);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchSession(true, false);
      }
    };

    window.addEventListener('frotawise:auth-refresh', onRefresh);
    window.addEventListener('frotawise:authz-mismatch', onAuthzMismatch);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('frotawise:auth-refresh', onRefresh);
      window.removeEventListener('frotawise:authz-mismatch', onAuthzMismatch);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isApiMode]);

  const login = useCallback(
    async (email: string, password?: string): Promise<AuthenticatedUserDTO | null> => {
      setErrorMessage(null);
      setRetryAfterSeconds(null);
      if (!password) {
        setErrorMessage('A senha é obrigatória.');
        return null;
      }
      if (!isApiMode) {
        applyAuthenticatedUser(DEMO_USER);
        return DEMO_USER;
      }

      const gen = ++authGeneration.current;
      try {
        clearSessionScopedCaches();
        const response = await httpClient.post<{ user: AuthenticatedUserDTO }>(
          '/auth/login',
          { email, password }
        );
        if (gen !== authGeneration.current) return null;
        lastValidationAt.current = Date.now();
        applyAuthenticatedUser(response.data.user);
        window.dispatchEvent(new Event('frotawise:session-changed'));
        return response.data.user;
      } catch (err: unknown) {
        if (gen !== authGeneration.current) return null;
        prevDashboardAccess.current = null;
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
        return null;
      }
    },
    [isApiMode, applyAuthenticatedUser]
  );

  const logout = useCallback(async () => {
    authGeneration.current += 1;
    try {
      if (isApiMode) {
        await httpClient.post('/auth/logout');
      }
    } finally {
      clearSessionScopedCaches();
      prevDashboardAccess.current = null;
      setUser(null);
      setStatus('unauthenticated');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('frotawise:session-ended'));
      }
    }
  }, [isApiMode]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      autenticado: status === 'authenticated' && user !== null,
      carregando: status === 'loading',
      usuario: user,
      capabilities: user?.capabilities ?? (isApiMode ? EMPTY_CAPABILITIES : DEMO_ADMIN_CAPABILITIES),
      erro: errorMessage,
      retryAfterSeconds,
      login,
      logout,
      revalidarSessao: checkSession,
    }),
    [status, user, isApiMode, errorMessage, retryAfterSeconds, login, logout, checkSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de AuthProvider');
  }
  return ctx;
}
