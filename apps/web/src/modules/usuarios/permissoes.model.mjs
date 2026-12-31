import {CATALOGO} from './usuarios.model.mjs';
const ids=new Set(CATALOGO.flatMap(g=>g.acoes.map(([id])=>id)));
export function permissoesDoVinculo(v,c){
  if(!v||!c||v.ativo!==true||v.papel!=='colaborador'||v.gestaoWeb!==true||c.gestaoWeb!==true||c.papel!=='colaborador'||c.situacao!=='aceito'||c.email!==v.email||c.estabelecimentoId!==v.estabelecimentoId||c.aceitoPorUid!==v.uid||!Array.isArray(c.permissoesPropostas)||c.permissoesPropostas.some(p=>!ids.has(p))||new Set(c.permissoesPropostas).size!==c.permissoesPropostas.length)return null;
  return [...c.permissoesPropostas];
}
const modulos=[{permissao:'inicio.acessar',label:'Início',href:'/web/inicio.html',icon:'home'},{permissao:'pedidos.consultar',label:'Gestão de pedidos',href:'/web/pedidos.html',icon:'receipt'},{permissao:'financeiro.consultar',label:'Financeiro',href:'/web/financeiro.html',icon:'receipt'},{permissao:'cardapio.consultar',label:'Cardápio',href:'/web/cardapio.html',icon:'store'},{permissao:'delivery.acessar',label:'Delivery',href:'/web/delivery.html',icon:'bike'},{permissao:'configuracoes.acessar',label:'Configurações',href:'/web/configuracoes.html',icon:'settings'}];
export function modulosAutorizados(permissoes){return modulos.flatMap(m=>m.permissao==='financeiro.consultar'&&permissaoConcedida(permissoes,'financeiro.acessar')?[{...m,permissao:'financeiro.acessar'}]:permissaoConcedida(permissoes,m.permissao)?[m]:[]);}

// A concessão de uma ação nunca implica acesso ao módulo, nem sua homologação.
const moduloDaAcao=new Map(CATALOGO.flatMap(g=>g.acoes.map(([id])=>[id,g.id])));
const acessoModulo={configuracoes:'configuracoes.acessar',delivery:'delivery.acessar',inicio:'inicio.acessar',pedidos:'pedidos.consultar',cardapio:'cardapio.consultar',financeiro:'financeiro.consultar'};
// A UX de seleção de módulos usa a mesma chave de acesso da autorização efetiva.
export function permissaoBasicaModulo(modulo,independente=false){
  if(modulo==='financeiro'&&independente)return 'financeiro.acessar';
  const acesso=Object.hasOwn(acessoModulo,modulo)?acessoModulo[modulo]:null;
  return CATALOGO.find(g=>g.id===modulo)?.acoes.some(([id])=>id===acesso)?acesso:null;
}
export function selecionarModulo(permissoes,modulo,habilitar,independente=false){
  const grupo=CATALOGO.find(g=>g.id===modulo),acesso=permissaoBasicaModulo(modulo,independente);
  if(habilitar&&modulo==='financeiro'&&independente&&permissoes.includes('financeiro.consultar'))return [...new Set([...permissoes,'financeiro.acessar'])];
  if(!grupo||!acesso)return [...permissoes];
  if(habilitar&&permissoes.includes(acesso))return [...permissoes];
  // Ao reabilitar, não restaurar ações antigas nem permissões órfãs.
  const acoes=new Set(grupo.acoes.map(([id])=>id));
  const restantes=permissoes.filter(id=>!acoes.has(id));
  return habilitar?[...restantes,acesso]:restantes;
}
export function selecionarAcaoModulo(permissoes,modulo,acao,habilitar,independente=false){
  const acesso=permissaoBasicaModulo(modulo,independente);
  if(modulo==='financeiro'&&independente&&permissoes.includes('financeiro.consultar')&&!permissoes.includes('financeiro.acessar'))permissoes=[...permissoes,'financeiro.acessar'];
  if(acao==='financeiro.acessar'&&!independente)return [...permissoes];
  if(modulo==='financeiro'&&independente&&acao==='financeiro.consultar'&&!habilitar)return permissoes.filter(id=>!['financeiro.consultar','financeiro.lancar','financeiro.receber','financeiro.estornar','financeiro.cancelar-solicitacao-estorno'].includes(id));
  if(modulo==='financeiro'&&independente&&['financeiro.lancar','financeiro.receber','financeiro.estornar','financeiro.cancelar-solicitacao-estorno'].includes(acao)&&habilitar&&!permissoes.includes('financeiro.consultar'))return [...permissoes];
  if(!acesso||!permissoes.includes(acesso)||acao===acesso||moduloDaAcao.get(acao)!==modulo)return [...permissoes];
  if((acao.startsWith('delivery.')||acao.startsWith('configuracoes.'))&&!acao.endsWith('.acessar')){
    const secao=acao.split('.').slice(0,2).join('.'),consulta=secao+'.consultar';
    if(acao===consulta&&!habilitar)return permissoes.filter(id=>!id.startsWith(secao+'.'));
    if(acao!==consulta&&habilitar&&!permissoes.includes(consulta))return [...permissoes];
  }
  if(acao==='pedidos.registrar'&&!habilitar)return permissoes.filter(id=>!['pedidos.registrar','pedidos.frete-avulso'].includes(id));
  if(acao==='pedidos.frete-avulso'&&habilitar&&!permissoes.includes('pedidos.registrar'))return [...permissoes];
  if(acao==='financeiro.cadastros.consultar'&&!habilitar)return permissoes.filter(id=>!id.startsWith('financeiro.cadastros.'));
  if(acao.startsWith('financeiro.cadastros.')&&acao!=='financeiro.cadastros.consultar'&&habilitar&&!permissoes.includes('financeiro.cadastros.consultar'))return [...permissoes];
  if(acao==='financeiro.conciliacao.consultar'&&!habilitar)return permissoes.filter(id=>!id.startsWith('financeiro.conciliacao.'));
  if(acao.startsWith('financeiro.conciliacao.')&&acao!=='financeiro.conciliacao.consultar'&&habilitar&&!permissoes.includes('financeiro.conciliacao.consultar'))return [...permissoes];
  if(acao.startsWith('financeiro.movimentacoes.')&&acao!=='financeiro.movimentacoes.consultar'&&!permissoes.includes('financeiro.movimentacoes.consultar'))return [...permissoes];
  if(acao==='financeiro.movimentacoes.consultar'&&!habilitar)return permissoes.filter(id=>!id.startsWith('financeiro.movimentacoes.'));
  if(acao.startsWith('financeiro.pagar.')&&acao!=='financeiro.pagar.consultar'&&!permissoes.includes('financeiro.pagar.consultar'))return [...permissoes];
  if(acao==='financeiro.pagar.consultar'&&!habilitar)return permissoes.filter(id=>!id.startsWith('financeiro.pagar.'));
  return habilitar?[...new Set([...permissoes,acao])]:permissoes.filter(id=>id!==acao);
}

// Registro explícito de ações operacionais efetivamente homologadas. Nenhuma nesta etapa.
const operacoesHomologadas=new Set();
// 3CD: apenas piloto com portão explícito; demais operações continuam fechadas.
const operacoesPiloto3CD=new Set(['pedidos.aceitar','pedidos.finalizar','pedidos.cancelar']);
export function permissaoConcedida(permissoes,acao){
  const modulo=moduloDaAcao.get(acao);
  if(!modulo||!Array.isArray(permissoes)||!permissoes.includes(acao))return false;
  if(acao==='pedidos.frete-avulso')return permissoes.includes('pedidos.consultar')&&permissoes.includes('pedidos.registrar');
  if(modulo==='configuracoes')return permissoes.includes('configuracoes.acessar')&&(acao==='configuracoes.acessar'||permissoes.includes('configuracoes.dados.consultar'));
  if(modulo==='delivery')return permissoes.includes('delivery.acessar')&&(acao==='delivery.acessar'||permissoes.includes(acao.split('.').slice(0,2).join('.')+'.consultar'));
  if(modulo==='financeiro'){
    const base=permissoes.includes('financeiro.acessar')||permissoes.includes('financeiro.consultar');
    if(!base)return false;
    if(acao==='financeiro.visao-geral.consultar')return true;
    if(acao.startsWith('financeiro.conciliacao.'))return permissoes.includes('financeiro.conciliacao.consultar');
    if(acao.startsWith('financeiro.movimentacoes.'))return permissoes.includes('financeiro.movimentacoes.consultar');
    if(acao.startsWith('financeiro.pagar.'))return permissoes.includes('financeiro.pagar.consultar');
    if(acao.startsWith('financeiro.cadastros.'))return permissoes.includes('financeiro.cadastros.consultar');
    if(acao==='financeiro.acessar')return true;
    return permissoes.includes('financeiro.consultar');
  }
  return permissoes.includes(acessoModulo[modulo]);
}
export function avaliarAcaoColaborador(vinculo,convite,acao,piloto3CD=false){
  const p=permissoesDoVinculo(vinculo,convite);
  if(!p)return {permitido:false,motivo:'vinculo_invalido'};
  if(!permissaoConcedida(p,acao))return {permitido:false,motivo:'sem_permissao'};
  if(!operacoesHomologadas.has(acao)&&!(piloto3CD===true&&operacoesPiloto3CD.has(acao)))return {permitido:false,motivo:'operacao_nao_homologada'};
  return {permitido:true,motivo:null};
}
