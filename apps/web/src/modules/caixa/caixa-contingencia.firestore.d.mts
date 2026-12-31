import type {Firestore} from 'firebase/firestore';
import type {TentativaCaixa,ComprovanteCaixa} from './caixa.model.mjs';
export function abrirCaixaContingencia(db:Firestore,tenant:string,uid:string,tentativa:TentativaCaixa,esperada:{ativa:boolean;versao:number},conferirSessao?:()=>void):Promise<ComprovanteCaixa>;
import type {ResumoExpediente} from './caixa-expediente.service';
export function operarFechamentoContingencia(db:Firestore,tenant:string,uid:string,tentativa:TentativaCaixa&{revisaoEsperada?:number},esperada:{ativa:boolean;versao:number},acao:'consultar'|'fechar',conferirSessao?:()=>void,sdk?:unknown,provaAtencao?:import('./caixa-atencao.firestore.mjs').ProvaAtencaoCaixa|null):Promise<{sessaoId:string;situacao:'aberto'|'fechado';versao:number;repetido?:boolean;resumo?:ResumoExpediente;podeFechar?:boolean}>;
