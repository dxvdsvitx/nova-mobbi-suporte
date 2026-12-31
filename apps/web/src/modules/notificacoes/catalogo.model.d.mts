export type Destinatarios={aceite:boolean;atendimento:boolean;delivery?:boolean};
export type TipoAviso='novo'|'finalizado'|'cancelado'|'confirmado';
export type SecaoNotificacao='todas'|'pedidos'|'delivery'|'estoque'|'financeiro';
export type CategoriaNotificacao='condicional'|'por-caixa'|'persistente';
export type EncerraPor='aceite'|'cancelamento'|'ciencia'|'finalizacao'|'fechamento-caixa'|'resolucao';
export type DestinoFinanceiro={rota:'contas-a-receber'|'contas-a-pagar'|'conciliacao-financeira';filtro:string};
export const CATEGORIAS:Readonly<Record<'condicional'|'porCaixa'|'persistente',CategoriaNotificacao>>;
export const SECOES_NOTIFICACOES:ReadonlyArray<Readonly<{id:SecaoNotificacao;rotulo:string}>>;
export const DISPAROS:Readonly<Record<TipoAviso,{secao:Exclude<SecaoNotificacao,'todas'>;categoria:CategoriaNotificacao;natureza:'por-ciclo'|'persistente';identidade:'caixaSessaoId'|'pendenciaId';encerramento:'caixa-fechado'|'pendencia-resolvida';encerraPor:readonly EncerraPor[];cienciaEncerra:boolean;codigo:string;titulo:string;destino:'aceite'|'atendimento';aba:TipoAviso;som:'novo'|'finalizado'|null;resolverEm?:readonly TipoAviso[];destinoPorAutor?:Readonly<Record<'cozinha'|'atendimento','cozinha'|'atendimento'>>}>>;
export function destinatariosPedidos(papel:string,concessoes?:{consultar:boolean;aceitar:boolean;valores:boolean}):Destinatarios;

export type TipoAvisoFinanceiro='recebimento_pendente'|'estorno_pendente'|'recebimento_vencido'|'pagamento_vencido'|'divergencia_financeira';
export const DISPAROS_FINANCEIROS:Readonly<Record<TipoAvisoFinanceiro,{secao:'financeiro';categoria:'persistente';natureza:'persistente';identidade:'pendenciaId';encerramento:'pendencia-resolvida';encerraPor:readonly EncerraPor[];cienciaEncerra:boolean;agrupado:boolean;codigo:string;titulo:string;som:null;destino:DestinoFinanceiro}>>;
export const TIPOS_FINANCEIROS_ATIVOS:readonly TipoAvisoFinanceiro[];
export const TIPOS_FINANCEIROS_AGRUPADOS:readonly TipoAvisoFinanceiro[];

export type TipoAvisoDelivery='nova_corrida'|'corrida_sem_aceite'|'corrida_atrasada'|'corrida_devolvida';
export const DISPAROS_DELIVERY:Readonly<Record<TipoAvisoDelivery,{secao:'delivery';categoria:'condicional';natureza:'por-evento';identidade:'corridaId';encerramento:'corrida-aceita'|'corrida-encerrada';encerraPor:readonly EncerraPor[];cienciaEncerra:boolean;codigo:string;titulo:string;som:'nova_corrida'|null}>>;
export function disparoDoTipo(tipo:string):{categoria:CategoriaNotificacao;codigo:string;titulo:string}|null;
export function categoriaDoTipo(tipo:string):CategoriaNotificacao|null;