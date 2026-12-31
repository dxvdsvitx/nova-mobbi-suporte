import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {REFERENCIAS_3B,COLECOES_3B,projetarPedido3B} from '../../../../apps/web/src/modules/pedidos/pedidosProjecao.model.mjs';
export const ROTA_RECUPERACAO_3B='/v2/pedidos/recuperar-projecoes-3b';
const falha=(msg)=>new FalhaPedido(409,msg,'divergencia_3b');
const idOk=id=>typeof id==='string'&&/^p_[a-f0-9]{48}$/.test(id);
const canon=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?`[${v.map(canon).join(',')}]`:`{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
export function validarRecuperacao3B(d){
  if(!d||typeof d!=='object'||Array.isArray(d)||Object.keys(d).some(k=>!['estabelecimentoId','ids','modo','confirmacao'].includes(k))||typeof d.estabelecimentoId!=='string'||! /^[A-Za-z0-9_-]{1,128}$/.test(d.estabelecimentoId)||!Array.isArray(d.ids)||d.ids.length!==4||d.ids.some(id=>!idOk(id))||new Set(d.ids).size!==4||new Set(d.ids.map(id=>id.slice(-8).toUpperCase())).size!==4||d.ids.some(id=>!Object.hasOwn(REFERENCIAS_3B,id.slice(-8).toUpperCase()))||!['inventario','aplicar'].includes(d.modo)||(d.modo==='aplicar'?!/^[a-f0-9]{64}$/.test(d.confirmacao??''):Object.hasOwn(d,'confirmacao')))throw new FalhaPedido(400,'Inventário 3B inválido.','entrada_3b');
  return {...d,ids:[...d.ids].sort()};
}
export async function recuperarProjecoes3B(tx,identidade,entrada,{hash}){
  const p=validarRecuperacao3B(entrada),tenant=p.estabelecimentoId,base=`estabelecimentos/${tenant}`;
  const caminhos=p.ids.flatMap(id=>[`${base}/pedidos/${id}`,`${base}/reservasPedidos/${id}`,`${base}/pedidosContingencia/${id}`,...COLECOES_3B.map(c=>`${base}/${c}/${id}`)]);
  const docs=await tx.ler([`acessosWeb/${identidade.uid}`,base,`planosWeb/${tenant}`,'infraestrutura/pedidosContingencia',...caminhos]);
  const [vinculo,estabelecimento,plano,controle]=docs;
  if(!avaliarPermissaoPedido({autenticacao:identidade,vinculo,estabelecimento,plano},tenant,'criar').permitido||vinculo.gestaoWeb===true||vinculo.revogado===true)throw new FalhaPedido(403,'Responsável do piloto não autorizado.','nao_autorizado');
  if(controle?.ativa!==false)throw falha('Contingência precisa permanecer encerrada durante a recuperação.');
  const escritas=[],relatorio=[],originais=[];
  for(let i=0;i<p.ids.length;i++){
    const id=p.ids[i],referencia=id.slice(-8).toUpperCase(),[d,reserva,provisorio,operacional,valores]=docs.slice(4+i*5,9+i*5);
    if(!d||d.situacao!=='novo'||d.versao!==1||d.totalCentavos!==REFERENCIAS_3B[referencia]||Object.hasOwn(d,'numeroPedido')||Object.hasOwn(d,'caixaSessaoId'))throw falha(`Pedido ${referencia} mudou ou está ausente. Nenhuma recuperação aplicada.`);
    if(!reserva||reserva.atorUid!==d.criadoPorUid|| (d.origemRegistro==='contingencia'?(reserva.rota!=='contingencia'||provisorio?.conciliacao?.situacao!=='conciliado'||provisorio.estabelecimentoId!==tenant||provisorio.criadoPorUid!==d.criadoPorUid||provisorio.conciliacao.hashIntencao!==d.hashIntencao): (reserva.rota!=='normal'||provisorio!==null)))throw falha(`Reserva/conciliação divergente em ${referencia}.`);
    let proj;try{proj=projetarPedido3B(tenant,id,d);}catch{throw falha(`Pedido ${referencia} inválido.`);}
    originais.push({id,d,reserva,provisorio});
    for(const [j,existente,novo] of [[0,operacional,proj.operacional],[1,valores,proj.valores]]){
      if(existente!==null&&canon(existente)!==canon(novo))throw falha(`Projeção divergente em ${referencia}. Não sobrescrever.`);
      if(existente===null)escritas.push({path:`${base}/${COLECOES_3B[j]}/${id}`,dados:novo});
    }
    relatorio.push({id,referencia,situacao:d.situacao,totalCentavos:d.totalCentavos,criadoEm:d.criadoEm,atualizadoEm:d.atualizadoEm,operacional:operacional===null?'ausente':'igual',valores:valores===null?'ausente':'igual'});
  }
  const confirmacao=await hash(canon(originais));
  if(p.modo==='aplicar'&&p.confirmacao!==confirmacao)throw falha('Inventário mudou. Faça nova conferência antes de aplicar.');
  if(p.modo==='aplicar'&&escritas.length)await tx.criarProjecoes3BAtomico(tenant,escritas);
  return {modo:p.modo,confirmacao,pedidos:relatorio,projecoesAusentesAntes:escritas.length,criadas:p.modo==='aplicar'?escritas.length:0,originaisAlterados:0};
}
