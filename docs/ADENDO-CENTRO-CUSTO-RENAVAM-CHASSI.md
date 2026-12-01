# Adendo de integração — Centros de Custo e identificação de veículos

Este adendo descreve os campos que o backend precisa aceitar e devolver para habilitar as novas funções do frontend em modo API. O ZIP contém o frontend; o serviço FastAPI/backend não faz parte deste projeto.

## 1. Veículos

Adicionar aos DTOs de entrada, atualização e resposta de veículo:

| Campo | Tipo | Regra |
|---|---|---|
| `renavam` | `string \| null` | Opcional; até 11 dígitos. |
| `chassi` | `string \| null` | Opcional; até 30 caracteres. |
| `centroCustoId` | `string \| null` | Opcional; deve referenciar um centro pertencente ao mesmo tenant. |

Aplicar os campos em `POST /v1/veiculos`, `PATCH /v1/veiculos/{item_id}` e nas respostas de `GET /v1/veiculos` e `/v1/bootstrap`. Ao desativar um centro, manter os veículos já associados e seus dados históricos; impedir somente novas associações a centros inativos.

## 2. Empresa e Centros de Custo

`GET /v1/empresa/config`, `PUT /v1/empresa/config` e o objeto `company` de `/v1/bootstrap` devem ler e persistir `centrosCusto`:

```json
{
  "centrosCusto": [
    {
      "id": "cc-operacao",
      "nome": "Operação",
      "descricao": "Frota de operação",
      "ativo": true,
      "regrasPneus": {
        "kmEstocar": 40000,
        "kmRecapar": 75000,
        "kmSucatear": 130000,
        "alertaProximidadeKm": 5000
      },
      "regrasModelos": [
        {
          "id": "ccp-1",
          "marca": "Michelin X Multi Z",
          "medida": "295/80 R22.5",
          "km1": 75000,
          "km2": 140000,
          "km3": 0,
          "kmSucata": 180000
        }
      ],
      "regrasManutencao": [
        {
          "id": "ccm-1",
          "modelo": "",
          "categoria": "Motor",
          "peca": "Óleo do motor",
          "km": 30000
        }
      ],
      "kmAlertaPreventiva": 1000
    }
  ]
}
```

Os valores do exemplo são ilustrativos. O contrato atual de `EmpresaConfigIn` declara `additionalProperties: false` e não possui `centrosCusto`; ele precisa ser ampliado antes de o frontend enviar esse campo em produção. O mesmo vale para os novos campos de veículo.

## 3. Regras e alertas

- Ao consultar um veículo, resolver seu `centroCustoId` e aplicar as regras ativas do respectivo centro.
- Para pneus, considerar os limites gerais do centro e, quando houver correspondência de marca/medida, os limites por modelo e ciclo de recapagem.
- Emitir alerta de pneu dentro de `regrasPneus.alertaProximidadeKm` do próximo limite aplicável.
- Para preventivas, considerar as regras de manutenção do centro (modelo, categoria, peça e intervalo em KM) e emitir aviso quando `restanteKm <= kmAlertaPreventiva`.
- As respostas `preventiveList` e `tireAlerts` do `/v1/bootstrap` devem refletir as regras por Centro de Custo. O frontend usa essas listas como fonte no modo API.
- Validar tenant/empresa nas referências e nunca permitir que um veículo associe regras ou centros de outra empresa.

## 4. Resumo por Centro de Custo no Dashboard

O frontend consolida os lançamentos por veículo e competência mensal. Para que os valores coincidam com o backend, `/v1/bootstrap`, `/v1/viagens`, `/v1/custos-fixos`, `/v1/financeiro/contas` e `/v1/financeiro/pagamentos` precisam devolver os registros e vínculos atuais, incluindo itens e despesas das viagens. O faturamento mostrado é a soma dos itens lançados nas viagens; as despesas incluem abastecimentos, manutenções, multas, despesas manuais das viagens e custos fixos ativos.
