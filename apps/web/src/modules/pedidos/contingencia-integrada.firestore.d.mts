import type {RegistroV2,ComprovanteCriacao} from '../comanda/registroPedido.model.mjs';
import type {ResultadoConciliacao} from '../comanda/conciliacaoRegistro.model.mjs';
import type {ProjecaoContingencia} from './contingencia-web.firestore.mjs';
export function criarContingenciaIntegradaSDK(args:unknown):{politica():Promise<ProjecaoContingencia>;registrar(c:RegistroV2,p:ProjecaoContingencia):Promise<ComprovanteCriacao>;consultar(chave:string,hash?:string):Promise<ResultadoConciliacao|null>;operar(entrada:unknown,p:ProjecaoContingencia):Promise<unknown>};
