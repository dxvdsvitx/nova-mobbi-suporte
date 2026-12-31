import type { ItemDraft, ModalidadeItem, DisponibilidadeCardapio, PerguntaSalva, VariacaoSalva, ItemInternoSalvo } from './cardapio.model.mjs';
export type ItemPrevia={nome:string;descricao:string;imagemUrl:string;precoCentavos:number;variacoes?:VariacaoSalva[];opcoesVariacao?:ItemInternoSalvo[];perguntas?:PerguntaSalva[];disponibilidade?:DisponibilidadeCardapio};
export type OpcaoPrevia={id:string;nome:string;descricao:string;imagemUrl:string;disponivel:boolean;motivo:string;precoCentavos?:number|null;acrescimoCentavos?:number|null;legado?:boolean};
export type GrupoPrevia={id:string;titulo:string;subtitulo:string;obrigatoria:boolean;metodo:string;minimo:number;maximo:number;disponivel:boolean;opcoes:OpcaoPrevia[]};
export type SelecaoPrevia=Record<string,Record<string,number>>;
export function prepararPreviaRascunho(draft:ItemDraft,modalidade:ModalidadeItem|null,disponibilidade?:DisponibilidadeCardapio):ItemPrevia;
export function saboresDaPrevia(item:ItemPrevia,variacaoId:string,agora?:Date):OpcaoPrevia[];
export function complementosDaPrevia(item:ItemPrevia,variacaoId?:string,agora?:Date):GrupoPrevia[];
export function calcularPreviaCardapio(item:ItemPrevia,variacaoId?:string,sabores?:string[],selecao?:SelecaoPrevia,agora?:Date,quantidadeSabores?:number):{precoPrincipalCentavos:number|null;adicionaisCentavos:number;totalCentavos:number|null;pendencias:string[]};
