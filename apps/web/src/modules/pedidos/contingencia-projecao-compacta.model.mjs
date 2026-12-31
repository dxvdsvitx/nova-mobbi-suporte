/** LAB 3H.2C.1B.5. O texto operacional é uma previsão do atendente, não
 * uma prova de catálogo. Não é uma barreira de autorização nem sanitiza PII
 * deliberadamente inserida em texto livre. Não usar na produção ainda. */
import {normalizarProjecaoContingencia} from './contingencia-projecao-leitura.model.mjs';
const LIMITE=240000;
const chaves=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const baseKeys=['esquemaProjecao','origem','estabelecimentoId','situacao','versao','criadoEm','atualizadoEm','numeroPedido','caixaSessaoId','atendimento','estadoConciliacao'];
const texto=(s,max,min=0)=>typeof s==='string'&&s.length<=max&&s.trim().length>=min;
const qtd=(q,max)=>Number.isSafeInteger(q)&&q>=1&&q<=max;
const cent=n=>Number.isSafeInteger(n)&&n>=0&&n<=99999999;
const falhar=()=>{throw Error('Projeção provisória compacta inconsistente.');};
function tuplasValidas(t){return Array.isArray(t)&&t.length>=1&&t.length<=40&&t.every(i=>Array.isArray(i)&&i.length===4&&texto(i[0],120,1)&&qtd(i[1],99)&&(i[2]===null||texto(i[2],120,1))&&Array.isArray(i[3])&&i[3].length<=24&&i[3].every(e=>Array.isArray(e)&&e.length===2&&texto(e[0],120,1)&&qtd(e[1],50)));}
function decodificar(s){if(!texto(s,LIMITE,1))falhar();const t=JSON.parse(s);if(!tuplasValidas(t)||JSON.stringify(t)!==s)falhar();return t.map(([nome,quantidade,variacao,escolhas])=>({nome,quantidade,variacao:variacao===null?null:{nome:variacao},escolhas:escolhas.map(([nome,quantidade])=>({nome,quantidade}))}));}
export function compactarProjecaoLab(id,d,scope){
 const r=normalizarProjecaoContingencia(id,d,scope);if(!r)falhar();
 const {itens,totalCentavos,pagamento,frete,...base}=d;
 const t=itens.map(i=>[i.nome,i.quantidade,i.variacao?.nome??null,i.escolhas.map(e=>[e.nome,e.quantidade])]);
 if(!tuplasValidas(t))falhar();const itensTexto=JSON.stringify(t);if(itensTexto.length>LIMITE)falhar();
 const z={...base,esquemaProjecao:2,itensTexto,...(scope.particao==='financeira'?{estimativa:{totalCentavos,unitariosCentavos:itens.map(i=>i.unitarioCentavos),momento:pagamento.momento,parcelas:pagamento.parcelas,...(frete?{frete}:{})}}:{})};
 if(!lerProjecaoCompactaLab(id,z,scope))falhar();return z;
}
export function lerProjecaoCompactaLab(id,d,scope){
 try{
  const f=scope?.particao==='financeira';if(!['financeira','operacional'].includes(scope?.particao)||!chaves(d,[...baseKeys,'itensTexto',...(f?['estimativa']:[])])||d.esquemaProjecao!==2) return null;
  const {itensTexto,estimativa,...base}=d;const itens=decodificar(itensTexto);
  if(!chaves(base.atendimento,['tipo','referencia','previsao','observacoesCozinha'])||!texto(base.atendimento.referencia,120)||!texto(base.atendimento.previsao,5)||!texto(base.atendimento.observacoesCozinha,400))return null;
  const x={...base,esquemaProjecao:1,itens};
  if(f){if(!chaves(estimativa,['totalCentavos','unitariosCentavos','momento','parcelas',...(Object.hasOwn(estimativa??{},'frete')?['frete']:[])])||!cent(estimativa.totalCentavos)||!Array.isArray(estimativa.unitariosCentavos)||estimativa.unitariosCentavos.length!==itens.length||!estimativa.unitariosCentavos.every(cent))return null;
   x.totalCentavos=estimativa.totalCentavos;if(estimativa.frete)x.frete=estimativa.frete;x.pagamento={situacao:'a_confirmar',momento:estimativa.momento,parcelas:estimativa.parcelas};x.itens=itens.map((i,n)=>({...i,unitarioCentavos:estimativa.unitariosCentavos[n],subtotalCentavos:estimativa.unitariosCentavos[n]*i.quantidade}));}
  return normalizarProjecaoContingencia(id,x,scope);
 }catch{return null;}
}
