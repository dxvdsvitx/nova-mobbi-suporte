import {PERMISSOES_CONFIGURACOES} from '../configuracoes/configuracoes.model.mjs';
import {PERMISSOES_DELIVERY_PREVISTAS} from '../delivery/delivery.model.mjs';
export {PERMISSOES_DELIVERY_PREVISTAS as CATALOGO_DELIVERY_PREVISTO} from '../delivery/delivery.model.mjs';
import {PERMISSAO_VISAO_GERAL_PREVISTA} from '../financeiro/visao-geral.model.mjs';
export {PERMISSAO_VISAO_GERAL_PREVISTA} from '../financeiro/visao-geral.model.mjs';
import {PERMISSOES_CONCILIACAO_PREVISTAS} from '../financeiro/conciliacao-financeira.model.mjs';
export {PERMISSOES_CONCILIACAO_PREVISTAS as CATALOGO_CONCILIACAO_PREVISTO} from '../financeiro/conciliacao-financeira.model.mjs';
import {PERMISSOES_MOVIMENTACOES_PREVISTAS} from '../financeiro/contas-movimentacoes.model.mjs';
export {PERMISSOES_MOVIMENTACOES_PREVISTAS as CATALOGO_MOVIMENTACOES_PREVISTO} from '../financeiro/contas-movimentacoes.model.mjs';
import {PERMISSOES_PAGAR} from '../financeiro/contas-pagar.model.mjs';
/** Fundação: catálogo de UX, ainda NÃO usado para autorizar operações reais. */
export const USUARIOS_HOME='/web/usuarios.html';
export const podeGerenciarUsuarios=papel=>papel==='responsavel';
export const CATALOGO=Object.freeze([
  {id:'inicio',label:'Início e caixa',acoes:[['inicio.acessar','Acessar Início'],['caixa.abrir','Abrir caixa'],['caixa.fechar','Fechar caixa']]},
  {id:'pedidos',label:'Gestão de pedidos',acoes:[['pedidos.consultar','Acompanhar pedidos'],['pedidos.registrar','Registrar pedidos'],['pedidos.frete-avulso','Definir frete avulso'],['pedidos.valores','Visualizar valores'],['pedidos.aceitar','Aceitar pedidos'],['pedidos.finalizar','Finalizar preparo'],['pedidos.cancelar','Cancelar pedidos'],['pedidos.imprimir','Imprimir comandas'],['pedidos.cobrar','Cobrar pedidos']]},
  {id:'financeiro',label:'Financeiro',acoes:[['financeiro.acessar','Acessar Financeiro'],['financeiro.consultar','Consultar contas a receber'],['financeiro.lancar','Adicionar lançamentos'],['financeiro.receber','Confirmar recebimentos'],['financeiro.estornar','Confirmar estornos'],['financeiro.cancelar-solicitacao-estorno','Cancelar solicitação de estorno'],['financeiro.cadastros.consultar','Consultar cadastros financeiros'],['financeiro.cadastros.gerenciar','Cadastrar, editar e alterar situação'],['financeiro.cadastros.excluir','Excluir cadastros sem vínculos'],...PERMISSOES_PAGAR,...PERMISSOES_MOVIMENTACOES_PREVISTAS,...PERMISSOES_CONCILIACAO_PREVISTAS,PERMISSAO_VISAO_GERAL_PREVISTA]},
  {id:'delivery',label:'Delivery',acoes:PERMISSOES_DELIVERY_PREVISTAS},
  {id:'configuracoes',label:'Configurações',acoes:PERMISSOES_CONFIGURACOES},
  {id:'cardapio',label:'Cardápio',acoes:[['cardapio.consultar','Consultar cardápio'],['cardapio.editar','Cadastrar e editar itens'],['cardapio.disponibilidade','Gerenciar disponibilidade'],['cardapio.categorias','Gerenciar categorias'],['cardapio.excluir','Excluir itens e categorias']]}
]);
export const PERFIS=Object.freeze({atendimento:['inicio.acessar','pedidos.consultar','pedidos.registrar','pedidos.valores','pedidos.cancelar','pedidos.imprimir','cardapio.consultar'],cozinha:['pedidos.consultar','pedidos.aceitar','pedidos.finalizar','pedidos.imprimir'],personalizado:[]});
export const STATUS=Object.freeze({ativo:'Ativo',pendente:'Primeiro acesso',bloqueado:'Bloqueado',revogado:'Revogado'});
const normalizar=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase().trim();
export function filtrarUsuarios(usuarios,busca='',situacao='todos'){
  const b=normalizar(busca);return usuarios.filter(u=>(situacao==='todos'||u.situacao===situacao)&&normalizar(`${u.nome} ${u.email} ${u.funcao}`).includes(b));
}
/** Convenção de UX proposta: bloqueados mantêm vaga; revogados não. */
export function ocupacao(usuarios,limite){
  const emails=new Set(usuarios.filter(u=>u.papel==='colaborador'&&u.situacao!=='revogado').map(u=>normalizar(u.email)));
  const usado=emails.size;return {usado,limite,livre:Math.max(0,limite-usado)};
}
export function validarNovoUsuario(usuarios,dados,limite){
  if(!ocupacao(usuarios,limite).livre)return 'Limite de colaboradores atingido.';
  if(dados.nome.trim().length<2||dados.nome.trim().length>80)return 'Informe um nome de 2 a 80 caracteres.';
  if(typeof dados.funcao==='string'&&dados.funcao.trim().length>60)return 'Informe uma função de até 60 caracteres.';
  if(dados.email.length>160||!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(dados.email.trim()))return 'Informe um e-mail válido.';
  if(usuarios.some(u=>normalizar(u.email)===normalizar(dados.email)))return 'Este e-mail já consta na lista.';
  return '';
}
export function criarPrevia(){
  return [
    {id:'demo-1',nome:'Ana Ribeiro',email:'ana@example.invalid',papel:'responsavel',funcao:'Responsável principal',situacao:'ativo',permissoes:[]},
    {id:'demo-2',nome:'Carlos Silva',email:'carlos@example.invalid',papel:'colaborador',funcao:'Atendimento',situacao:'ativo',permissoes:[...PERFIS.atendimento]},
    {id:'demo-3',nome:'Maria Ferreira',email:'maria@example.invalid',papel:'colaborador',funcao:'Cozinha',situacao:'ativo',permissoes:[...PERFIS.cozinha]},
    {id:'demo-4',nome:'João Lima',email:'joao@example.invalid',papel:'colaborador',funcao:'Atendimento',situacao:'pendente',permissoes:[...PERFIS.atendimento]},
    {id:'demo-5',nome:'Beatriz Souza',email:'beatriz@example.invalid',papel:'colaborador',funcao:'Atendimento',situacao:'bloqueado',permissoes:[...PERFIS.atendimento]}
  ];
}
