import {FalhaPedido} from './operacao.mjs';
import {avaliarPermissaoPedido} from '../../../../apps/web/src/modules/pedidos/pedidos.model.mjs';
import {permissoesDoVinculo,permissaoConcedida} from '../../../../apps/web/src/modules/usuarios/permissoes.model.mjs';
import {normalizarEndereco,chaveEndereco,validarEndereco,validarLocalizacao,validarNome} from '../../../../apps/web/src/modules/configuracoes/configuracoes.model.mjs';
export const ROTA_CONFIGURACOES='/v2/configuracoes';
const ID=/^[A-Za-z0-9_-]{1,128}$/;
const falha=(s,m)=>new FalhaPedido(s,m,'configuracoes');
const texto=(n,max=120)=>typeof n==='string'?n.trim().slice(0,max):'';
export function validarConfiguracoes(p){
 const ks=p?.acao==='consultar'?['acao','estabelecimentoId']:p?.acao==='salvar'?['acao','estabelecimentoId','revisao','nome','endereco','localizacao']:null;
 if(!ks||!p||Object.keys(p).length!==ks.length||ks.some(k=>!Object.hasOwn(p,k))||typeof p.estabelecimentoId!=='string'||!ID.test(p.estabelecimentoId)||p.acao==='salvar'&&(!Number.isSafeInteger(p.revisao)||p.revisao<0||!validarNome(p.nome)||!validarEndereco(p.endereco)||!validarLocalizacao(p.localizacao)))throw falha(400,'Dados da loja inválidos.');
 return p;
}
export const cadastroOficial=e=>({nome:texto(e?.nomeFantasia||e?.razaoSocial),responsavel:texto(e?.responsavel),email:texto(e?.contatoEmail,254),plano:texto(e?.plano,20),endereco:normalizarEndereco(e?.endereco)});
export function dadosLojaValidos(d,t){return !!d&&d.esquema===1&&d.estabelecimentoId===t&&Number.isSafeInteger(d.revisao)&&d.revisao>0&&Number.isSafeInteger(d.revisaoOrigem)&&d.revisaoOrigem>0&&validarNome(d.nome)&&validarEndereco(d.endereco)&&validarLocalizacao(d.localizacao);}
export async function operarConfiguracoes(tx,identidade,entrada,{uidResponsavel,agora=Date.now()}){
 const p=validarConfiguracoes(entrada),t=p.estabelecimentoId,b='estabelecimentos/'+t,path=b+'/configuracoes/loja';
 if(!ID.test(identidade?.uid??'')||typeof identidade.email!=='string'||!/^\S+@[^\s/@]+\.[^\s/@]+$/.test(identidade.email)||identidade.email!==identidade.email.toLowerCase())throw falha(403,'Acesso negado.');
 const [v,e,plano,c,infra]=await tx.ler(['acessosWeb/'+identidade.uid,b,'planosWeb/'+t,'convitesWeb/'+identidade.email,'infraestrutura/pedidosContingencia']);
 const dono=identidade.uid===uidResponsavel&&v?.gestaoWeb!==true&&v?.revogado!==true&&avaliarPermissaoPedido({autenticacao:identidade,vinculo:v,estabelecimento:e,plano},t,'consultar').permitido;
 const col=v?.uid===identidade.uid&&v?.email===identidade.email&&v?.estabelecimentoId===t&&v?.revogado!==true&&e?.situacao==='ativo'&&['essencial','plus','pro'].includes(e.plano)&&plano?.estabelecimentoId===t&&plano?.plano===e.plano;
 const perms=permissoesDoVinculo(v,c),tem=a=>dono||Boolean(col&&permissaoConcedida(perms,'configuracoes.dados.'+a));
 if(!tem('consultar')||p.acao==='salvar'&&!tem('editar'))throw falha(403,'Acesso negado.');
 const [ant]=await tx.ler([path]);
 if(ant&&!dadosLojaValidos(ant,t))throw falha(409,'Cadastro operacional inconsistente.');
 const oficial=cadastroOficial(e),projetar=d=>({oficial,dados:d?{nome:d.nome,endereco:d.endereco,localizacao:d.localizacao,revisao:d.revisao,revisaoOrigem:d.revisaoOrigem}:null,podeEditar:tem('editar')&&infra?.ativa===false});
 if(p.acao==='consultar')return projetar(ant);
 if(infra?.ativa!==false)throw falha(409,'Alterações temporariamente indisponíveis. Tente novamente mais tarde.');
 if(p.revisao!==(ant?.revisao??0))throw falha(409,'Cadastro alterado. Atualize a página antes de salvar.');
 const mesmaOrigem=ant&&chaveEndereco(ant.endereco)===chaveEndereco(p.endereco)&&(ant.localizacao===null&&p.localizacao===null||ant.localizacao&&p.localizacao&&['lat','lon','label'].every(k=>ant.localizacao[k]===p.localizacao[k]));
 const novo={esquema:1,estabelecimentoId:t,revisao:p.revisao+1,revisaoOrigem:mesmaOrigem?ant.revisaoOrigem:(ant?.revisaoOrigem??0)+1,nome:p.nome,endereco:p.endereco,localizacao:p.localizacao,atualizadoPorUid:identidade.uid,atualizadoEm:agora};
 await tx.gravarConfiguracoesLoja(t,novo);
 return projetar(novo);
}
