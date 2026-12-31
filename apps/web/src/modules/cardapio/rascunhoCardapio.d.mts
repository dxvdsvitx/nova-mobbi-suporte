import type {ItemDraft,ModalidadeItem} from './cardapio.model.mjs';
export const RASCUNHO_IDADE_MAX_MS:number;
export function chaveRascunhoCardapio(uid:string,estabelecimentoId:string,identificador:string):string;
export function codificarRascunhoCardapio(modalidade:ModalidadeItem|null,draft:ItemDraft,agora?:number):string|null;
export function lerRascunhoCardapio(texto:string|null,agora?:number):{modalidade:ModalidadeItem;draft:ItemDraft}|null;
