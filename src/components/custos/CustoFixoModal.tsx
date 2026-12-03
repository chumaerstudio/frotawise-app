'use client';

import React, { useState } from 'react';
import { Field, FormActions, FormErrorBanner, Modal } from '@/components/ui';
import { addMesesYM, CATEGORIAS_CUSTO_FIXO, validarCustoFixo } from '@/services/custosFixosService';
import { localToday } from '@/services/financeiroLocal';
import { useFormValidation } from '@/hooks/useFormValidation';
import {
  validateDecimal,
  validateInteger,
  validateMonthYm,
  validateOptionalMaxLength,
} from '@/lib/validation';
import type { CategoriaCustoFixo, CustoFixo, Veiculo } from '@/types/frotawise';

interface Props {
  vehicles: Veiculo[];
  custo: CustoFixo | null;
  defaultVeiculoId?: string;
  onSave: (c: CustoFixo, onServerError?: (err: unknown) => void) => void;
  onClose: () => void;
  onError: (msg: string) => void;
}

export function CustoFixoModal({ vehicles, custo, defaultVeiculoId = '', onSave, onClose, onError }: Props) {
  const [f, setF] = useState({
    veiculoId: custo?.veiculoId ?? defaultVeiculoId,
    categoria: (custo?.categoria ?? 'Seguro') as CategoriaCustoFixo,
    descricao: custo?.descricao ?? '',
    valorMensal: custo ? String(custo.valorMensal) : '',
    diaVencimento: custo ? String(custo.diaVencimento) : '10',
    inicio: custo?.inicio ?? localToday().slice(0, 7),
    fim: custo?.fim ?? '',
    parcelas: custo?.fim ? String(Math.max(1, (Number(custo.fim.slice(0, 4)) - Number((custo.inicio || '').slice(0, 4))) * 12 + Number(custo.fim.slice(5, 7)) - Number((custo.inicio || '').slice(5, 7)) + 1)) : '',
    ativo: custo?.ativo ?? true,
    integrarFinanceiro: custo?.integrarFinanceiro !== false,
    formaPagamento: custo?.formaPagamento ?? 'Boleto',
    obs: custo?.obs ?? '',
  });

  const validation = useFormValidation<typeof f>(
    (draft) => {
      const errs: Record<string, string> = {};
      if (!draft.veiculoId) errs.veiculoId = 'Selecione um veículo.';
      const descErr = validateOptionalMaxLength(draft.descricao, 255, 'Descrição');
      if (descErr) errs.descricao = descErr;
      const valErr = validateDecimal(draft.valorMensal, {
        required: true,
        gt: 0,
        label: 'Valor mensal',
        requiredMessage: 'Informe um valor maior que zero.',
      });
      if (valErr) errs.valorMensal = valErr;
      const diaErr = validateInteger(draft.diaVencimento, {
        required: true,
        min: 1,
        max: 31,
        label: 'Dia do vencimento',
        requiredMessage: 'Informe o dia do vencimento (1 a 31).',
      });
      if (diaErr) errs.diaVencimento = diaErr;
      const iniErr = validateMonthYm(draft.inicio, { required: true });
      if (iniErr) errs.inicio = iniErr;
      if (draft.parcelas !== '') {
        const parcErr = validateInteger(draft.parcelas, {
          min: 1,
          max: 600,
          label: 'Quantidade de parcelas',
        });
        if (parcErr) errs.parcelas = parcErr;
      }
      if (draft.fim) {
        const fimErr = validateMonthYm(draft.fim, { required: false });
        if (fimErr) errs.fim = fimErr;
        else if (draft.inicio && draft.fim < draft.inicio) {
          errs.fim = 'O mês final não pode ser anterior ao mês de início.';
        }
      }
      const obsErr = validateOptionalMaxLength(draft.obs, 2000, 'Observações');
      if (obsErr) errs.obs = obsErr;
      return errs;
    },
    {
      fieldOrder: [
        'veiculoId',
        'categoria',
        'descricao',
        'valorMensal',
        'diaVencimento',
        'inicio',
        'parcelas',
        'fim',
        'formaPagamento',
        'obs',
      ],
    }
  );

  const updateField = <K extends keyof typeof f>(field: K, value: (typeof f)[K], related?: string[]) => {
    const next = { ...f, [field]: value };
    setF(next);
    validation.handleFieldChange(String(field), next, related);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.validateAll(f)) {
      onError('Corrija os campos destacados antes de salvar.');
      return;
    }
    const draft = {
      veiculoId: f.veiculoId,
      descricao: f.descricao.trim() || f.categoria,
      valorMensal: Number(f.valorMensal),
      diaVencimento: Number(f.diaVencimento),
      inicio: f.inicio,
      fim: f.parcelas !== '' && Number(f.parcelas) >= 1 ? addMesesYM(f.inicio, Math.max(1, Math.min(600, Math.trunc(Number(f.parcelas)))) - 1) : (f.fim || null),
    };
    const erro = validarCustoFixo(draft);
    if (erro) {
      validation.setFormError(erro);
      return onError(erro);
    }
    onSave(
      {
        id: custo?.id ?? `cf-${Date.now()}`,
        ...draft,
        categoria: f.categoria,
        ativo: f.ativo,
        integrarFinanceiro: f.integrarFinanceiro,
        formaPagamento: f.formaPagamento,
        obs: f.obs.trim(),
      },
      (err) => {
        validation.applyServerError(err);
      }
    );
  };

  return (
    <Modal title={custo ? 'Editar custo fixo' : 'Lançar custo fixo'} onClose={onClose}>
      <form ref={validation.formRef} noValidate onSubmit={submit} className="space-y-3">
        <FormErrorBanner message={validation.formError} />
        <Field label="Veículo" error={validation.errorFor('veiculoId')}>
          <select
            name="veiculoId"
            data-field="veiculoId"
            required
            className="inp"
            value={f.veiculoId}
            onBlur={() => validation.handleFieldBlur('veiculoId', f)}
            onChange={(e) => updateField('veiculoId', e.target.value)}
          >
            <option value="">Selecione o veículo...</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.placa} — {v.modelo}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Categoria" error={validation.errorFor('categoria')}>
            <select
              name="categoria"
              data-field="categoria"
              className="inp"
              value={f.categoria}
              onChange={(e) => updateField('categoria', e.target.value as CategoriaCustoFixo)}
            >
              {CATEGORIAS_CUSTO_FIXO.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="Descrição" error={validation.errorFor('descricao')}>
            <input
              name="descricao"
              data-field="descricao"
              className="inp"
              placeholder={f.categoria}
              value={f.descricao}
              onBlur={() => validation.handleFieldBlur('descricao', f)}
              onChange={(e) => updateField('descricao', e.target.value)}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Valor mensal (R$)" error={validation.errorFor('valorMensal')}>
            <input
              name="valorMensal"
              data-field="valorMensal"
              required
              type="number"
              min="0.01"
              step="0.01"
              className="inp mono"
              value={f.valorMensal}
              onBlur={() => validation.handleFieldBlur('valorMensal', f)}
              onChange={(e) => updateField('valorMensal', e.target.value)}
            />
          </Field>
          <Field label="Dia do vencimento" error={validation.errorFor('diaVencimento')}>
            <input
              name="diaVencimento"
              data-field="diaVencimento"
              required
              type="number"
              min="1"
              max="31"
              className="inp mono"
              value={f.diaVencimento}
              onBlur={() => validation.handleFieldBlur('diaVencimento', f)}
              onChange={(e) => updateField('diaVencimento', e.target.value)}
            />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Início (mês)" error={validation.errorFor('inicio')}>
            <input
              name="inicio"
              data-field="inicio"
              required
              type="month"
              className="inp mono"
              value={f.inicio}
              onBlur={() => validation.handleFieldBlur('inicio', f)}
              onChange={(e) => {
                const inicio = e.target.value;
                const count = Number(f.parcelas);
                const next = {
                  ...f,
                  inicio,
                  fim:
                    f.parcelas && count >= 1 && inicio
                      ? addMesesYM(inicio, Math.max(1, Math.min(600, Math.trunc(count))) - 1)
                      : f.fim,
                };
                setF(next);
                validation.handleFieldChange('inicio', next, ['fim']);
              }}
            />
          </Field>
          <Field label="Quantidade de parcelas (meses)" error={validation.errorFor('parcelas')}>
            <input
              name="parcelas"
              data-field="parcelas"
              type="number"
              min="1"
              max="600"
              step="1"
              placeholder="Sem limite"
              className="inp mono"
              value={f.parcelas}
              onBlur={() => validation.handleFieldBlur('parcelas', f)}
              onChange={(e) => {
                const parcelas = e.target.value;
                const count = Number(parcelas);
                const next = {
                  ...f,
                  parcelas,
                  fim:
                    parcelas && Number.isFinite(count) && count >= 1 && f.inicio
                      ? addMesesYM(f.inicio, Math.max(1, Math.min(600, Math.trunc(count))) - 1)
                      : '',
                };
                setF(next);
                validation.handleFieldChange('parcelas', next, ['fim']);
              }}
            />
          </Field>
        </div>
        <Field
          label="Data fim (calculada pelas parcelas; pode ajustar manualmente)"
          error={validation.errorFor('fim')}
        >
          <input
            name="fim"
            data-field="fim"
            type="month"
            className="inp mono"
            value={f.fim}
            onBlur={() => validation.handleFieldBlur('fim', f)}
            onChange={(e) => {
              const fim = e.target.value;
              const count =
                fim && f.inicio
                  ? Math.max(
                      1,
                      (Number(fim.slice(0, 4)) - Number(f.inicio.slice(0, 4))) * 12 +
                        Number(fim.slice(5, 7)) -
                        Number(f.inicio.slice(5, 7)) +
                        1
                    )
                  : '';
              const next = { ...f, fim, parcelas: String(count) };
              setF(next);
              validation.handleFieldChange('fim', next, ['parcelas']);
            }}
          />
        </Field>
        <Field label="Forma de pagamento" error={validation.errorFor('formaPagamento')}>
          <select
            name="formaPagamento"
            data-field="formaPagamento"
            className="inp"
            value={f.formaPagamento}
            onChange={(e) => updateField('formaPagamento', e.target.value)}
          >
            <option>Boleto</option><option>Pix</option><option>Transferência</option><option>Débito automático</option><option>Cartão</option><option>Dinheiro</option><option>Outro</option>
          </select>
        </Field>
        <label className="flex items-center gap-2 ef-t13">
          <input type="checkbox" checked={f.integrarFinanceiro} onChange={(e) => updateField('integrarFinanceiro', e.target.checked)} />
          Integrar com o Financeiro
        </label>
        <label className="flex items-center gap-2 ef-t13">
          <input type="checkbox" checked={f.ativo} onChange={(e) => updateField('ativo', e.target.checked)} />
          Custo ativo
        </label>
        <Field label="Observações" error={validation.errorFor('obs')}>
          <input
            name="obs"
            data-field="obs"
            className="inp"
            value={f.obs}
            onBlur={() => validation.handleFieldBlur('obs', f)}
            onChange={(e) => updateField('obs', e.target.value)}
          />
        </Field>
        <p className="ef-t12" style={{ color: 'var(--mute)' }}>
          Quando integrado, cada mês vira uma parcela no Financeiro, com o vencimento no dia escolhido. Informe a quantidade para calcular automaticamente o mês final; deixe em branco para manter recorrência sem fim.
        </p>
        <FormActions onCancel={onClose} label={custo ? 'Salvar alterações' : 'Salvar custo fixo'} v="primary" />
      </form>
    </Modal>
  );
}
