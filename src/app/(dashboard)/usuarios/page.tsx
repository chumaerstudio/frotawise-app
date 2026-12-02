'use client';

import React, { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { KeyRound, LayoutDashboard, Plus, Search, ShieldCheck, UserCog, Users, UserX } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { httpClient } from '@/lib/http/client';
import { friendlyError } from '@/lib/errors';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { Btn, Chip, Empty, Field, FormActions, Modal, PageSkeleton, SectionHead, cx } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { RowActionsMenu } from '@/components/ui/RowActionsMenu';

type User = {
  id: string;
  nome: string;
  email: string;
  role: 'ADMIN' | 'OPERADOR' | 'DIRETOR';
  ativo: boolean;
  permitirIpExterno: boolean;
  limiteVeiculos?: number | null;
  dashboardAccess?: boolean;
  canAccessDashboard?: boolean;
};

const ROLE_NAMES: Record<User['role'], string> = {
  ADMIN: 'Administrador',
  DIRETOR: 'Diretor',
  OPERADOR: 'Operador',
};

const ROLE_DESCRIPTIONS: Record<User['role'], string> = {
  ADMIN: 'Acesso completo a todos os módulos, usuários, permissões e configurações da empresa.',
  DIRETOR: 'Visualização completa de indicadores e módulos operacionais; pode personalizar seu próprio Dashboard.',
  OPERADOR: 'Gerencia veículos, pneus, viagens, custos, financeiro, centros de custo e regras operacionais. Dashboard configurável abaixo.',
};

function DashboardAccessSwitch({
  id,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div
      className="ef-perm-switch-card"
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={`${id}-desc`}
    >
      <div className="ef-perm-switch-copy">
        <div className="flex items-center gap-2">
          <LayoutDashboard size={16} style={{ color: 'var(--teal)' }} aria-hidden="true" />
          <span id={`${id}-label`} className="ef-t13_5 font-semibold">
            Permitir acesso ao Dashboard
          </span>
        </div>
        <p id={`${id}-desc`} className="ef-t12 mt-1" style={{ color: 'var(--mute)' }}>
          Autoriza este operador a visualizar os indicadores consolidados e personalizar seu Dashboard.
        </p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx('ef-switch', checked && 'is-on')}
      >
        <span className="ef-switch-thumb" aria-hidden="true" />
      </button>
    </div>
  );
}

export default function UsuariosPage() {
  const { usuario, capabilities, carregando, autenticado } = useAuth();
  const { showToast } = useEstoquePneus();
  const [users, setUsers] = useState<User[]>([]);
  const [loadError, setLoadError] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    nome: '',
    email: '',
    password: '',
    role: 'OPERADOR' as User['role'],
    limiteVeiculos: '',
    dashboardAccess: false,
  });
  const [editing, setEditing] = useState<User | null>(null);
  const [roleDraft, setRoleDraft] = useState<User['role']>('OPERADOR');
  const [limitDraft, setLimitDraft] = useState('');
  const [dashboardDraft, setDashboardDraft] = useState(false);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [statusUser, setStatusUser] = useState<User | null>(null);
  const isAdmin = capabilities.canManageUsers;

  const load = useCallback(async () => {
    if (!isAdmin) {
      setLoadingUsers(false);
      return;
    }
    setLoadingUsers(true);
    setLoadError('');
    try {
      const response = await httpClient.get<User[]>('/usuarios');
      setUsers(response.data);
    } catch (error) {
      setLoadError(friendlyError(error, 'Não foi possível carregar os usuários.'));
    } finally {
      setLoadingUsers(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = useMemo(
    () =>
      users.filter((u) =>
        `${u.nome} ${u.email} ${ROLE_NAMES[u.role]}`
          .toLocaleLowerCase('pt-BR')
          .includes(query.toLocaleLowerCase('pt-BR'))
      ),
    [users, query]
  );
  const items = visible.slice(page * 12, page * 12 + 12);
  useEffect(() => {
    setPage(0);
  }, [query]);

  const update = async (u: User, patch: Partial<User>) => {
    setBusy(true);
    try {
      await httpClient.patch(`/usuarios/${u.id}`, patch);
      await load();
      showToast('Acesso do usuário atualizado.');
      return true;
    } catch (error) {
      showToast(friendlyError(error), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const parseVehicleLimit = (raw: string): number | null | 'invalid' => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 0) return 'invalid';
    return parsed;
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const limiteVeiculos = parseVehicleLimit(form.limiteVeiculos);
    if (limiteVeiculos === 'invalid') {
      showToast(
        'Informe um limite de veículos inteiro maior ou igual a zero, ou deixe em branco para ilimitado.',
        'error'
      );
      return;
    }
    setBusy(true);
    try {
      await httpClient.post('/usuarios', {
        nome: form.nome,
        email: form.email,
        password: form.password,
        role: form.role,
        permitirIpExterno: false,
        limiteVeiculos,
        dashboardAccess: form.role === 'OPERADOR' ? form.dashboardAccess : false,
      });
      setForm({
        nome: '',
        email: '',
        password: '',
        role: 'OPERADOR',
        limiteVeiculos: '',
        dashboardAccess: false,
      });
      setCreateOpen(false);
      await load();
      showToast('Usuário cadastrado com sucesso.');
    } catch (error) {
      showToast(friendlyError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const reset = async (event: FormEvent) => {
    event.preventDefault();
    if (!resetUser || busy) return;
    if (resetPassword.length < 12) {
      showToast('Informe uma senha de pelo menos 12 caracteres.', 'warning');
      return;
    }
    setBusy(true);
    try {
      await httpClient.post(`/usuarios/${resetUser.id}/reset-password`, {
        newPassword: resetPassword,
      });
      setResetUser(null);
      setResetPassword('');
      showToast('Senha redefinida. As sessões anteriores foram encerradas.');
    } catch (error) {
      showToast(friendlyError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  if (carregando) return <PageSkeleton label="Verificando permissões…" />;
  if (!autenticado) {
    return (
      <div className="card p-6">
        Sua sessão expirou. <a href="/login">Entrar novamente</a>
      </div>
    );
  }
  if (!isAdmin) {
    return (
      <div className="card">
        <Empty
          icon={ShieldCheck}
          title="Acesso restrito"
          text="Apenas administradores podem gerenciar os usuários e permissões. Suas opções pessoais estão em Minha conta."
        />
      </div>
    );
  }

  const editingIsSelf = Boolean(editing && usuario && editing.id === usuario.id);

  return (
    <div className="space-y-5 ef-users-page">
      <div className="card overflow-hidden">
        <SectionHead
          title="Equipe e permissões"
          sub="Gerencie perfis de acesso, autorização individual de Dashboard e limites de cadastro."
        >
          <Btn v="primary" icon={Plus} onClick={() => setCreateOpen(true)}>
            Cadastrar usuário
          </Btn>
        </SectionHead>
        <div className="ef-list-toolbar">
          <label className="ef-list-search">
            <Search size={16} />
            <span className="sr-only">Buscar usuário</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar nome ou e-mail…"
            />
          </label>
          <span className="ef-list-count">
            {visible.length} de {users.length} usuários
          </span>
        </div>
        {loadingUsers ? (
          <PageSkeleton label="Carregando usuários…" />
        ) : loadError ? (
          <div role="alert" className="p-6 space-y-3">
            <p>{loadError}</p>
            <Btn onClick={load}>Tentar novamente</Btn>
          </div>
        ) : visible.length === 0 ? (
          <Empty
            icon={Users}
            title="Nenhum usuário encontrado"
            text={query ? 'Altere os termos da busca.' : 'Cadastre o primeiro usuário da equipe.'}
          />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="tbl ef-table-interactive">
                <thead>
                  <tr>
                    <th>Usuário</th>
                    <th>Perfil</th>
                    <th>Dashboard</th>
                    <th>Limite de veículos</th>
                    <th>Situação</th>
                    <th className="ef-tr">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((u) => {
                    const isSelf = usuario?.id === u.id;
                    const dashAllowed =
                      u.role === 'ADMIN' || u.role === 'DIRETOR'
                        ? true
                        : Boolean(u.canAccessDashboard ?? u.dashboardAccess);
                    return (
                      <tr key={u.id}>
                        <td>
                          <div className="ef-user-name-cell">
                            <span className="ef-user-initials" aria-hidden="true">
                              {u.nome
                                .trim()
                                .split(/\s+/)
                                .slice(0, 2)
                                .map((p) => p[0])
                                .join('')
                                .toUpperCase()}
                            </span>
                            <div className="min-w-0">
                              <b>
                                {u.nome}
                                {isSelf && (
                                  <span
                                    className="ef-t11 ml-1.5 font-normal"
                                    style={{ color: 'var(--mute)' }}
                                  >
                                    (você)
                                  </span>
                                )}
                              </b>
                              <small>{u.email}</small>
                            </div>
                          </div>
                        </td>
                        <td>
                          <Chip tone={u.role === 'ADMIN' ? 'blue' : u.role === 'DIRETOR' ? 'teal' : 'gray'}>
                            {ROLE_NAMES[u.role]}
                          </Chip>
                        </td>
                        <td>
                          {u.role === 'OPERADOR' ? (
                            <Chip tone={dashAllowed ? 'teal' : 'gray'}>
                              {dashAllowed ? 'Autorizado' : 'Bloqueado'}
                            </Chip>
                          ) : (
                            <Chip tone="blue">Padrão do perfil</Chip>
                          )}
                        </td>
                        <td>
                          <Chip tone={u.limiteVeiculos == null ? 'gray' : 'amber'}>
                            {u.limiteVeiculos == null
                              ? 'Ilimitado'
                              : `${u.limiteVeiculos} veículo(s)`}
                          </Chip>
                        </td>
                        <td>
                          <Chip tone={u.ativo ? 'teal' : 'gray'}>
                            {u.ativo ? 'Ativo' : 'Inativo'}
                          </Chip>
                        </td>
                        <td className="ef-tr">
                          <RowActionsMenu
                            label={`Ações de ${u.nome}`}
                            actions={[
                              {
                                label: isSelf ? 'Editar limite de veículos' : 'Editar permissão e limite',
                                icon: UserCog,
                                onClick: () => {
                                  setEditing(u);
                                  setRoleDraft(u.role);
                                  setLimitDraft(
                                    u.limiteVeiculos == null ? '' : String(u.limiteVeiculos)
                                  );
                                  setDashboardDraft(
                                    u.role === 'OPERADOR' ? Boolean(u.dashboardAccess) : false
                                  );
                                },
                              },
                              {
                                label: 'Redefinir senha',
                                icon: KeyRound,
                                onClick: () => {
                                  setResetUser(u);
                                  setResetPassword('');
                                },
                              },
                              ...(!isSelf
                                ? [
                                    {
                                      label: u.ativo ? 'Desativar acesso' : 'Reativar acesso',
                                      icon: UserX,
                                      danger: u.ativo,
                                      onClick: () => setStatusUser(u),
                                    },
                                  ]
                                : []),
                            ]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {visible.length > 12 && (
              <div className="ef-pagination">
                <span>
                  Exibindo {page * 12 + 1}–{Math.min((page + 1) * 12, visible.length)} de{' '}
                  {visible.length}
                </span>
                <div>
                  <Btn sm disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))}>
                    Anterior
                  </Btn>
                  <Btn
                    sm
                    disabled={(page + 1) * 12 >= visible.length}
                    onClick={() => setPage((p) => p + 1)}
                  >
                    Próxima
                  </Btn>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {createOpen && (
        <Modal
          title="Cadastrar usuário"
          onClose={() => {
            if (!busy) setCreateOpen(false);
          }}
          wide
        >
          <form onSubmit={create} className="space-y-4">
            <Field label="Nome completo">
              <input
                className="inp"
                autoFocus
                value={form.nome}
                minLength={2}
                onChange={(e) => setForm((p) => ({ ...p, nome: e.target.value }))}
                required
              />
            </Field>
            <Field label="E-mail">
              <input
                className="inp"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                required
              />
            </Field>
            <Field label="Senha inicial">
              <input
                className="inp"
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={form.password}
                onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                required
              />
              <span className="ef-field-help">Pelo menos 12 caracteres.</span>
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="Perfil de acesso">
                <select
                  className="inp"
                  value={form.role}
                  onChange={(e) => {
                    const nextRole = e.target.value as User['role'];
                    setForm((p) => ({
                      ...p,
                      role: nextRole,
                      dashboardAccess: nextRole === 'OPERADOR' ? p.dashboardAccess : false,
                    }));
                  }}
                >
                  <option value="OPERADOR">Operador</option>
                  <option value="DIRETOR">Diretor</option>
                  <option value="ADMIN">Administrador</option>
                </select>
                <span className="ef-field-help">{ROLE_DESCRIPTIONS[form.role]}</span>
              </Field>
              <Field label="Limite de veículos (opcional)">
                <input
                  className="inp mono"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Ilimitado"
                  value={form.limiteVeiculos}
                  onChange={(e) => setForm((p) => ({ ...p, limiteVeiculos: e.target.value }))}
                />
                <span className="ef-field-help">
                  Quantidade máxima de veículos que este login pode cadastrar. Deixe em branco para ilimitado.
                </span>
              </Field>
            </div>
            {form.role === 'OPERADOR' && (
              <DashboardAccessSwitch
                id="create-user-dashboard-access"
                checked={form.dashboardAccess}
                disabled={busy}
                onChange={(next) => setForm((p) => ({ ...p, dashboardAccess: next }))}
              />
            )}
            <FormActions
              label="Cadastrar usuário"
              onCancel={() => setCreateOpen(false)}
              loading={busy}
              v="primary"
            />
          </form>
        </Modal>
      )}

      {editing && (
        <Modal
          title={`Permissão e limite · ${editing.nome}`}
          onClose={() => {
            if (!busy) setEditing(null);
          }}
        >
          <div className="space-y-4">
            <p className="ef-t13" style={{ color: 'var(--ink2)' }}>
              {editingIsSelf
                ? 'Por segurança, você não pode alterar o próprio perfil ou permissões. É possível ajustar apenas o limite de veículos.'
                : 'Defina o perfil de acesso, a autorização de Dashboard e o limite de veículos. As regras são aplicadas imediatamente pelo servidor.'}
            </p>
            <Field label="Perfil">
              <select
                className="inp"
                disabled={editingIsSelf || busy}
                value={roleDraft}
                onChange={(e) => {
                  const nextRole = e.target.value as User['role'];
                  setRoleDraft(nextRole);
                  // Ao alterar para OPERADOR a partir de outro perfil, inicia bloqueado por segurança.
                  if (nextRole === 'OPERADOR' && editing.role !== 'OPERADOR') {
                    setDashboardDraft(false);
                  } else if (nextRole !== 'OPERADOR') {
                    setDashboardDraft(false);
                  }
                }}
              >
                <option value="OPERADOR">Operador</option>
                <option value="DIRETOR">Diretor</option>
                <option value="ADMIN">Administrador</option>
              </select>
              <span className="ef-field-help">{ROLE_DESCRIPTIONS[roleDraft]}</span>
            </Field>
            {roleDraft === 'OPERADOR' && !editingIsSelf && (
              <DashboardAccessSwitch
                id="edit-user-dashboard-access"
                checked={dashboardDraft}
                disabled={busy}
                onChange={setDashboardDraft}
              />
            )}
            <Field label="Limite de veículos (opcional)">
              <input
                className="inp mono"
                type="number"
                min="0"
                step="1"
                placeholder="Ilimitado"
                value={limitDraft}
                onChange={(e) => setLimitDraft(e.target.value)}
              />
              <span className="ef-field-help">
                Deixe em branco para não limitar o cadastro de veículos deste login.
              </span>
            </Field>
            <div className="flex justify-end gap-2">
              <Btn onClick={() => setEditing(null)} disabled={busy}>
                Cancelar
              </Btn>
              <Btn
                v="primary"
                loading={busy}
                onClick={async () => {
                  const limiteVeiculos = parseVehicleLimit(limitDraft);
                  if (limiteVeiculos === 'invalid') {
                    showToast('Informe um limite de veículos válido ou deixe em branco.', 'error');
                    return;
                  }
                  const patch: Partial<User> = editingIsSelf
                    ? { limiteVeiculos }
                    : {
                        ...(roleDraft !== editing.role ? { role: roleDraft } : {}),
                        limiteVeiculos,
                        ...(roleDraft === 'OPERADOR' ? { dashboardAccess: dashboardDraft } : {}),
                      };
                  if (await update(editing, patch)) setEditing(null);
                }}
              >
                Salvar alterações
              </Btn>
            </div>
          </div>
        </Modal>
      )}

      {resetUser && (
        <Modal
          title={`Redefinir senha · ${resetUser.nome}`}
          onClose={() => {
            if (!busy) setResetUser(null);
          }}
        >
          <form onSubmit={reset} className="space-y-4">
            <p className="ef-t13" style={{ color: 'var(--ink2)' }}>
              Ao confirmar, as sessões anteriores deste usuário serão encerradas.
            </p>
            <Field label="Nova senha">
              <input
                className="inp"
                autoFocus
                autoComplete="new-password"
                type="password"
                minLength={12}
                value={resetPassword}
                onChange={(e) => setResetPassword(e.target.value)}
                required
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Btn onClick={() => setResetUser(null)} disabled={busy}>
                Cancelar
              </Btn>
              <Btn v="primary" type="submit" loading={busy}>
                Redefinir senha
              </Btn>
            </div>
          </form>
        </Modal>
      )}

      {statusUser && (
        <ConfirmDialog
          title={`${statusUser.ativo ? 'Desativar' : 'Reativar'} acesso?`}
          description={`${statusUser.nome} ${
            statusUser.ativo
              ? 'não poderá mais acessar o sistema enquanto estiver inativo.'
              : 'voltará a acessar o sistema conforme sua permissão.'
          }`}
          confirmLabel={statusUser.ativo ? 'Desativar acesso' : 'Reativar acesso'}
          onCancel={() => setStatusUser(null)}
          onConfirm={async () => {
            await update(statusUser, { ativo: !statusUser.ativo });
          }}
        />
      )}
    </div>
  );
}
