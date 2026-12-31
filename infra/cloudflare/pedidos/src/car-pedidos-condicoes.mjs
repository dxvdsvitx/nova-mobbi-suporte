/** Fotografia de condições de pedido, provisionada apenas pelo backend.
 * A configuração 2 fixa essa base durante a operação até a recuperação.
 * Não contém saldos, instituições, documentos ou dados de outros módulos. */
const metodos={dinheiro:'Dinheiro',debito_presencial:'Débito',credito_presencial:'Crédito',pix_online:'Pix',pix_presencial:'Pix'};
const pick=(r,ks)=>Object.fromEntries(ks.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]]));
export function planejarCondicoesPedidos(t,formas,contas){
 for(const [d,s] of [[formas,'formas-de-pagamento'],[contas,'contas']])if(d?.esquema!==1||d.estabelecimentoId!==t||d.secao!==s||!Number.isSafeInteger(d.revisao)||d.revisao<1||!Array.isArray(d.registros)||d.registros.length>200||new Set(d.registros.map(r=>r.id)).size!==d.registros.length)throw Error('Condições financeiras indisponíveis.');
 const fs=formas.registros.filter(r=>Object.values(metodos).includes(r.metodo)).map(r=>pick(r,['id','nome','ativo','metodo','contaId','taxaBps','tarifaCentavos','prazoDias','tipoPrazo','parcelasMin','parcelasMax'])),cs=contas.registros.filter(r=>fs.some(f=>f.contaId===r.id)).map(r=>pick(r,['id','nome','ativo','tipoConta','dataReferencia']));
 const porMetodo={};
 for(const [k,nome] of Object.entries(metodos)){
  const candidatos=fs.filter(r=>r.ativo===true&&r.metodo===nome&&r.parcelasMin<=1&&r.parcelasMax>=1);
  if(candidatos.length===1)porMetodo[k]=candidatos[0];
 }
 return {esquema:1,estabelecimentoId:t,revisaoFormas:formas.revisao,revisaoContas:contas.revisao,formas:fs,contas:cs,porMetodo,contasPorId:Object.fromEntries(cs.map(r=>[r.id,r]))};
}
