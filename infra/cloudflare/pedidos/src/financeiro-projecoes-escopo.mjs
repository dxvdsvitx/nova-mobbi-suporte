/** Projeções de apoio do financeiro.
 * Nenhuma projeção replica documentos, contatos, observações ou saldos para
 * permissões que não retornam esses campos nas consultas normais.
 * Os dados são derivados exclusivamente de uma seção de cadastro validada.
 */
const secoes=new Set(['fornecedores','pessoas','categorias','contas','formas-de-pagamento']);
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const pick=(r,campos)=>Object.fromEntries(campos.filter(k=>Object.hasOwn(r,k)).map(k=>[k,r[k]]));
const basicos=['id','nome','ativo','jaUtilizado'];
const contasCem=['id','nome','ativo','tipoConta','instituicao','saldoInicialCentavos','dataReferencia'];
const catCar=['id','nome','ativo','natureza','paiId'];
const formasCar=['id','nome','ativo','metodo','contaId','prazoDias','taxaBps','tarifaCentavos','parcelasMin','parcelasMax'];
const imediato=r=>r.ativo===true&&r.prazoDias===0&&r.taxaBps===0&&r.tarifaCentavos===0&&r.parcelasMin===1&&r.parcelasMax===1;
export const COLECAO_APOIO_FINANCEIRO='financeiroApoioEscopo';
export function projetarApoioFinanceiro(tenant,secao,doc){
 if(!id(tenant)||!secoes.has(secao)||!doc||doc.esquema!==1||doc.estabelecimentoId!==tenant||doc.secao!==secao||!Number.isSafeInteger(doc.revisao)||doc.revisao<1||!Array.isArray(doc.registros)||doc.registros.length>200||doc.registros.some(r=>!id(r.id)||typeof r.nome!=='string'||typeof r.ativo!=='boolean'||typeof r.jaUtilizado!=='boolean')||new Set(doc.registros.map(r=>r.id)).size!==doc.registros.length)throw Error('Cadastro financeiro inconsistente.');
 const saida=[];
 const adicionar=(escopo,registros)=>saida.push({id:escopo+'_'+secao,dados:{esquema:1,estabelecimentoId:tenant,escopo,secao,revisao:doc.revisao,registros,...((escopo.startsWith('car-')||escopo==='cap'||escopo==='cem')?{porId:Object.fromEntries(registros.map(r=>[r.id,r]))}:{})}});
 const registros=doc.registros;
 if(['fornecedores','pessoas','categorias','contas'].includes(secao))adicionar('cap',registros.map(r=>pick(r,[...basicos,...(secao==='categorias'?['natureza','paiId']:secao==='contas'?['dataReferencia']:[])])));
 if(secao==='categorias')adicionar('car-lancar',registros.filter(r=>r.natureza==='Receita').map(r=>pick(r,catCar)));
 if(secao==='pessoas')adicionar('car-lancar',registros.filter(r=>r.papeis?.includes('Cliente')).map(r=>pick(r,['id','nome','ativo','tipoPessoa'])));
 if(secao==='formas-de-pagamento')adicionar('car-receber',registros.filter(imediato).map(r=>pick(r,formasCar)));
 if(secao==='contas'){
  adicionar('car-receber',registros.map(r=>pick(r,['id','nome','ativo','dataReferencia'])));
  adicionar('cem',registros.map(r=>pick(r,contasCem)));
  adicionar('cf',registros.map(r=>pick(r,['id','nome','tipoConta','ativo'])));
 }
 return saida;
}
export function planejarApoioFinanceiro(tenant,cadastros){
 if(!cadastros||typeof cadastros!=='object'||Array.isArray(cadastros)||Object.keys(cadastros).some(s=>!secoes.has(s)))throw Error('Base de cadastros inválida.');
 return Object.entries(cadastros).flatMap(([s,d])=>d===null?[]:projetarApoioFinanceiro(tenant,s,d)).map(({id,dados})=>({path:`estabelecimentos/${tenant}/${COLECAO_APOIO_FINANCEIRO}/${id}`,dados}));
}
