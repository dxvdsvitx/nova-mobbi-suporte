/** V094 — Rascunho operacional local. Nunca representa pedido registrado/cobrança. */
import { montarIntencaoPedido, somarPreviaPedido } from '../pedidos/pedido41d.model.mjs';

export const MAX_LINHAS_COMANDA=40;
const id=/^[A-Za-z0-9_-]{1,128}$/;
const chave=/^[A-Za-z0-9_-]{8,128}$/;
const CHAVE_VALIDACAO='validacao_comanda_2026';

export function chaveComanda(uid,estabelecimentoId){
  if(!id.test(uid)||!id.test(estabelecimentoId))throw new Error('Sessão inválida.');
  return `mobbi:comanda:v1:${uid}:${estabelecimentoId}`;
}
function stringCurta(texto,max=150){return typeof texto==='string'?texto.trim().slice(0,max):'';}
export function validarLinhasComanda(linhas,estabelecimentoId){
  if(!Array.isArray(linhas)||linhas.length>MAX_LINHAS_COMANDA)throw new Error('A comanda excedeu o limite de itens.');
  if(linhas.length)montarIntencaoPedido(estabelecimentoId,linhas,CHAVE_VALIDACAO);
  for(const linha of linhas){
    if(!linha||!chave.test(linha.chaveLocal)||!Number.isSafeInteger(linha.unitarioCentavos)
      ||linha.unitarioCentavos<0||linha.unitarioCentavos>99999999||!stringCurta(linha.nome)
      ||typeof linha.nome!=='string'||linha.nome.length>150
      ||typeof linha.variacaoNome!=='string'||linha.variacaoNome.length>150
      ||typeof linha.resumo!=='string'||linha.resumo.length>500
      ||(linha.imagemUrl && (typeof linha.imagemUrl!=='string'||linha.imagemUrl.length>2048
        ||!/^https:\/\//.test(linha.imagemUrl))))throw new Error('O rascunho contém dados inválidos.');
  }
  const unicas=new Set(linhas.map(l=>l.chaveLocal));
  if(unicas.size!==linhas.length)throw new Error('Identificador local repetido.');
  return linhas;
}
export function lerComanda(sessao,chave,estabelecimentoId){
  if(!sessao)return [];
  try{
    const bruto=sessao.getItem(chave);
    if(!bruto||bruto.length>80000)return [];
    const dados=JSON.parse(bruto);
    return validarLinhasComanda(dados,estabelecimentoId);
  }catch{return [];}
}
export function gravarComanda(sessao,chave,linhas,estabelecimentoId){
  const validas=validarLinhasComanda(linhas,estabelecimentoId);
  if(!sessao)return;
  if(!validas.length)sessao.removeItem(chave);
  else sessao.setItem(chave,JSON.stringify(validas));
}
export function adicionarComanda(linhas,nova,estabelecimentoId){
  const atual=validarLinhasComanda(linhas,estabelecimentoId);
  const proximas=[...atual,nova];
  validarLinhasComanda(proximas,estabelecimentoId);
  return proximas;
}
export function alterarQuantidadeComanda(linhas,chaveLocal,novaQuantidade,estabelecimentoId){
  if(!Number.isSafeInteger(novaQuantidade)||novaQuantidade<0||novaQuantidade>99)
    throw new Error('A quantidade deve ficar entre 0 e 99.');
  const proximas=linhas.flatMap(l=>l.chaveLocal===chaveLocal?(novaQuantidade?[{...l,quantidade:novaQuantidade}]:[]):[l]);
  return validarLinhasComanda(proximas,estabelecimentoId);
}
export function quantidadeComanda(linhas){return linhas.reduce((n,l)=>n+l.quantidade,0);}
export function totalComanda(linhas){return somarPreviaPedido(linhas);}
