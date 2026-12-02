import { describe, expect, it } from 'vitest';
import { friendlyError } from '@/lib/errors';

describe('mensagens públicas de erro', () => {
  it('mantém uma validação útil retornada pela operação', () => {
    expect(friendlyError({ response: { status: 422, data: { detail: 'Quilometragem inferior ao último registro.' } } }))
      .toBe('Quilometragem inferior ao último registro.');
  });

  it('não revela mensagens técnicas da infraestrutura', () => {
    expect(friendlyError({ response: { status: 400, data: { detail: 'Erro da API no PostgreSQL' } } }))
      .toBe('Não foi possível concluir a operação. Tente novamente.');
  });

  it('explica sessão expirada e falta de permissão', () => {
    expect(friendlyError({ response: { status: 401 } })).toBe('Sua sessão expirou. Entre novamente.');
    expect(friendlyError({ response: { status: 403 } })).toBe('Você não tem permissão para realizar esta ação.');
  });

  it('não sugere sucesso quando o serviço não respondeu', () => {
    expect(friendlyError({ message: 'Network Error' })).toContain('indisponível');
  });

  it('preserva mensagens estruturadas de limite comercial e formata Retry-After em 429', () => {
    expect(
      friendlyError({
        response: {
          status: 403,
          data: {
            code: 'VEHICLE_COMPANY_LIMIT_REACHED',
            detail: 'Limite de veículos da empresa excedido (10). Entre em contato com a equipe FrotaWise para ampliar a capacidade.',
          },
        },
      })
    ).toContain('Entre em contato com a equipe FrotaWise');

    expect(
      friendlyError({
        response: {
          status: 429,
          headers: { 'retry-after': '45' },
          data: { detail: 'Muitas tentativas.' },
        },
      })
    ).toContain('45 s');

    expect(
      friendlyError({
        response: {
          status: 429,
          headers: { 'retry-after': '180' },
          data: { detail: 'Muitas tentativas.' },
        },
      })
    ).toContain('3 min');
  });
});
