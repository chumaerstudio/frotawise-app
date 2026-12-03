'use client';

import React, { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { KeyRound, LayoutDashboard, Plus, Search, ShieldCheck, UserCog, Users, UserX } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { httpClient } from '@/lib/http/client';
import { friendlyError } from '@/lib/errors';
import { useEstoquePneus } from '@/hooks/useFrotaWiseStore';
import { Btn, Chip, Empty, Field, FormActions, FormErrorBanner, Modal, PageSkeleton, SectionHead, cx } from '@/components/ui';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { RowActionsMenu } from '@/components/ui/RowActionsMenu';
import { useFormValidation } from '@/hooks/useFormValidation';
import { validateEmail, validatePassword } from '@/lib/validation';

type User = {
  id: string;
  nome: string;
  email: string;
  role: 'ADMIN' | 'OPERADOR' | 'DIRETOR';
  ativo: boolean;
  permitirIpExterno: boolean;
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
    dashboardAccess: false,
  });
  const [editing, setEditing] = useState<User | null>(null);
  const [roleDraft, setRoleDraft] = useState<User['role']>('OPERADOR');
  const [dashboardDraft, setDashboardDraft] = useState(false);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [statusUser, setStatusUser] = useState<User | null>(null);
  const isAdmin = capabilities.canManageUsers;

  const createValidation = useFormValidation<typeof form>(
    (draft) => {
      const errs: Record<string, string> = {};
      const nome = draft.nome.trim();
      if (!nome) errs.nome = 'Informe o nome completo.';
      else if (nome.length < 2) errs.nome = 'O nome deve ter pelo menos 2 caracteres.';
      else if (nome.length > 255) errs.nome = 'O nome excede o limite máximo de 255 caracteres.';
      const emailErr = validateEmail(draft.email);
      if (emailErr) errs.email = emailErr;
      const pwdErr = validatePassword(draft.password, 12, 'Senha inicial');
      if (pwdErr) errs.password = pwdErr;
      return errs;
    },
    { fieldOrder: ['nome', 'email', 'password', 'role'] }
  );

  const editValidation = useFormValidation<{ role: User['role']; dashboardAccess: boolean }>(
    () => ({}),
    { fieldOrder: ['role', 'dashboardAccess'] }
  );

  const resetValidation = useFormValidation<{ newPassword: string }>(
    (draft) => {
      const errs: Record<string, string> = {};
      const pwdErr = validatePassword(draft.newPassword, 12, 'Nova senha');
      if (pwdErr) errs.newPassword = pwdErr;
      return errs;
    },
    { fieldOrder: ['newPassword'] }
  );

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

  const update = async (u: User, patch: Partial<User>, onError?: (error: unknown) => void) => {
    setBusy(true);
    try {
      await httpClient.patch(`/usuarios/${u.id}`, patch);
      await load();
      showToast('Acesso do usuário atualizado.');
      return true;
    } catch (error) {
      onError?.(error);
      showToast(friendlyError(error), 'error');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!createValidation.validateAll(form)) {
      showToast('Corrija os campos destacados antes de cadastrar o usuário.', 'error');
      return;
    }
    setBusy(true);
    try {
      await httpClient.post('/usuarios', {
        nome: form.nome.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        permitirIpExterno: false,
        dashboardAccess: form.role === 'OPERADOR' ? form.dashboardAccess : false,
      });
      setForm({
        nome: '',
        email: '',
        password: '',
        role: 'OPERADOR',
        dashboardAccess: false,
      });
      createValidation.resetValidation();
      setCreateOpen(false);
      await load();
      showToast('Usuário cadastrado com sucesso.');
    } catch (error) {
      createValidation.applyServerError(error);
      showToast(friendlyError(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  const reset = async (event: FormEvent) => {
    event.preventDefault();
    if (!resetUser || busy) return;
    if (!resetValidation.validateAll({ newPassword: resetPassword })) {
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
      resetValidation.resetValidation();
      showToast('Senha redefinida. As sessões anteriores foram encerradas.');
    } catch (error) {
      resetValidation.applyServerError(error);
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

  return (
    <div className="space-y-5 ef-users-page">
      <div className="card overflow-hidden">
        <SectionHead
          title="Equipe e permissões"
          sub="Gerencie perfis de acesso e autorização individual de Dashboard."
        >
          <Btn
            v="primary"
            icon={Plus}
            onClick={() => {
              createValidation.resetValidation();
              setCreateOpen(true);
            }}
          >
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
                          <Chip tone={u.ativo ? 'teal' : 'gray'}>
                            {u.ativo ? 'Ativo' : 'Inativo'}
                          </Chip>
                        </td>
                        <td className="ef-tr">
                          <RowActionsMenu
                            label={`Ações de ${u.nome}`}
                            actions={[
                              ...(!isSelf ? [{
                                label: 'Editar permissões',
                                icon: UserCog,
                                onClick: () => {
                                  editValidation.resetValidation();
                                  setEditing(u);
                                  setRoleDraft(u.role);
                                  setDashboardDraft(u.role === 'OPERADOR' ? Boolean(u.dashboardAccess) : false);
                                },
                              }] : []),
                              {
                                label: 'Redefinir senha',
                                icon: KeyRound,
                                onClick: () => {
                                  resetValidation.resetValidation();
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
            if (!busy) {
              setCreateOpen(false);
              createValidation.resetValidation();
            }
          }}
          wide
        >
          <form ref={createValidation.formRef} noValidate onSubmit={create} className="space-y-4">
            <FormErrorBanner message={createValidation.formError} />
            <Field label="Nome completo" error={createValidation.errorFor('nome')}>
              <input
                name="nome"
                data-field="nome"
                className="inp"
                autoFocus
                value={form.nome}
                minLength={2}
                onBlur={() => createValidation.handleFieldBlur('nome', form)}
                onChange={(e) => {
                  const next = { ...form, nome: e.target.value };
                  setForm(next);
                  createValidation.handleFieldChange('nome', next);
                }}
                required
              />
            </Field>
            <Field label="E-mail" error={createValidation.errorFor('email')}>
              <input
                name="email"
                data-field="email"
                className="inp"
                type="email"
                autoComplete="email"
                value={form.email}
                onBlur={() => createValidation.handleFieldBlur('email', form)}
                onChange={(e) => {
                  const next = { ...form, email: e.target.value };
                  setForm(next);
                  createValidation.handleFieldChange('email', next);
                }}
                required
              />
            </Field>
            <Field
              label="Senha inicial"
              error={createValidation.errorFor('password')}
              help="Pelo menos 12 caracteres."
            >
              <input
                name="password"
                data-field="password"
                className="inp"
                type="password"
                autoComplete="new-password"
                minLength={12}
                value={form.password}
                onBlur={() => createValidation.handleFieldBlur('password', form)}
                onChange={(e) => {
                  const next = { ...form, password: e.target.value };
                  setForm(next);
                  createValidation.handleFieldChange('password', next);
                }}
                required
              />
            </Field>
            <div>
              <Field
                label="Perfil de acesso"
                error={createValidation.errorFor('role')}
                help={ROLE_DESCRIPTIONS[form.role]}
              >
                <select
                  name="role"
                  data-field="role"
                  className="inp"
                  value={form.role}
                  onChange={(e) => {
                    const nextRole = e.target.value as User['role'];
                    const next = {
                      ...form,
                      role: nextRole,
                      dashboardAccess: nextRole === 'OPERADOR' ? form.dashboardAccess : false,
                    };
                    setForm(next);
                    createValidation.handleFieldChange('role', next);
                  }}
                >
                  <option value="OPERADOR">Operador</option>
                  <option value="DIRETOR">Diretor</option>
                  <option value="ADMIN">Administrador</option>
                </select>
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
              onCancel={() => {
                setCreateOpen(false);
                createValidation.resetValidation();
              }}
              loading={busy}
              v="primary"
            />
          </form>
        </Modal>
      )}

      {editing && editing.id !== usuario?.id && (
        <Modal
          title={`Permissões · ${editing.nome}`}
          onClose={() => {
            if (!busy) {
              setEditing(null);
              editValidation.resetValidation();
            }
          }}
        >
          <form
            ref={editValidation.formRef}
            noValidate
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || editing.id === usuario?.id) return;
              editValidation.setFormError(null);
              const patch: Partial<User> = {
                ...(roleDraft !== editing.role ? { role: roleDraft } : {}),
                ...(roleDraft === 'OPERADOR' ? { dashboardAccess: dashboardDraft } : {}),
              };
              if (
                Object.keys(patch).length === 0 ||
                (await update(editing, patch, (err) => editValidation.applyServerError(err)))
              ) {
                setEditing(null);
                editValidation.resetValidation();
              }
            }}
            className="space-y-4"
          >
            <FormErrorBanner message={editValidation.formError} />
            <p className="ef-t13" style={{ color: 'var(--ink2)' }}>
              Defina o perfil de acesso e a autorização de Dashboard. As regras são aplicadas imediatamente pelo servidor.
            </p>
            <Field
              label="Perfil"
              error={editValidation.errorFor('role')}
              help={ROLE_DESCRIPTIONS[roleDraft]}
            >
              <select
                name="role"
                data-field="role"
                className="inp"
                disabled={busy}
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
                  editValidation.handleFieldChange('role', {
                    role: nextRole,
                    dashboardAccess: nextRole === 'OPERADOR' ? dashboardDraft : false,
                  });
                }}
              >
                <option value="OPERADOR">Operador</option>
                <option value="DIRETOR">Diretor</option>
                <option value="ADMIN">Administrador</option>
              </select>
            </Field>
            {roleDraft === 'OPERADOR' && (
              <DashboardAccessSwitch
                id="edit-user-dashboard-access"
                checked={dashboardDraft}
                disabled={busy}
                onChange={setDashboardDraft}
              />
            )}
            <div className="flex justify-end gap-2">
              <Btn
                onClick={() => {
                  setEditing(null);
                  editValidation.resetValidation();
                }}
                disabled={busy}
              >
                Cancelar
              </Btn>
              <Btn v="primary" type="submit" loading={busy}>
                Salvar alterações
              </Btn>
            </div>
          </form>
        </Modal>
      )}

      {resetUser && (
        <Modal
          title={`Redefinir senha · ${resetUser.nome}`}
          onClose={() => {
            if (!busy) {
              setResetUser(null);
              resetValidation.resetValidation();
            }
          }}
        >
          <form ref={resetValidation.formRef} noValidate onSubmit={reset} className="space-y-4">
            <FormErrorBanner message={resetValidation.formError} />
            <p className="ef-t13" style={{ color: 'var(--ink2)' }}>
              Ao confirmar, as sessões anteriores deste usuário serão encerradas.
            </p>
            <Field
              label="Nova senha"
              error={resetValidation.errorFor('newPassword')}
              help="Pelo menos 12 caracteres."
            >
              <input
                name="newPassword"
                data-field="newPassword"
                className="inp"
                autoFocus
                autoComplete="new-password"
                type="password"
                minLength={12}
                value={resetPassword}
                onBlur={() => resetValidation.handleFieldBlur('newPassword', { newPassword: resetPassword })}
                onChange={(e) => {
                  setResetPassword(e.target.value);
                  resetValidation.handleFieldChange('newPassword', { newPassword: e.target.value });
                }}
                required
              />
            </Field>
            <div className="flex justify-end gap-2">
              <Btn
                onClick={() => {
                  setResetUser(null);
                  resetValidation.resetValidation();
                }}
                disabled={busy}
              >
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
