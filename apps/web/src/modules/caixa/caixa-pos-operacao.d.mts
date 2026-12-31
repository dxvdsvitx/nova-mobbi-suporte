import type {ParCaixa} from './caixa-real.model.mjs';
import type {TentativaCaixa} from './caixa.model.mjs';
export function relerCaixaConfirmado(ler:()=>Promise<ParCaixa>,tentativa:TentativaCaixa,acao:'abrir'|'fechar',conferir:()=>void,pausa?:(ms:number)=>Promise<unknown>):Promise<ParCaixa>;
