import {receitaEfetiva} from './car-direto.model.mjs';
import {dataValida} from './periodo.model.mjs';
import {validarCarManual} from '../../../../../infra/cloudflare/pedidos/src/car-manual.mjs';
import {COLECAO_CAR_DIRETO} from '../../../../../infra/cloudflare/pedidos/src/car-direto-contrato.mjs';
const erro=()=>Error('Dados temporariamente indisponíveis. Atualize a consulta.');
const exigir=x=>{if(!x)throw erro();};
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const canon='financeiroCarReceitas',apoio='financeiroApoioEscopo';
/** Cada página cruza os dois índices por id, usando a revisão do diário e o
 * controle CAR antes/depois. Nenhum documento canônico de outro módulo. */
export async function consultarCarDireto({tenant,entrada,ler,listar,estado,permissoes,hoje}){
 const p=validarCarManual({...entrada,estabelecimentoId:tenant});
 exigir(['opcoes','listar','consultar'].includes(p.acao)&&permissoes.includes('financeiro.consultar')&&dataValida(hoje));
 const inicial=await estado();
 const validar=e=>{exigir(e.ativa===true&&[1,2].includes(e.config)&&Number.isSafeInteger(e.versao)&&Number.isSafeInteger(e.ordem)&&Number.isSafeInteger(e.carRev));return e.versao+e.ordem+e.carRev;};
 const revisaoConsulta=validar(inicial);exigir(Number.isSafeInteger(revisaoConsulta));
 const tem=x=>permissoes.includes('financeiro.'+x);
 let resultado;
 if(p.acao==='opcoes'){
  const regs=async k=>{const d=await ler(apoio,k);exigir(d?.estabelecimentoId===tenant&&Array.isArray(d.registros));return d.registros;};
  const [cats,clientes,formas,contas]=await Promise.all([tem('lancar')?regs('car-lancar_categorias'):[],tem('lancar')?regs('car-lancar_pessoas'):[],tem('receber')?regs('car-receber_formas-de-pagamento'):[],tem('receber')?regs('car-receber_contas'):[]]);
  resultado={hoje,criar:tem('lancar'),receber:tem('receber'),estornar:tem('estornar'),cancelarSolicitacaoEstorno:tem('cancelar-solicitacao-estorno'),categorias:cats.filter(c=>c.ativo&&c.natureza==='Receita'&&(!c.paiId||cats.some(x=>x.id===c.paiId&&x.ativo))).map(({id,nome,paiId})=>({id,nome,paiId})),clientes:clientes.filter(c=>c.ativo).map(({id,nome,tipoPessoa})=>({id,nome,tipoPessoa})),formas:formas.filter(f=>f.ativo&&contas.some(c=>c.id===f.contaId&&c.ativo)).map(({id,nome,metodo,contaId})=>({id,nome,metodo,contaId,contaNome:contas.find(c=>c.id===contaId).nome}))};
 }else if(p.acao==='consultar'){
  const [a,b]=await Promise.all([ler(canon,p.receitaId),ler(COLECAO_CAR_DIRETO,p.receitaId)]);
  resultado=receitaEfetiva(tenant,p.receitaId,a,b);exigir(resultado);
 }else{
  exigir(p.cursor===null||p.revisaoConsulta===revisaoConsulta);
  const itens=[];let cursor=p.cursor??'';
  while(itens.length<11){
   const [a,b]=await Promise.all([listar(canon,cursor,11),listar(COLECAO_CAR_DIRETO,cursor,11)]);
   for(const page of [a,b])exigir(Array.isArray(page)&&page.length<=11&&page.every((x,i)=>id(x.id)&&x.id>(i===0?cursor:page[i-1].id)));
   const am=new Map(a.map(x=>[x.id,x.dados])),bm=new Map(b.map(x=>[x.id,x.dados]));
   // Quando uma origem tem mais páginas, não ultrapassar sua fronteira:
   // uma sombra posterior pode substituir uma receita de uma página seguinte.
   const limites=[a,b].filter(x=>x.length===11).map(x=>x.at(-1).id).sort();
   const ids=[...new Set([...am.keys(),...bm.keys()])].sort().filter(i=>!limites.length||i<=limites[0]);
   if(!ids.length)break;
   for(const i of ids){
    const r=receitaEfetiva(tenant,i,am.get(i)??null,bm.get(i)??null);
    if(r&&(!p.estado||r.estado===p.estado)&&(!p.clienteId||r.clienteId===p.clienteId))itens.push(r);
    cursor=i;if(itens.length===11)break;
   }
   if(!limites.length)break;
  }
  resultado={itens:itens.slice(0,10),cursor:itens.length>10?itens[9].id:null,revisaoConsulta};
 }
 const fim=await estado();exigir(validar(fim)===revisaoConsulta&&fim.versao===inicial.versao&&fim.ordem===inicial.ordem&&fim.carRev===inicial.carRev);
 return resultado;
}
