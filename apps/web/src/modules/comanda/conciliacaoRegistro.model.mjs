/** V119 — marcador mínimo durável e trava entre abas. Sem persistir payload. */
import {lerMarcadorRegistro,hashRegistro,FalhaRegistro} from './registroPedido.model.mjs';
import {vinculoNumeracao} from '../caixa/caixa-numeracao.model.mjs';
// A sombra da aba impede que uma aba antiga reenvie seu rascunho após outra
// aba conciliar. A chave compartilhada permite recuperar mesmo fechando a aba.
export function armazenamentoTentativa(local,sessao){
  if(!local||!sessao)return null;
  return {
    getItem(k){return sessao.getItem(k)??local.getItem(k);},
    setItem(k,v){const global=local.getItem(k);if(global!==null&&global!==v)throw Error('Outra tentativa precisa de conferência.');sessao.setItem(k,v);local.setItem(k,v);},
    removeItem(k){const proprio=sessao.getItem(k),global=local.getItem(k);if(proprio===null||proprio===global)local.removeItem(k);sessao.removeItem(k);}
  };
}
export async function comTravaRegistro(locks,key,fn){
  if(!locks)throw Error('Este navegador não oferece proteção entre abas. Use um navegador atualizado.');
  return locks.request(key,{ifAvailable:true},lock=>{if(!lock)throw Error('Outra aba está conferindo ou registrando um pedido.');return fn();});
}
export async function interpretarConciliacao(resposta,uid,chave){
  let d;try{d=await resposta.json();}catch{throw new FalhaRegistro('Conferência não confirmada.');}
  const esperado=`p_${(await hashRegistro(`${uid}|${chave}`)).slice(0,48)}`;
  if(resposta.status!==200||d?.pedidoId!==esperado||!(d.resultado==='encerrada'&&Object.keys(d).length===2||d.resultado==='registrada'&&['novo','confirmado','finalizado','cancelado'].includes(d.situacao)&&Number.isSafeInteger(d.totalCentavos)&&d.totalCentavos>0&&d.totalCentavos<=99999999))throw new FalhaRegistro('Conferência não confirmada. Nenhuma tentativa foi liberada.');
  if(d.resultado==='registrada')try{vinculoNumeracao(d);}catch{throw new FalhaRegistro('Numeração não confirmada. Preserve a tentativa.');}
  return d;
}
export async function conciliarMarcador({storage,key,enviar,limparRascunho}){
  const marcador=lerMarcadorRegistro(storage,key);
  if(!marcador)throw Error('Nenhuma tentativa pendente.');
  const resposta=await enviar(marcador.chave,marcador.hash);
  if(resposta.resultado==='registrada')limparRascunho();
  // Se encerrada, conservar itens locais para eventual nova montagem consciente.
  storage.removeItem(key);
  return resposta;
}
