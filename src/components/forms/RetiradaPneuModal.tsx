'use client';

import React, { useState } from 'react';
import { MotivoRetiradaPneu, PayloadRetiradaPneu, Pneu } from '@/types/frotawise';
import { Button, Field, FormErrorBanner, ModalCorporativo } from '@/components/ui';
import { useFormValidation } from '@/hooks/useFormValidation';
import { validateDecimal, validateInteger } from '@/lib/validation';

interface RetiradaPneuModalProps {
  aberto: boolean;
  pneuSelecionado: Pneu | null;
  aoFechar: () => void;
  aoConfirmarRetirada: (payload: PayloadRetiradaPneu) => Promise<void>;
}

export const RetiradaPneuModal: React.FC<RetiradaPneuModalProps> = ({
  aberto,
  pneuSelecionado,
  aoFechar,
  aoConfirmarRetirada,
}) => {
  const [odometroKm, setOdometroKm] = useState<string>('284950');
  const [sulcoMm, setSulcoMm] = useState<string>(
    pneuSelecionado ? String(pneuSelecionado.sulcoAtualMm) : '3.2'
  );
  const [motivo, setMotivo] = useState<MotivoRetiradaPneu>('ENVIO_REMOLD');
  const [fornecedor, setFornecedor] = useState<string>('Vipal Recapadora Industrial');
  const [observacoes, setObservacoes] = useState<string>(
    'Carcaça íntegra sem avarias estruturais, apta para recapagem a frio.'
  );
  const [enviando, setEnviando] = useState<boolean>(false);

  const validation = useFormValidation<{ odometroKm: string; sulcoMm: string; fornecedor: string }>(
    (draft) => {
      const errs: Record<string, string> = {};
      const odoErr = validateInteger(draft.odometroKm, {
        required: true,
        min: 0,
        label: 'Odômetro do veículo',
        requiredMessage: 'Informe o odômetro do veículo.',
      });
      if (odoErr) errs.odometroKm = odoErr;
      const sulcoErr = validateDecimal(draft.sulcoMm, {
        required: true,
        min: 0,
        max: 999,
        label: 'Sulco medido',
        requiredMessage: 'Informe o sulco medido (mm).',
      });
      if (sulcoErr) errs.sulcoMm = sulcoErr;
      return errs;
    },
    { fieldOrder: ['odometroKm', 'sulcoMm', 'fornecedor'] }
  );

  if (!pneuSelecionado) return null;

  const currentValues = { odometroKm, sulcoMm, fornecedor };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.validateAll(currentValues)) return;
    setEnviando(true);
    try {
      await aoConfirmarRetirada({
        pneuId: pneuSelecionado.id,
        veiculoId: pneuSelecionado.veiculoId || pneuSelecionado.veiculoPlaca || 'FROTA-PADRAO',
        odometroRetiradaKm: Number(odometroKm),
        sulcoMedidoMm: Number(sulcoMm),
        motivo,
        fornecedorDestino: fornecedor,
        observacoesTecnicas: observacoes,
      });
      validation.resetValidation();
      aoFechar();
    } catch (err) {
      validation.applyServerError(err);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <ModalCorporativo
      aberto={aberto}
      aoFechar={aoFechar}
      titulo={`Ordem de Retirada de Pneu — Fogo ${pneuSelecionado.numeroFogo}`}
      subtitulo={`Veículo: ${pneuSelecionado.veiculoPlaca || 'N/A'} | Posição Eixo: ${
        pneuSelecionado.posicaoEixo || 'N/A'
      }`}
    >
      <form ref={validation.formRef} noValidate onSubmit={handleSubmit} className="space-y-4">
        <FormErrorBanner message={validation.formError} />
        <div className="grid grid-cols-2 gap-4">
          <Field label="Odômetro do Veículo (KM)" error={validation.errorFor('odometroKm')}>
            <input
              name="odometroKm"
              data-field="odometroKm"
              className="inp mono"
              type="number"
              min="0"
              required
              value={odometroKm}
              onChange={(e) => {
                setOdometroKm(e.target.value);
                validation.handleFieldChange('odometroKm', { ...currentValues, odometroKm: e.target.value });
              }}
              onBlur={() => validation.handleFieldBlur('odometroKm', currentValues)}
            />
          </Field>
          <Field label="Sulco Medido (mm)" error={validation.errorFor('sulcoMm')}>
            <input
              name="sulcoMm"
              data-field="sulcoMm"
              className="inp mono"
              type="number"
              min="0"
              max="999"
              step="0.1"
              required
              value={sulcoMm}
              onChange={(e) => {
                setSulcoMm(e.target.value);
                validation.handleFieldChange('sulcoMm', { ...currentValues, sulcoMm: e.target.value });
              }}
              onBlur={() => validation.handleFieldBlur('sulcoMm', currentValues)}
            />
          </Field>
        </div>

        <Field label="Motivo Técnico da Retirada">
          <select
            name="motivo"
            data-field="motivo"
            value={motivo}
            onChange={(e) => setMotivo(e.target.value as MotivoRetiradaPneu)}
            className="inp"
          >
            <option value="ENVIO_REMOLD">Envio para Recapagem (Remold Programado)</option>
            <option value="RODIZIO">Rodízio Preventivo entre Eixos</option>
            <option value="FURO_REPARO">Vulcanização / Reparo de Furo</option>
            <option value="DESCARTE_SUCATA">Condenação de Carcaça (Sucata)</option>
          </select>
        </Field>

        <Field label="Fornecedor / Oficina Destino" error={validation.errorFor('fornecedor')}>
          <input
            name="fornecedor"
            data-field="fornecedor"
            className="inp"
            value={fornecedor}
            onChange={(e) => {
              setFornecedor(e.target.value);
              validation.handleFieldChange('fornecedor', { ...currentValues, fornecedor: e.target.value });
            }}
            onBlur={() => validation.handleFieldBlur('fornecedor', currentValues)}
          />
        </Field>

        <Field label="Laudo / Observações do Borracheiro">
          <textarea
            rows={3}
            value={observacoes}
            onChange={(e) => setObservacoes(e.target.value)}
            className="inp"
          />
        </Field>

        <div className="flex justify-end space-x-3 pt-3 border-t border-slate-200">
          <Button type="button" variant="outline" onClick={aoFechar}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" disabled={enviando}>
            {enviando ? 'Processando Ordem...' : 'Confirmar Retirada e Gerar OS'}
          </Button>
        </div>
      </form>
    </ModalCorporativo>
  );
};
