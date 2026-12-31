import {useLayoutEffect,useState} from 'react';
import {FalhaCem,paginaCem,paginaCemEmCache,type ConsultaPaginaCem,type PaginaMovCem,type PaginaExtratoCem} from './contas-movimentacoes.service';
// Atraso curto evita uma consulta a cada tecla; nenhuma consulta periódica.
export function useConsultaPaginaCem<T extends PaginaMovCem|PaginaExtratoCem>(habilitada:boolean,tenant:string,uid:string,p:ConsultaPaginaCem,atualizacao:number){
 const chave=habilitada?JSON.stringify([tenant,uid,p,atualizacao]):'';
 const [estado,setEstado]=useState<{chave:string;dados:T|null;erro:string;negado?:boolean}|null>(null);
 useLayoutEffect(()=>{if(!chave){setEstado(null);return;}const anterior=paginaCemEmCache<T>(tenant,uid,p);if(anterior){setEstado({chave,dados:anterior,erro:''});return;}let vigente=true;const timer=window.setTimeout(()=>{void paginaCem<T>(tenant,uid,p).then(dados=>{if(vigente)setEstado({chave,dados,erro:''});}).catch(e=>{if(vigente)setEstado({chave,dados:null,erro:e instanceof Error?e.message:'Consulta indisponível.',negado:e instanceof FalhaCem&&(e.status===401||e.status===403)});});},220);return()=>{vigente=false;window.clearTimeout(timer);};},[chave]);
 const atual=chave&&estado?.chave===chave?estado:null;return {dados:atual?.dados??null,erro:atual?.erro??'',negado:atual?.negado??false,carregando:Boolean(chave&&!atual)};
}
