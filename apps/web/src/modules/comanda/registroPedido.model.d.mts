import type {LinhaRascunhoPedido,IntencaoPedido} from '../pedidos/pedido41d.model.mjs';
import type {FinalizacaoRascunho} from './finalizacaoPedido.model.mjs';
export type RegistroV2=IntencaoPedido & {versaoContrato:2;conferencia:{totalEsperadoCentavos:number;unitariosEsperadosCentavos:number[];frete?:import('../delivery/frete-pedido.model.mjs').FretePedido};atendimento:Record<string,string>;pagamento:{momento:string;parcelas?:{metodo:string;valorCentavos:number;recebidoInformadoCentavos?:number|null}[]}};
export type ComprovanteCriacao={pedidoId:string;situacao:'novo'|'confirmado'|'finalizado'|'cancelado';totalCentavos:number;repetido:boolean;provisorio?:true;caixaSessaoId?:string;numeroPedido?:number};
export type MarcadorRegistro={chave:string;hash:string};
export function montarRegistroV2(tenant:string,linhas:readonly LinhaRascunhoPedido[],dados:FinalizacaoRascunho,chave:string):RegistroV2;
export function hashRegistro(texto:string):Promise<string>;
export function lerMarcadorRegistro(storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>|null,key:string):MarcadorRegistro|null;
export class FalhaRegistro extends Error{constructor(message:string,rejeicaoDefinitiva?:boolean);rejeicaoDefinitiva:boolean;}
export function interpretarRespostaRegistro(resposta:Response,corpo:RegistroV2,uid:string):Promise<ComprovanteCriacao>;
export function criarControleRegistro(opcoes:{storage:Pick<Storage,'getItem'|'setItem'|'removeItem'>|null;key:string;enviar:(corpo:RegistroV2)=>Promise<ComprovanteCriacao>;limparRascunho:()=>void;gerarChave?:()=>string}):{readonly ocupado:boolean;marcador:()=>MarcadorRegistro|null;executar:(montar:(chave:string)=>RegistroV2)=>Promise<ComprovanteCriacao>};
