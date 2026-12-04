export type StatusVeiculo = 'Ativo' | 'Manutencao' | 'Inativo' | 'Operando' | 'Manutenção';

export type ClassificacaoPneu = 'Rodando' | 'Estocar' | 'Recapar' | 'Sucatear';

export type TipoOperacaoPneu =
  | 'Move'
  | 'Mount'
  | 'Estocar'
  | 'Recapar'
  | 'Sucatear'
  | 'AddKm';

export type TipoCombustivel = 'Diesel' | 'Gasolina' | 'Arla';

export type TipoManutencao = 'Preventiva' | 'Corretiva' | 'Pneus / Recapagem';

export type CategoriaManutencao =
  | 'Elétrica/Eletrônica'
  | 'Motor'
  | 'Suspensão'
  | 'Freio'
  | 'Acessórios'
  | 'Lanternagem'
  | 'Outros serviços';

export type StatusMulta = 'Pendente' | 'Paga' | 'Em Recurso';

export type PapelUsuario = 'ADMIN' | 'OPERADOR' | 'DIRETOR';

export interface RegraModeloPneu {
  id: string;
  marca: string;
  medida: string;
  km1: number;
  km2: number;
  km3: number;
  kmSucata: number;
}

export interface RegrasGeraisPneu {
  kmEstocar: number;
  kmRecapar: number;
  kmSucatear: number;
  msgEstocar: string;
  msgRecapar: string;
  msgSucatear: string;
  sulcoMinimoMm?: number;
  maxRecapagens?: number;
  alertaProximidadeKm?: number;
  kmRecaparPadrao?: number;
  kmSucatearPadrao?: number;
  [key: string]: unknown;
}

/** Nome plural mantido para compatibilidade com versões anteriores. */
export type RegrasGeraisPneus = RegrasGeraisPneu;

export interface RegraManutencaoPreventiva {
  id: string;
  modelo: string;
  categoria: string;
  peca: string;
  km: number;
}

export interface EmpresaConfig {
  nomeEmpresa: string;
  cnpj: string;
  logoUrl: string;
  regrasModelos: RegraModeloPneu[];
  regrasPneus: RegrasGeraisPneu;
  regrasManutencao: RegraManutencaoPreventiva[];
  /** Centros de custo classificam veículos e podem sobrescrever limites operacionais. */
  centrosCusto?: CentroCusto[];
}

export interface CentroCusto {
  id: string;
  nome: string;
  descricao?: string;
  ativo: boolean;
  regrasPneus: RegrasGeraisPneu;
  regrasModelos: RegraModeloPneu[];
  regrasManutencao: RegraManutencaoPreventiva[];
  /** Antecedência, em KM, para exibir alertas no Dashboard. */
  kmAlertaPreventiva: number;
}

export interface HistoricoPneu {
  hodometroInstalacaoKm?: number | null;
  hodometroRetiradaKm?: number | null;
  id?: string;
  veiculoId?: string;
  placa?: string;
  modelo?: string;
  posicao?: string;
  dataMontagem?: string;
  dataRetirada?: string | null;
  kmInstalacao?: number;
  kmRetirada?: number | null;
  kmRodado?: number;
  /** Campos do histórico legado ainda usados no modal de pneus. */
  kmRodados?: number;
  data?: string;
  obs?: string;
  motivo?: string;
  autorId?: string;
  /** Movimentação individual do pneu: KM da movimentação = kmFinal - kmInicial. */
  tipo?: TipoOperacaoPneu | 'Cadastro' | 'Ajuste';
  kmInicial?: number;
  kmFinal?: number;
  /** Leitura absoluta do hodômetro do veículo na movimentação (nunca é somada ao KM do pneu). */
  kmVeiculo?: number | null;
  cancelada?: boolean;
  canceladaEm?: string;
}

export type HistoricoVeiculoPneu = HistoricoPneu;

export interface ReformaPneu {
  id?: string;
  ciclo: number;
  dataEnvio?: string;
  dataRetorno?: string | null;
  /** Campo legado usado para exibir a data da recapagem. */
  data?: string;
  fornecedor: string;
  tipoBanda: string;
  valor: number;
  kmNoEnvio?: number;
  concluida?: boolean;
}

export interface LimitesResolvidosPneu {
  kmEstocar: number;
  kmRecapar: number | null;
  kmSucatear: number;
  alertaProximidadeKm: number;
  etapa: number | null;
  regraId: string | null;
  origemRegra: 'centro_custo' | 'global' | 'padrao_centro_custo' | 'padrao_empresa';
  centroCustoId: string | null;
}

export interface Pneu {
  id: string;
  /** Aliases opcionais de versões anteriores da interface de pneus. */
  numeroFogo?: string;
  sulcoAtualMm?: number;
  veiculoId?: string;
  veiculoPlaca?: string;
  posicaoEixo?: string;
  fogo: string;
  marca: string;
  medida: string;
  sulcoMm: number;
  recapagens: number;
  kmTotal: number;
  hodometroInstalacaoKm?: number | null;
  classificacao: ClassificacaoPneu;
  veiculoAtualId: string;
  posicaoAtual: string;
  localEstoque: string;
  tipoBanda?: string;
  historicoVeiculos: HistoricoPneu[];
  reformas?: ReformaPneu[];
  limitesResolvidos?: LimitesResolvidosPneu;
}

export interface Veiculo {
  criadoPorId?: string | null;
  id: string;
  placa: string;
  uf: string;
  modelo: string;
  categoria: string;
  eixos: number;
  /** Dados de identificação exibidos somente na ficha do veículo. */
  renavam?: string;
  chassi?: string;
  centroCustoId?: string | null;
  kmAtual: number;
  kmBase?: number | null;
  status: StatusVeiculo;
}

export interface Manutencao {
  id: string;
  osNumero: string;
  veiculoId: string;
  tipo: TipoManutencao;
  categoria?: string;
  peca?: string;
  km?: number | null;
  descricao: string;
  fornecedor: string;
  data: string;
  valor: number;
  integrarFinanceiro?: boolean;
}

export type TipoLancamentoMulta = 'Multa' | 'NIC';

export interface Multa {
  id: string;
  /** ID único gerado automaticamente pelo sistema (ex.: MUL-2026-0001). */
  codigo?: string;
  /** 'NIC' = lançamento próprio vinculado a uma multa original. Ausente = 'Multa'. */
  tipoLancamento?: TipoLancamentoMulta;
  /** `id` da multa original quando este lançamento é uma NIC. */
  multaOrigemId?: string | null;
  ait: string;
  veiculoId: string;
  motivo: string;
  identificado?: boolean;
  motorista: string;
  status: StatusMulta;
  data: string;
  pontos: number;
  valorOriginal?: number;
  valorNIC?: number;
  valor: number;
  integrarFinanceiro?: boolean;
}

export type TipoFinanceiro =
  | 'Abastecimento'
  | 'Manutenção'
  | 'Multa'
  | 'Pneus'
  | 'Custo Fixo'
  | 'Outros';
export type OrigemPagamento =
  | 'abastecimento'
  | 'manutencao'
  | 'multa'
  | 'pneu'
  | 'conta'
  | 'custoFixo';

export type CategoriaCustoFixo =
  | 'Seguro'
  | 'IPVA / Licenciamento'
  | 'Rastreamento'
  | 'Financiamento / Consórcio'
  | 'Salário / Encargos'
  | 'Outros';

/** Custo que o veículo tem todo mês. Cada competência vira um pagamento no Financeiro. */
export interface CustoFixo {
  id: string;
  veiculoId: string;
  categoria: CategoriaCustoFixo;
  descricao: string;
  valorMensal: number;
  /** Dia do vencimento no mês (1–31; meses curtos usam o último dia). */
  diaVencimento: number;
  /** Primeira competência (AAAA-MM). */
  inicio: string;
  /** Última competência (AAAA-MM). Vazio = sem data para terminar. */
  fim: string | null;
  ativo: boolean;
  /** Exibe ou não as competências no Financeiro. */
  integrarFinanceiro?: boolean;
  formaPagamento?: string;
  obs?: string;
}

export interface PagamentoPlano {
  id: string;
  origem: OrigemPagamento;
  origemId: string;
  forma: 'avista' | 'parcelado';
  parcelas: number;
  /** Meio utilizado para pagamento (Boleto, Pix, Cartão etc.). */
  meioPagamento?: string;
  vencimento: string;
  pagas: Record<string, string>;
}

export interface ContaPagar {
  id: string;
  tipo: TipoFinanceiro;
  veiculoId: string;
  descricao: string;
  fornecedor: string;
  valor: number;
  data: string;
}

export interface Abastecimento {
  id: string;
  veiculoId: string;
  tipo: TipoCombustivel;
  data: string;
  litros: number;
  valorUnit: number;
  valorTotal: number;
  km: number;
  fornecedor: string;
  /** Vínculo opcional com uma viagem. O abastecimento nunca depende de viagem. */
  viagemId?: string | null;
}

export interface ItemViagem {
  id: string;
  descricao: string;
  quantidade?: number;
  valor: number;
}

export interface DespesaViagem {
  id: string;
  descricao: string;
  valor: number;
  data: string;
  origem: 'manual' | 'abastecimento';
  /** Preenchido nas despesas geradas por um abastecimento (chave de idempotência). */
  abastecimentoId?: string;
}

export interface Viagem {
  id: string;
  numero: number;
  veiculoId: string;
  data: string;
  origem?: string;
  destino?: string;
  kmInicial: number;
  /** Vazio enquanto a viagem está em andamento. */
  kmFinal: number | null;
  itens: ItemViagem[];
  despesas: DespesaViagem[];
  obs?: string;
}

export interface KmAtualLancado {
  km: number;
  data: string | null;
  origem:
    | 'manutencao'
    | 'abastecimento'
    | 'operacao'
    | 'kmBase'
    | 'Abastecimento'
    | 'Manutenção'
    | 'Viagem'
    | 'Movimentação de pneu'
    | 'Cadastro do veículo';
}

export type StatusAlertaPreventiva = 'sem' | 'vencida' | 'proxima' | 'ok';

export interface AlertaPreventivaItem {
  v: Veiculo;
  r: RegraManutencaoPreventiva;
  ultimo: Manutencao | null;
  proximo: number | null;
  restante: number | null;
  atual: KmAtualLancado;
  status: StatusAlertaPreventiva;
  kmAlerta?: number;
  origemRegra?: 'centro_custo' | 'global';
  centroCustoId?: string | null;
}

export interface CentroCustoDetalhamentoDespesas {
  manutencoes: string;
  multas: string;
  abastecimentos: string;
  despesasViagemManuais: string;
  custosFixos: string;
  contasAvulsas: string;
}

export interface CentroCustoResumoValores {
  faturamento: string;
  despesas: string;
  resultado: string;
  detalhamento: CentroCustoDetalhamentoDespesas;
}

export interface CentroCustoResumoItem extends CentroCustoResumoValores {
  id: string;
  nome: string;
  ativo: boolean;
  quantidadeVeiculos: number;
}

export interface CentrosCustoConsolidado {
  periodo: string;
  criterio: string;
  descricaoCriterio: string;
  filtroCentroCustoId: string | null;
  centrosCusto: CentroCustoResumoItem[];
  semCentroCusto: CentroCustoResumoValores & { quantidadeVeiculos: number };
  totais: CentroCustoResumoValores;
  totaisEmpresa: CentroCustoResumoValores;
}

export interface AlertaRemold {
  tire: Pneu;
  tipo: 'Sucatear' | 'Recapar' | 'Estocar' | 'Atencao' | 'sucatear' | 'recapar' | 'atencao';
  localLabel: string;
  instrucao: string;
  motivo: string;
}


/** Resumo agregado usado pelo gráfico de distribuição da frota de pneus. */
export interface ResumoDistribuicaoPneus {
  novosPrimeiraVida: number;
  emCicloRemold: number;
  sucataDescarte: number;
  emEstoquePronto: number;
  economiaGeradaRemoldReais: number;
  totalAtivos: number;
}

/** Contrato legado do modal de retirada, mantido para compatibilidade. */
export type MotivoRetiradaPneu =
  | 'ENVIO_REMOLD'
  | 'RODIZIO'
  | 'FURO_REPARO'
  | 'DESCARTE_SUCATA';

export interface PayloadRetiradaPneu {
  pneuId: string;
  veiculoId: string;
  odometroRetiradaKm: number;
  sulcoMedidoMm: number;
  motivo: MotivoRetiradaPneu;
  fornecedorDestino: string;
  observacoesTecnicas: string;
}
