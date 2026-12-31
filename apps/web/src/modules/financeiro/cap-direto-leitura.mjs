import {operarContasPagar,validarContasPagar} from '../../../../../infra/cloudflare/pedidos/src/contas-pagar.mjs';
import {COLECAO_CAP_DIRETO,COLECAO_CAP_SERIES} from '../../../../../infra/cloudflare/pedidos/src/cap-direto-contrato.mjs';
import {obrigacaoCapEfetiva,obrigacaoCapCompleta,origemCapEfetiva} from './cap-direto.model.mjs';
const erro=()=>Error('Dados temporariamente indisponíveis. Atualize a consulta.');
const exigir=x=>{if(!x)throw erro();};
const marca=e=>JSON.stringify([e.ativa,e.versao,e.config,e.ordem,e.capRev,e.avancado===true,e.recorrencias===true]);
const cols=['fornecedores','pessoas','categorias','contas'];
/** Consulta enxerta apenas fotografias CAP no operador canônico de leitura.
 * Não acessa razão, CEM, documentos brutos de cadastro ou diário alheio. */
export async function consultarCapDireto({tenant,ident,uidResponsavel,entrada,ler,listar,estado,acesso,convite,plano,agora=new Date()}){
 const p=validarContasPagar({...entrada,estabelecimentoId:tenant});
 exigir(['listar','consultar'].includes(p.acao));
 const e=await estado();exigir(e.ativa===true&&e.config===1&&Number.isSafeInteger(e.ordem)&&Number.isSafeInteger(e.capRev));
 const sombras=[],porObr=new Map(),alteradas=new Set(),novas=new Map(),series=new Map();
 // Guardar o limite de segurança, nunca servir resultados truncados.
 let cursor='';
 for(;;){
  const ls=await listar(COLECAO_CAP_DIRETO,cursor,100);
  for(const {id,dados:s} of ls){
   exigir(id===s.obrigacaoId&&s.estabelecimentoId===tenant&&!porObr.has(id)&&s.ordem<=e.ordem);
   obrigacaoCapEfetiva(tenant,id,null,s);porObr.set(id,s);alteradas.add(s.obrigacao.registro.origem);
   if(s.origemNova){exigir(s.origemNova.id===s.obrigacao.registro.origem&&s.obrigacao.registro.numero===1);novas.set(s.origemNova.id,s.origemNova);}
   sombras.push(s);
  }
  exigir(sombras.length<=2000);if(ls.length<100)break;
  exigir(ls.at(-1).id>cursor);cursor=ls.at(-1).id;
 }
 if(e.recorrencias){let cursor='';for(;;){
  const ls=await listar(COLECAO_CAP_SERIES,cursor,100);
  for(const {id,dados:s} of ls){exigir(s?.origem===id&&s.estabelecimentoId===tenant&&s.ordem<=e.ordem&&s.origemAtual?.id===id&&!series.has(id));series.set(id,s);alteradas.add(id);}
  exigir(series.size<=2000);if(ls.length<100)break;exigir(ls.at(-1).id>cursor);cursor=ls.at(-1).id;
 }}
 const origem=(x,i=x?.id)=>{const o=origemCapEfetiva(x,porObr.get(i+'-1'),series.get(i));return o&&alteradas.has(i)?{...o,consultaSnapshot:null}:o;};
 const tx={
  ler:async paths=>Promise.all(paths.map(async path=>{
   if(path==='acessosWeb/'+ident.uid)return acesso;
   if(path==='convitesWeb/'+ident.email)return convite;
   if(path==='planosWeb/'+tenant)return plano;
   if(path==='estabelecimentos/'+tenant)return {situacao:'ativo',plano:plano.plano};
   if(path==='infraestrutura/pedidosContingencia')return {ativa:false,versao:e.versao};
   const [b,t,c,i,...rest]=path.split('/');exigir(b==='estabelecimentos'&&t===tenant&&!rest.length);
   if(c==='financeiroPagarControle'&&i==='atual')return {esquema:1,estabelecimentoId:tenant,revisao:e.capRev+e.ordem+1,ultimaOperacao:'cap_direto_'+e.versao+'_'+e.ordem};
   if(c==='financeiroCadastros'&&cols.includes(i)){const a=await ler('financeiroApoioEscopo','cap_'+i);exigir(a?.estabelecimentoId===tenant&&a.secao===i);return a;}
   if(c==='financeiroPagarOrigens')return origem(await ler(c,i),i);
   if(c==='financeiroPagarObrigacoes'){
    const canon=await ler(c,i),s=porObr.get(i);
    if(!e.avancado)return obrigacaoCapEfetiva(tenant,i,canon,s);
    const oid=i.slice(0,i.lastIndexOf('-')),primeira=porObr.get(oid+'-1');
    if(!primeira?.origemNova&&!series.has(oid))return obrigacaoCapEfetiva(tenant,i,canon,s);
    return obrigacaoCapCompleta(tenant,i,canon,s,await ler('financeiroPagarOrigens',oid),primeira,series.get(oid));
   }
   throw erro();
  })),
  listarContasPagar:async(t,c,n,filtro,after='')=>{
   exigir(t===tenant&&c==='financeiroPagarOrigens'&&n<=17);
   const ls=await listar(c,after??'',n,filtro);
   const map=new Map(ls.map(x=>[x.id,origem(x.dados)]));
   for(const [i,o] of novas){
    if(i<=(after??'')||map.has(i)||filtro&&o.modelo.beneficiario!==filtro.beneficiario)continue;
    const canon=await ler(c,i);if(canon&&filtro&&canon.modelo.beneficiario!==filtro.beneficiario)continue;
    map.set(i,origem(canon,i));
   }
   return [...map].sort(([a],[b])=>a<b?-1:a>b?1:0).slice(0,n).map(([,d])=>d);
  }
 };
 const r=await operarContasPagar(tx,ident,p,{uidResponsavel,agora});
 exigir(marca(await estado())===marca(e));
 return r;
}
