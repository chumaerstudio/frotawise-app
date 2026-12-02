'use client';

import React, { Suspense, useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/hooks/useAuth';
import {
  LayoutDashboard,
  Truck,
  Disc,
  Wrench,
  Database,
  Download,
  Plus,
  Sun,
  Moon,
  Menu,
  X,
  Fuel,
  DollarSign,
  PanelLeftClose,
  PanelLeftOpen,
  Users,
  Route,
  ChevronDown,
  LogOut,
  Search,
  FileWarning,
  CalendarClock,
  UserRound,
  Building2,
} from 'lucide-react';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import {
  APP_BRAND_NAME,
  LOGO_MANAGERWISE,
  LOGO_MANAGERWISE_ICON,
} from '@/assets/brand';
import {
  canAccessSettingsModule,
  getDefaultHomeRoute,
  isRouteAuthorized,
} from '@/lib/permissions';
import { Btn, cx, PageSkeleton } from '@/components/ui';
import { Toast } from '@/components/ui/Toast';
import { GlobalModals } from '@/components/forms/GlobalModals';
import { GlobalSearch } from '@/components/ui/GlobalSearch';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div
          className="min-h-screen flex items-center justify-center"
          style={{ background: '#F3F6FA', color: '#0E2240' }}
        >
          Preparando sua área de trabalho…
        </div>
      }
    >
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </Suspense>
  );
}

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    logout,
    usuario,
    capabilities,
    carregando: authLoading,
    autenticado,
    revalidarSessao,
  } = useAuth();
  const {
    company,
    theme,
    setTheme,
    toast,
    showToast,
    dismissToast,
    pendingConfirmation,
    setPendingConfirmation,
    tireAlerts,
    setShowVehicleModal,
    setShowTireModal,
    setShowMaintenanceModal,
    setShowFineModal,
    setShowFuelModal,
    handleExportBackup,
    liveMode,
    isLoadingLiveData,
    hasLoadedLiveData,
    liveError,
    refreshLiveData,
  } = useEstoquePneus();

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [density, setDensity] = useState<'comfortable' | 'compact'>('comfortable');
  const mobileNavRef = useRef<HTMLElement>(null);
  const openMenuButtonRef = useRef<HTMLButtonElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMobileNavOpen(false);
    setProfileOpen(false);
    setNewOpen(false);
  }, [pathname, searchParams]);

  useEffect(() => {
    if (liveMode) {
      void revalidarSessao(true);
    }
  }, [pathname, liveMode, revalidarSessao]);

  // Redirecionamento seguro quando a rota atual não é autorizada para o usuário.
  const routeAuthorized = !liveMode || !autenticado || isRouteAuthorized(pathname, capabilities);
  const homeHref = getDefaultHomeRoute(capabilities);

  useEffect(() => {
    if (!liveMode || authLoading || !autenticado) return;
    if (!isRouteAuthorized(pathname, capabilities)) {
      router.replace(getDefaultHomeRoute(capabilities));
    }
  }, [liveMode, authLoading, autenticado, pathname, capabilities, router]);

  useEffect(() => {
    const onDashboardRevoked = () => {
      showToast('Seu acesso ao Dashboard foi revogado pelo administrador.', 'warning');
      if (pathname === '/') {
        router.replace('/veiculos');
      }
    };
    window.addEventListener('frotawise:dashboard-revoked', onDashboardRevoked);
    return () => window.removeEventListener('frotawise:dashboard-revoked', onDashboardRevoked);
  }, [pathname, router, showToast]);

  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);

  useEffect(() => {
    if (!profileOpen) return;
    const closeOutside = (event: PointerEvent) => {
      if (!profileRef.current?.contains(event.target as Node)) setProfileOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileOpen(false);
        profileButtonRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', closeOutside);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [profileOpen]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const before = document.body.style.overflow;
    const menuButton = openMenuButtonRef.current;
    document.body.style.overflow = 'hidden';
    mobileNavRef.current?.querySelector<HTMLElement>('.ef-mobile-close')?.focus();
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileNavOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const focusables = Array.from(
        mobileNavRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') || []
      ).filter((el) => getComputedStyle(el).visibility !== 'hidden' && el.getBoundingClientRect().width > 0);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', dismiss);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener('keydown', dismiss);
      menuButton?.focus();
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('ecofrota_v3_sidebar_collapsed');
      if (saved === 'true') setSidebarCollapsed(true);
      if (localStorage.getItem('frotawise-density') === 'compact') setDensity('compact');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const change = (event: Event) => setDensity((event as CustomEvent<'comfortable' | 'compact'>).detail);
    window.addEventListener('frotawise-density-change', change);
    return () => window.removeEventListener('frotawise-density-change', change);
  }, []);

  const mainRef = useRef<HTMLDivElement>(null);
  const previousMainLeft = useRef<number | null>(null);
  const slide = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const el = mainRef.current;
    const left = previousMainLeft.current;
    previousMainLeft.current = null;
    if (!el || left === null || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const delta = left - el.getBoundingClientRect().left;
    slide.current = el.animate([{ transform: `translateX(${delta}px)` }, { transform: 'none' }],
      { duration: 220, easing: 'cubic-bezier(.2,.75,.25,1)' });
    return () => slide.current?.cancel();
  }, [sidebarCollapsed]);

  const toggleSidebar = () => {
    previousMainLeft.current = mainRef.current?.getBoundingClientRect().left ?? null;
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ecofrota_v3_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      // O logout já encerra a sessão local mesmo se o serviço não responder.
    } finally {
      setProfileOpen(false);
      setLoggingOut(false);
      router.replace('/login');
    }
  };

  const displayName = usuario?.nome?.trim() || 'Usuário';
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toLocaleUpperCase('pt-BR');
  const roleLabel =
    usuario?.papel === 'ADMIN'
      ? 'Administrador'
      : usuario?.papel === 'DIRETOR'
        ? 'Diretor'
        : 'Operador';

  const canSeeSettings = canAccessSettingsModule(capabilities);
  const settingsNavLabel = capabilities.canViewCompanySettings
    ? 'Configurações e malha'
    : 'Malha e regras';
  const settingsNavSub = capabilities.canViewCompanySettings
    ? 'Empresa, centros de custo, regras de pneus e preventivas'
    : 'Centros de custo, regras de pneus, preventivas e importação';

  const navItems = useMemo(
    () =>
      [
        {
          href: '/',
          label: 'Dashboard',
          sub: '',
          icon: LayoutDashboard,
          badge: tireAlerts.length || null,
          group: 'Início' as const,
          allowed: capabilities.canAccessDashboard,
        },
        {
          href: '/veiculos',
          label: 'Frota de veículos',
          sub: 'Cadastro e acompanhamento de cada equipamento',
          icon: Truck,
          badge: null,
          group: 'Operação' as const,
          allowed: true,
        },
        {
          href: '/pneus',
          label: 'Pneus e estoque',
          sub: 'Movimentação no chassi, almoxarifado e histórico',
          icon: Disc,
          badge: tireAlerts.length || null,
          group: 'Operação' as const,
          allowed: true,
        },
        {
          href: '/abastecimento',
          label: 'Abastecimento',
          sub: 'Lançamentos de combustível, KM e média de consumo',
          icon: Fuel,
          badge: null,
          group: 'Operação' as const,
          allowed: true,
        },
        {
          href: '/viagens',
          label: 'Viagens',
          sub: 'KM inicial e final, itens transportados e despesas de cada viagem',
          icon: Route,
          badge: null,
          group: 'Operação' as const,
          allowed: true,
        },
        {
          href: '/custos-multas?aba=maintenances',
          label: 'Manutenções',
          sub: 'Serviços, preventivas e corretivas da frota',
          icon: Wrench,
          badge: null,
          group: 'Controle' as const,
          allowed: true,
        },
        {
          href: '/custos-multas?aba=fines',
          label: 'Multas',
          sub: 'Infrações, notificações e acompanhamento',
          icon: FileWarning,
          badge: null,
          group: 'Controle' as const,
          allowed: true,
        },
        {
          href: '/custos-multas?aba=fixed',
          label: 'Custos fixos',
          sub: 'Compromissos recorrentes por veículo',
          icon: CalendarClock,
          badge: null,
          group: 'Controle' as const,
          allowed: true,
        },
        {
          href: '/financeiro',
          label: 'Financeiro',
          sub: 'Pagamentos a vencer, vencidos e pagos por categoria',
          icon: DollarSign,
          badge: null,
          group: 'Controle' as const,
          allowed: true,
        },
        {
          href: '/usuarios',
          label: 'Usuários e acesso',
          sub: 'Gestão de contas, permissões e senhas',
          icon: Users,
          badge: null,
          group: 'Administração' as const,
          allowed: capabilities.canManageUsers,
        },
        {
          href: '/malha-pneus',
          label: settingsNavLabel,
          sub: settingsNavSub,
          icon: Database,
          badge: null,
          group: (capabilities.canViewCompanySettings ? 'Administração' : 'Controle') as
            | 'Administração'
            | 'Controle',
          allowed: canSeeSettings,
        },
      ].filter((item) => item.allowed),
    [
      tireAlerts.length,
      capabilities.canAccessDashboard,
      capabilities.canManageUsers,
      capabilities.canViewCompanySettings,
      canSeeSettings,
      settingsNavLabel,
      settingsNavSub,
    ]
  );

  const visibleGroups = useMemo(
    () =>
      (['Início', 'Operação', 'Controle', 'Administração'] as const).filter((group) =>
        navItems.some((item) => item.group === group)
      ),
    [navItems]
  );

  const activeHref =
    pathname === '/custos-multas'
      ? `/custos-multas?aba=${searchParams.get('aba') || 'maintenances'}`
      : pathname;
  const activeNav =
    navItems.find((n) => n.href === activeHref) ||
    navItems.find((n) => n.href.split('?')[0] === pathname) || {
      label: pathname === '/minha-conta' ? 'Minha conta' : APP_BRAND_NAME,
      sub: pathname === '/minha-conta' ? 'Seus dados e preferências de acesso' : '',
      href: homeHref,
      group: 'Operação',
    };

  const primaryActions: Record<string, { label: string; action: () => void; allowed: boolean }> = {
    '/veiculos': {
      label: 'Cadastrar veículo',
      action: () => setShowVehicleModal(true),
      allowed: capabilities.canManageVehicles,
    },
    '/pneus': {
      label: 'Cadastrar pneu',
      action: () => setShowTireModal(true),
      allowed: capabilities.canManageTires,
    },
    '/abastecimento': {
      label: 'Registrar abastecimento',
      action: () => setShowFuelModal(true),
      allowed: capabilities.canManageFuelings,
    },
    '/custos-multas?aba=maintenances': {
      label: 'Lançar manutenção',
      action: () => setShowMaintenanceModal(true),
      allowed: capabilities.canManageMaintenances,
    },
    '/custos-multas?aba=fines': {
      label: 'Lançar multa',
      action: () => setShowFineModal(true),
      allowed: capabilities.canManageFines,
    },
  };
  const candidatePrimary = primaryActions[activeHref];
  const primaryAction = candidatePrimary?.allowed ? candidatePrimary : null;

  const dashboardQuickCreates = [
    {
      title: 'Veículo',
      onClick: () => setShowVehicleModal(true),
      allowed: capabilities.canManageVehicles,
    },
    {
      title: 'Pneu',
      onClick: () => setShowTireModal(true),
      allowed: capabilities.canManageTires,
    },
    {
      title: 'Manutenção',
      onClick: () => setShowMaintenanceModal(true),
      allowed: capabilities.canManageMaintenances,
    },
    {
      title: 'Abastecimento',
      onClick: () => setShowFuelModal(true),
      allowed: capabilities.canManageFuelings,
    },
  ].filter((a) => a.allowed);

  const companyDisplayName =
    usuario?.nomeEmpresa ||
    (company.nomeEmpresa &&
    company.nomeEmpresa !== 'Carregando empresa...' &&
    company.nomeEmpresa !== 'Sem sessão'
      ? company.nomeEmpresa
      : '');
  const showFullBrand = !sidebarCollapsed || mobileNavOpen;

  return (
    <div className="ef ef-shell" data-theme={theme} data-density={density}>
      {toast && (
        <Toast
          key={toast.k}
          variant={toast.type}
          message={toast.message}
          onClose={() => dismissToast(toast.k)}
        />
      )}
      {mobileNavOpen && (
        <button
          type="button"
          className="ef-mobile-backdrop"
          aria-label="Fechar menu"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <aside
        ref={mobileNavRef}
        id="frotawise-sidebar"
        role={mobileNavOpen ? 'dialog' : undefined}
        aria-modal={mobileNavOpen ? true : undefined}
        aria-label={mobileNavOpen ? 'Menu principal' : undefined}
        className={cx(
          'ef-side',
          sidebarCollapsed && 'ef-side-collapsed',
          mobileNavOpen && 'ef-side-mobile-open'
        )}
      >
        {/* Identidade oficial ManagerWise: altura fixa estável e transição suave entre marca completa e símbolo M */}
        <div
          className={cx(
            'ef-side-brand',
            sidebarCollapsed && !mobileNavOpen && 'is-collapsed'
          )}
        >
          <Link
            href={homeHref}
            onClick={() => setMobileNavOpen(false)}
            title={
              capabilities.canAccessDashboard
                ? `${APP_BRAND_NAME} — Voltar ao Dashboard`
                : `${APP_BRAND_NAME} — Ir para Frota de veículos`
            }
            className="ef-brand-link"
          >
            <img
              src={LOGO_MANAGERWISE}
              alt={APP_BRAND_NAME}
              draggable={false}
              className={cx('ef-brand-full', showFullBrand ? 'is-visible' : 'is-hidden')}
            />
            <img
              src={LOGO_MANAGERWISE_ICON}
              alt={APP_BRAND_NAME}
              draggable={false}
              className={cx('ef-brand-solo', !showFullBrand ? 'is-visible' : 'is-hidden')}
            />
          </Link>

          <div className="ef-brand-controls">
            <button
              type="button"
              onClick={toggleSidebar}
              className="ef-collapse-btn"
              title={sidebarCollapsed ? 'Expandir menu lateral' : 'Minimizar menu lateral'}
              aria-label={sidebarCollapsed ? 'Expandir menu lateral' : 'Minimizar menu lateral'}
            >
              {sidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
            </button>
            <button
              type="button"
              className="ef-mobile-close"
              aria-label="Fechar menu"
              onClick={() => setMobileNavOpen(false)}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Identificação visual da transportadora (preserva logo personalizada em área separada) */}
        {(companyDisplayName || company.logoUrl) && (
          <div
            className={cx(
              'ef-side-company',
              sidebarCollapsed && !mobileNavOpen && 'is-collapsed'
            )}
            title={companyDisplayName || 'Transportadora'}
          >
            <div className="ef-side-company-mark">
              {company.logoUrl ? (
                <img
                  src={company.logoUrl}
                  alt={companyDisplayName ? `Logo de ${companyDisplayName}` : 'Logo da transportadora'}
                  className="h-full w-full object-contain"
                />
              ) : (
                <Building2 size={15} aria-hidden="true" />
              )}
            </div>
            {showFullBrand && (
              <div className="ef-side-company-copy">
                <span>Empresa</span>
                <b>{companyDisplayName || 'Transportadora'}</b>
              </div>
            )}
          </div>
        )}

        <nav className="ef-nav" aria-label="Navegação principal">
          {visibleGroups.map((group) => (
            <div className="ef-nav-section" key={group}>
              <span className="ef-nav-group-title">{group}</span>
              {navItems
                .filter((item) => item.group === group)
                .map((item) => {
                  const Icon = item.icon;
                  const isOn = activeHref === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileNavOpen(false)}
                      title={sidebarCollapsed && !mobileNavOpen ? item.label : undefined}
                      aria-current={isOn ? 'page' : undefined}
                      className={cx('nav', isOn && 'nav-on')}
                    >
                      <span className="flex items-center gap-3">
                        <Icon size={19} className="shrink-0" />
                        <span className="ef-nav-label">{item.label}</span>
                      </span>
                      {item.badge &&
                        (sidebarCollapsed && !mobileNavOpen ? (
                          <span className="mono ef-nav-badge-mini">{item.badge}</span>
                        ) : (
                          <span
                            className="mono ef-t11 font-bold px-2 ef-py0_5 rounded-full"
                            style={{ background: 'var(--brand)', color: '#06213F' }}
                          >
                            {item.badge}
                          </span>
                        ))}
                    </Link>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="ef-side-foot">
          {capabilities.canExportData && (
            <button
              onClick={handleExportBackup}
              title={sidebarCollapsed && !mobileNavOpen ? 'Baixar backup' : undefined}
              className="btn w-full"
              style={{
                background: 'rgba(255,255,255,.08)',
                color: '#fff',
                padding: sidebarCollapsed && !mobileNavOpen ? '10px 0' : undefined,
              }}
            >
              <Download size={16} color="#18B389" className="shrink-0" />
              {showFullBrand && <span>Baixar backup</span>}
            </button>
          )}
          {showFullBrand && (
            <div
              className={cx('ef-t11_5 text-center', capabilities.canExportData && 'mt-3')}
              style={{ color: '#7F93B3', letterSpacing: '.035em' }}
            >
              © {new Date().getFullYear()} {APP_BRAND_NAME}
            </div>
          )}
        </div>
      </aside>

      <div ref={mainRef} className="ef-main">
        <header
          className="ef-topbar px-6 py-4 flex flex-wrap items-center justify-between gap-4 sticky top-0 z-30"
          style={{
            background: 'var(--hdr)',
            backdropFilter: 'blur(10px)',
            borderBottom: '1px solid var(--line)',
          }}
        >
          <span
            aria-hidden
            className="absolute left-0 right-0 pointer-events-none"
            style={{
              bottom: -1,
              height: 2,
              background: 'linear-gradient(90deg, var(--axle), var(--brand) 38%, transparent 72%)',
              opacity: 0.75,
            }}
          />
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={openMenuButtonRef}
              type="button"
              className="ef-mobile-menu icon-btn"
              aria-label="Abrir menu"
              aria-expanded={mobileNavOpen}
              aria-controls="frotawise-sidebar"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={22} />
            </button>
            <div className="min-w-0">
              <h1 className="ef-t22 font-semibold leading-tight">{activeNav.label}</h1>
            </div>
          </div>
          <div className="ef-header-tools">
            <div className="ef-header-actions" aria-label="Ações rápidas">
              <button
                type="button"
                className="ef-header-search"
                onClick={() => setSearchOpen(true)}
                aria-label="Buscar na frota"
              >
                <Search size={17} />
                <span>Buscar na frota</span>
                <kbd>Ctrl K</kbd>
              </button>
              {primaryAction ? (
                <Btn v="primary" icon={Plus} onClick={primaryAction.action}>
                  {primaryAction.label}
                </Btn>
              ) : pathname === '/' && dashboardQuickCreates.length > 0 ? (
                <div className="ef-new-wrap">
                  <Btn
                    v="primary"
                    icon={Plus}
                    aria-expanded={newOpen}
                    onClick={() => setNewOpen((v) => !v)}
                  >
                    Novo <ChevronDown size={14} />
                  </Btn>
                  {newOpen && (
                    <div className="ef-new-menu ef-pop">
                      {dashboardQuickCreates.map((action) => (
                        <button
                          key={action.title}
                          type="button"
                          onClick={() => {
                            setNewOpen(false);
                            action.onClick();
                          }}
                        >
                          {action.title}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
            <div className="ef-header-account">
              <Btn
                icon={theme === 'dark' ? Sun : Moon}
                title="Alternar tema claro/escuro"
                aria-label="Alternar tema claro/escuro"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              />
              {usuario && (
                <div className="ef-profile" ref={profileRef}>
                  <button
                    ref={profileButtonRef}
                    type="button"
                    className="ef-profile-trigger"
                    title="Meu perfil"
                    aria-haspopup="dialog"
                    aria-expanded={profileOpen}
                    aria-controls="frotawise-profile-menu"
                    aria-label={`Abrir perfil de ${displayName}`}
                    onClick={() => setProfileOpen((open) => !open)}
                  >
                    <span className="ef-profile-avatar" aria-hidden="true">
                      {initials}
                    </span>
                    <span className="ef-profile-identity">
                      <b>{displayName.split(' ')[0]}</b>
                      <small>{roleLabel}</small>
                    </span>
                    <ChevronDown
                      size={15}
                      className={cx('ef-profile-chevron', profileOpen && 'is-open')}
                      aria-hidden="true"
                    />
                  </button>
                  {profileOpen && (
                    <div
                      id="frotawise-profile-menu"
                      className="ef-profile-menu ef-pop"
                      role="dialog"
                      aria-label="Meu perfil"
                    >
                      <div className="ef-profile-menu-head">
                        <span className="ef-profile-avatar ef-profile-avatar-large" aria-hidden="true">
                          {initials}
                        </span>
                        <div className="min-w-0">
                          <b className="ef-profile-full-name">{displayName}</b>
                          <span className="ef-profile-email">{usuario.email}</span>
                        </div>
                      </div>
                      <div className="ef-profile-menu-info">
                        <span>Perfil de acesso</span>
                        <b>{roleLabel}</b>
                      </div>
                      <div className="ef-profile-menu-footer">
                        <Link
                          href="/minha-conta"
                          className="ef-profile-account-link"
                          onClick={() => setProfileOpen(false)}
                        >
                          <UserRound size={16} /> Minha conta
                        </Link>
                        <Btn
                          type="button"
                          className="ef-profile-logout w-full"
                          icon={LogOut}
                          loading={loggingOut}
                          loadingLabel="Saindo…"
                          onClick={handleLogout}
                        >
                          Sair da conta
                        </Btn>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="ef-content p-6 flex-1">
          {liveMode && hasLoadedLiveData && isLoadingLiveData && (
            <div role="status" className="ef-refresh-notice mb-4">
              <span className="ef-spin ef-refresh-ring" />
              Atualizando informações…
            </div>
          )}
          {liveMode && liveError && (
            <div
              role="alert"
              className="card p-5 mb-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <strong>Não conseguimos atualizar as informações.</strong>
                <p className="ef-t13 mt-1" style={{ color: 'var(--ink2)' }}>
                  {liveError}
                </p>
              </div>
              <Btn
                onClick={() => refreshLiveData().catch(() => {})}
                loading={isLoadingLiveData}
                loadingLabel="Tentando novamente…"
              >
                Tentar novamente
              </Btn>
            </div>
          )}
          {activeNav.sub && (
            <p className="ef-t13_5 mb-5" style={{ color: 'var(--ink2)' }}>
              {activeNav.sub}
            </p>
          )}
          <div key={pathname} className="ef-rise">
            {liveMode && (authLoading || !routeAuthorized) ? (
              <PageSkeleton label="Verificando permissões de acesso…" />
            ) : liveMode && !hasLoadedLiveData ? (
              !liveError ? <PageSkeleton /> : null
            ) : (
              children
            )}
          </div>
        </main>
      </div>

      {(!liveMode || (hasLoadedLiveData && !authLoading)) && <GlobalModals />}
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      {pendingConfirmation && (
        <ConfirmDialog
          title={pendingConfirmation.title}
          description={pendingConfirmation.description}
          confirmLabel={pendingConfirmation.confirmLabel}
          onConfirm={pendingConfirmation.action}
          onCancel={() => setPendingConfirmation(null)}
        />
      )}
    </div>
  );
}
