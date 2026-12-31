import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {vazioCadastros,salvarCadastro,alternarCadastro,excluirCadastro,novoRascunho} from '../../../../apps/web/src/modules/financeiro/cadastros.model.mjs';
export const ROTA_CADASTROS='/v2/financeiro/cadastros';
export const SECOES=Object.keys(vazioCadastros());
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const falha=(status,msg)=>new FalhaPedido(status,msg,'cadastros_financeiros');
const validarId=x=>typeof x==='string'&&ID.test(x);
export function validarCadastros(p){
 if(!p||typeof p!=='object'||Array.isArray(p)||!validarId(p.estabelecimentoId)||!['listar','criar','editar','status','excluir'].includes(p.acao))throw falha(400,'Solicitação inválida.');
 const lista=p.acao==='listar',draft=['criar','editar'].includes(p.acao);
 const keys=['estabelecimentoId','acao',...(lista?[]:['secao','id','operacaoId','revisao',...(draft?['draft']:[])])];
 if(Object.keys(p).sort().join(',')!==keys.sort().join(','))throw falha(400,'Campos inválidos.');
 if(!lista&&(!SECOES.includes(p.secao)||!validarId(p.id)||!validarId(p.operacaoId)||!Number.isSafeInteger(p.revisao)||p.revisao<0))throw falha(400,'Registro inválido.');
 if(draft){const d=p.draft,modelo=novoRascunho(p.secao);if(!d||typeof d!=='object'||Array.isArray(d)||![Object.keys(modelo).sort().join(','),Object.keys(modelo).filter(k=>!['tipoPessoa','nomeFantasia'].includes(k)).sort().join(',')].includes(Object.keys(d).sort().join(','))||Object.entries(d).some(([k,v])=>k==='papeis'?(!Array.isArray(v)||v.length>5||v.some(x=>typeof x!=='string'||x.length>60)):(typeof v!=='string'||v.length>500)))throw falha(400,'Dados de cadastro inválidos.');}
 return p;
}
export async function operarCadastros(tx,identidade,entrada,{uidResponsavel,admissaoDireta=false}={}){
 const p=validarCadastros(entrada),t=p.estabelecimentoId,b=`estabelecimentos/${t}`;
 if(!validarId(identidade?.uid)||typeof identidade.email!=='string'||identidade.email.length>254||!/^[^\s/@]+@[^\s/@]+\.[^\s/@]+$/.test(identidade.email)||identidade.email!==identidade.email.toLowerCase())throw falha(403,'Acesso negado.');
 const [v,e,plano,c,infra]=await tx.ler([`acessosWeb/${identidade.uid}`,b,`planosWeb/${t}`,`convitesWeb/${identidade.email}`,'infraestrutura/pedidosContingencia']);
 const dono=identidade.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido({autenticacao:identidade,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const perms=permissoesDoVinculo(v,c),tem=a=>permissaoConcedida(perms,a);
 const col=v?.uid===identidade.uid&&v?.email===identidade.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano;
 const permissao=p.acao==='excluir'?'financeiro.cadastros.excluir':p.acao==='listar'?'financeiro.cadastros.consultar':'financeiro.cadastros.gerenciar';
 if(admissaoDireta){if(e?.situacao!=='ativo'||plano?.estabelecimentoId!==t||plano.plano!==e.plano||!['criar','editar','status'].includes(p.acao))throw falha(409,'Registro admitido inconsistente.');}
 else if(!dono&&!(col&&tem('financeiro.cadastros.consultar')&&tem(permissao)))throw falha(403,'Acesso negado.');
 if(p.acao!=='listar'&&infra?.ativa!==false)throw falha(409,'Alterações temporariamente indisponíveis. Tente novamente mais tarde.');
 const caminhos=SECOES.map(s=>`${b}/financeiroCadastros/${s}`),docs=await tx.ler(caminhos),base=vazioCadastros(),revisoes={};
 for(let i=0;i<SECOES.length;i++){const s=SECOES[i],d=docs[i];if(d&&(!Array.isArray(d.registros)||!Number.isSafeInteger(d.revisao)||d.revisao<1||d.estabelecimentoId!==t||d.secao!==s||d.esquema!==1||d.registros.some(r=>!validarId(r.id)||typeof r.jaUtilizado!=='boolean')||new Set(d.registros.map(r=>r.id)).size!==d.registros.length))throw falha(409,'Base de cadastros inconsistente.');base[s]=d?.registros??[];revisoes[s]=d?.revisao??0;}
 if(p.acao==='listar')return {base,revisoes};
 const auditoriaPath=`${b}/financeiroCadastrosAuditoria/${p.operacaoId}`;
 const [eventoExistente]=await tx.ler([auditoriaPath]);
 const intencao=JSON.stringify([p.acao,p.secao,p.id,p.revisao,p.draft??null]);
 if(eventoExistente){if(eventoExistente.atorUid!==identidade.uid||eventoExistente.intencao!==intencao)throw falha(409,'Identificador de operação em uso.');return {base,revisoes,repetida:true};}
 // A revisão lógica da contingência não inclui os vínculos marcados pelos
 // operadores canônicos anteriores. A sequência imutável foi conferida na recuperação.
 if(!admissaoDireta&&revisoes[p.secao]!==p.revisao)throw falha(409,'Cadastro atualizado por outro usuário. Atualize a consulta.');
 const anterior=base[p.secao].find(r=>r.id===p.id)??null;
 if((p.acao==='criar')===Boolean(anterior))throw falha(409,'Registro inexistente ou já cadastrado.');
 let nova;try{nova=p.acao==='excluir'?excluirCadastro(base,p.secao,p.id):p.acao==='status'?alternarCadastro(base,p.secao,p.id):salvarCadastro(base,p.secao,p.draft,p.id);}catch(err){throw falha(409,err.message);}
 const registros=nova[p.secao];
 if(registros.length>200||new TextEncoder().encode(JSON.stringify(registros)).length>500000)throw falha(409,'Limite da seção atingido. Solicite ampliação antes de cadastrar.');
 const doc={esquema:1,estabelecimentoId:t,secao:p.secao,revisao:revisoes[p.secao]+1,registros};
 const evento={estabelecimentoId:t,secao:p.secao,cadastroId:p.id,acao:p.acao,atorUid:identidade.uid,intencao,anterior,posterior:registros.find(r=>r.id===p.id)??null,revisao:doc.revisao};
 await tx.gravarCadastroFinanceiro(t,p.secao,doc,p.operacaoId,evento);
 return {base:nova,revisoes:{...revisoes,[p.secao]:doc.revisao}};
}
