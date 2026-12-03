import { describe, expect, it } from 'vitest';
import {
  CATEGORIAS_MANUTENCAO,
  MAINTENANCE_CATEGORY_CODES,
  MAINTENANCE_CATEGORY_OUTROS_SERVICOS,
  formatMaintenanceCategory,
  normalizeMaintenanceCategory,
  sameMaintenanceCategory,
  validateChassi,
  validateCnpj,
  validateDecimal,
  validateEixos,
  validateEmail,
  validateInteger,
  validateIsoDate,
  validateMaintenanceCategory,
  validateMonthYm,
  validatePassword,
  validatePaymentPlanFields,
  validatePlaca,
  validateRenavam,
} from '@/lib/validation';
import { extractFormErrors, friendlyError, normalizeApiError } from '@/lib/errors';

describe('Validação preventiva de domínio (RENAVAM, Chassi, Placa e limites)', () => {
  it('aceita RENAVAM vazio, com zeros à esquerda, 11 dígitos e formato legado de 9 dígitos', () => {
    expect(validateRenavam('')).toBeNull();
    expect(validateRenavam('   ')).toBeNull();
    expect(validateRenavam(null)).toBeNull();
    expect(validateRenavam(undefined)).toBeNull();
    // 11 dígitos com zeros à esquerda preservados
    expect(validateRenavam('00639884962')).toBeNull();
    // Formato legado 9 dígitos
    expect(validateRenavam('639884962')).toBeNull();
    // 11 dígitos padrão (DV = 0)
    expect(validateRenavam('12345678900')).toBeNull();
  });

  it('rejeita RENAVAM inválido com mensagem clara em pt-BR', () => {
    expect(validateRenavam('00639884963')).toBe(
      'RENAVAM inválido. Confira o número informado no documento do veículo.'
    );
    expect(validateRenavam('12345678901')).toBe(
      'RENAVAM inválido. Confira o número informado no documento do veículo.'
    );
    expect(validateRenavam('00000000000')).toBe(
      'RENAVAM inválido. Confira o número informado no documento do veículo.'
    );
    expect(validateRenavam('12345')).toContain('11 dígitos');
    expect(validateRenavam('0063988496A')).toContain('apenas dígitos');
  });

  it('valida Chassi/VIN preservando opcionalidade', () => {
    expect(validateChassi('')).toBeNull();
    expect(validateChassi(null)).toBeNull();
    expect(validateChassi('9BWZZZ377VT004251')).toBeNull();
    expect(validateChassi('9bw-zzz-001')).toBeNull();
    expect(validateChassi('1234')).toContain('5 a 30');
    expect(validateChassi('9BW$123456')).toContain('Chassi/VIN');
  });

  it('valida placa, eixos, datas, valores monetários e plano de pagamento', () => {
    expect(validatePlaca('')).toBe('Informe a placa do veículo.');
    expect(validatePlaca('ABC')).toContain('7 a 10');
    expect(validatePlaca('ABC-1234')).toBeNull();
    expect(validatePlaca('ABC1D23')).toBeNull();

    expect(validateEixos('')).toContain('eixos');
    expect(validateEixos('1')).toContain('eixos');
    expect(validateEixos('7')).toContain('eixos');
    expect(validateEixos('3')).toBeNull();

    expect(validateDecimal('0', { required: true, gt: 0 })).toBe(
      'Informe um valor maior que zero.'
    );
    expect(validateDecimal('-10', { min: 0, label: 'Valor' })).toContain('negativo');
    expect(validateInteger('10.5', { label: 'Hodômetro' })).toContain('inteiro');
    expect(validateIsoDate('2026-02-31', { required: true })).toBe('Informe uma data válida.');
    expect(validateIsoDate('2026-11-30', { required: true })).toBeNull();
    expect(validateMonthYm('2026-13', { required: true })).toContain('AAAA-MM');
    expect(validateMonthYm('2026-11', { required: true })).toBeNull();

    expect(validateCnpj('123')).toContain('CNPJ');
    expect(validateEmail('invalido')).toContain('e-mail');
    expect(validatePassword('curta', 12, 'Nova senha')).toContain('12 caracteres');
    expect(validateMaintenanceCategory('')).toBe('Selecione uma categoria de manutenção.');

    const pgErrs = validatePaymentPlanFields({
      integrarFinanceiro: true,
      pgForma: 'parcelado',
      pgParcelas: '1',
      pgVenc: '',
    });
    expect(pgErrs.pgParcelas).toContain('2 e 48');
    expect(pgErrs.pgVenc).toContain('vencimento');
  });
});

describe('Tratamento centralizado de erros (422 estruturado, aliases, negócios e segurança)', () => {
  it('normaliza HTTP 422 com lista Pydantic, múltiplos campos inválidos e aliases snake_case', () => {
    const axiosLikeError = {
      response: {
        status: 422,
        data: {
          detail: [
            {
              type: 'value_error',
              loc: ['body', 'renavam'],
              msg: 'Value error, Dígito verificador do RENAVAM inválido',
            },
            {
              type: 'value_error',
              loc: ['body', 'chassi'],
              msg: 'Value error, Chassi/VIN deve conter de 5 a 30 caracteres alfanuméricos',
            },
            {
              type: 'less_than_equal',
              loc: ['body', 'eixos'],
              msg: 'Input should be less than or equal to 6',
              ctx: { le: 6 },
            },
            {
              type: 'greater_than_equal',
              loc: ['body', 'km_atual'],
              msg: 'Input should be greater than or equal to 0',
              ctx: { ge: 0 },
            },
          ],
        },
      },
    };

    const normalized = normalizeApiError(axiosLikeError);
    expect(normalized.status).toBe(422);
    expect(normalized.fieldErrors?.renavam).toEqual([
      'RENAVAM inválido. Confira o número informado no documento do veículo.',
    ]);
    expect(normalized.fieldErrors?.chassi?.[0]).toContain('Chassi/VIN');
    expect(normalized.fieldErrors?.eixos?.[0]).toContain('6');
    expect(normalized.fieldErrors?.kmAtual?.[0]).toBe('Hodômetro atual não pode ser negativo.');

    const extracted = extractFormErrors(axiosLikeError, {
      knownFields: ['placa', 'renavam', 'chassi', 'eixos', 'kmAtual'],
    });
    expect(Object.keys(extracted.fieldErrors)).toEqual(
      expect.arrayContaining(['renavam', 'chassi', 'eixos', 'kmAtual'])
    );
    // Toast complementar não descarta mais o erro como mensagem genérica
    const toastMsg = friendlyError(axiosLikeError);
    expect(toastMsg).not.toBe('Verifique os campos informados e tente novamente.');
    expect(toastMsg).toContain('RENAVAM');
  });

  it('mapeia campos aninhados e aliases customizados de formulário', () => {
    const nestedErr = {
      response: {
        status: 422,
        data: {
          detail: [
            {
              type: 'greater_than',
              loc: ['body', 'itens', 0, 'quantidade'],
              msg: 'Input should be greater than 0',
              ctx: { gt: 0 },
            },
            {
              type: 'greater_than_equal',
              loc: ['body', 'plano_pagamento', 'parcelas'],
              msg: 'Input should be greater than or equal to 2',
              ctx: { ge: 2 },
            },
          ],
        },
      },
    };

    const extracted = extractFormErrors(nestedErr, {
      fieldAliases: { 'planoPagamento.parcelas': 'pgParcelas' },
    });
    expect(extracted.fieldErrors['itens.0.quantidade']).toBe('Informe uma quantidade maior que zero.');
    expect(extracted.fieldErrors.pgParcelas).toContain('2');
  });

  it('mapeia erros de negócio (placa duplicada, hodômetro, capacidade da empresa e Centro de Custo)', () => {
    const dupPlate = {
      response: {
        status: 409,
        data: {
          detail: 'Já existe um veículo cadastrado com esta placa.',
          fieldErrors: { placa: 'Já existe um veículo cadastrado com esta placa.' },
        },
      },
    };
    const ePlate = extractFormErrors(dupPlate, { knownFields: ['placa', 'renavam'] });
    expect(ePlate.fieldErrors.placa).toBe('Já existe um veículo cadastrado com esta placa.');

    const odoErr = {
      response: {
        status: 422,
        data: { detail: 'Hodômetro inferior ao atual: lançamento retroativo exige conciliação' },
      },
    };
    const eOdo = extractFormErrors(odoErr, { knownFields: ['veiculoId', 'km'] });
    expect(eOdo.fieldErrors.km).toBe('O hodômetro não pode ser inferior ao último valor registrado.');

    const limitErr = {
      response: {
        status: 403,
        data: {
          code: 'VEHICLE_COMPANY_LIMIT_REACHED',
          detail: 'A capacidade de veículos contratada pela empresa foi atingida.',
        },
      },
    };
    const eLimit = extractFormErrors(limitErr, { knownFields: ['placa'] });
    expect(eLimit.formError).toContain('capacidade de veículos');
  });

  it('nunca expõe stack trace, SQL, credenciais ou detalhes internos do banco', () => {
    const sensitivePayloads = [
      { response: { status: 400, data: { detail: 'Erro da API no PostgreSQL' } } },
      {
        response: {
          status: 500,
          data: { detail: 'Traceback (most recent call last): sqlalchemy.exc.ProgrammingError SELECT * FROM usuarios' },
        },
      },
      {
        response: {
          status: 422,
          data: {
            detail: 'duplicate key value violates unique constraint "uq_veiculos_placa" DETAIL: Key (placa)=(ABC) already exists',
          },
        },
      },
      {
        response: {
          status: 422,
          data: { detail: 'Invalid Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.secret' },
        },
      },
    ];

    for (const err of sensitivePayloads) {
      const msg = friendlyError(err);
      expect(msg).not.toMatch(/PostgreSQL|Traceback|sqlalchemy|SELECT|duplicate key|Bearer|eyJ/i);
    }
  });
});

describe('Categoria Outros serviços — integração de catálogo, filtros, associação e relatórios', () => {
  it('mantém as 6 categorias anteriores em ordem e adiciona Outros serviços ao final', () => {
    expect([...CATEGORIAS_MANUTENCAO]).toEqual([
      'Elétrica/Eletrônica',
      'Motor',
      'Suspensão',
      'Freio',
      'Acessórios',
      'Lanternagem',
      'Outros serviços',
    ]);
    expect(MAINTENANCE_CATEGORY_CODES.OUTROS_SERVICOS).toBe(MAINTENANCE_CATEGORY_OUTROS_SERVICOS);
  });

  it('normaliza aliases OUTROS_SERVICOS sem reclassificar categorias legadas', () => {
    expect(normalizeMaintenanceCategory('OUTROS_SERVICOS')).toBe('Outros serviços');
    expect(normalizeMaintenanceCategory('outros_servicos')).toBe('Outros serviços');
    expect(normalizeMaintenanceCategory('Outros servicos')).toBe('Outros serviços');
    expect(formatMaintenanceCategory('OUTROS_SERVICOS')).toBe('Outros serviços');
    expect(sameMaintenanceCategory('OUTROS_SERVICOS', 'Outros serviços')).toBe(true);
    expect(sameMaintenanceCategory('Motor', 'Outros serviços')).toBe(false);
    // Registro legado permanece preservado
    expect(normalizeMaintenanceCategory('Refrigeração')).toBe('Refrigeração');
  });

  it('inclui Outros serviços e categorias anteriores na agregação de relatório por categoria', () => {
    const maintenances = [
      { categoria: 'Motor', valor: 1200 },
      { categoria: 'Outros serviços', valor: 350 },
      { categoria: 'OUTROS_SERVICOS', valor: 150 },
      { categoria: 'Freio', valor: 800 },
    ];

    const report = CATEGORIAS_MANUTENCAO.map((categoria) => {
      const list = maintenances.filter((m) => sameMaintenanceCategory(m.categoria, categoria));
      return {
        categoria,
        valor: list.reduce((acc, item) => acc + item.valor, 0),
        qtd: list.length,
      };
    }).filter((entry) => entry.qtd > 0);

    expect(report).toEqual([
      { categoria: 'Motor', valor: 1200, qtd: 1 },
      { categoria: 'Freio', valor: 800, qtd: 1 },
      { categoria: 'Outros serviços', valor: 500, qtd: 2 },
    ]);
  });
});
