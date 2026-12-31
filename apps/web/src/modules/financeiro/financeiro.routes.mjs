import {FINANCEIRO_HOME} from './recebimentos.model.mjs';
export const FINANCEIRO_VISAO_GERAL='/web/financeiro/visao-geral.html';
export const FINANCEIRO_CONTAS_RECEBER='/web/financeiro/contas-a-receber.html';
export const FINANCEIRO_CLIENTE='/web/financeiro/contas-a-receber/cliente.html';
export function rotaClienteCar(clienteId){return FINANCEIRO_CLIENTE+'?'+new URLSearchParams({cliente:clienteId}).toString();}
export function clienteCarDaBusca(busca){const ids=new URLSearchParams(busca).getAll('cliente');return ids.length===1&&/^[A-Za-z0-9_-]{1,128}$/.test(ids[0])?ids[0]:'';}
export const FINANCEIRO_RECEBIMENTOS_LEGADO='/web/financeiro/recebimentos.html';
// Compatibilidade do identificador interno, sem alterar a API financeira.
export const FINANCEIRO_RECEBIMENTOS=FINANCEIRO_CONTAS_RECEBER;
export const FINANCEIRO_CONTAS_PAGAR='/web/financeiro/contas-a-pagar.html';
export const FINANCEIRO_BENEFICIARIO='/web/financeiro/contas-a-pagar/beneficiario.html';
export const FINANCEIRO_SERIE='/web/financeiro/contas-a-pagar/recorrencia.html';
export const FINANCEIRO_NOVA_COMPRA='/web/financeiro/contas-a-pagar/nova-compra.html';
export const FINANCEIRO_NOVA_DESPESA='/web/financeiro/contas-a-pagar/nova-despesa.html';
export const FINANCEIRO_CONTAS_MOVIMENTACOES='/web/financeiro/contas-e-movimentacoes.html';
export const FINANCEIRO_EXTRATO='/web/financeiro/contas-e-movimentacoes/extrato.html';
export function rotaExtrato(contaId){return FINANCEIRO_EXTRATO+'?'+new URLSearchParams({conta:contaId}).toString();}
export function contaExtratoDaBusca(busca){const ids=new URLSearchParams(busca).getAll('conta');return ids.length===1?ids[0]:'';}
export const FINANCEIRO_CONCILIACAO='/web/financeiro/conciliacao-financeira.html';
export const FINANCEIRO_CADASTROS='/web/financeiro/cadastros.html';
export const SECOES_CADASTROS=['fornecedores','pessoas','categorias','contas','formas-de-pagamento'];
export function rotaCadastro(secao){return FINANCEIRO_CADASTROS.replace('.html','/'+secao+'.html');}
export function secaoCadastro(rota){return rota==='cadastros'?'fornecedores':SECOES_CADASTROS.find(s=>rota==='cadastros-'+s)||null;}
/** Somente rotas exatas. A URL não concede acesso. */
export function resolverRotaFinanceiroWeb(path){
 if(path===FINANCEIRO_HOME)return 'central';
 if(path===FINANCEIRO_VISAO_GERAL)return 'visao-geral';
 if(path===FINANCEIRO_CONTAS_RECEBER||path===FINANCEIRO_RECEBIMENTOS_LEGADO)return 'recebimentos';
 if(path===FINANCEIRO_CLIENTE)return 'cliente-car';
 if(path===FINANCEIRO_BENEFICIARIO)return 'beneficiario';
 if(path===FINANCEIRO_SERIE)return 'recorrencia';
 if(path===FINANCEIRO_NOVA_COMPRA)return 'nova-compra';
 if(path===FINANCEIRO_NOVA_DESPESA)return 'nova-despesa';
 if(path===FINANCEIRO_CONTAS_PAGAR)return 'contas-a-pagar';
 if(path===FINANCEIRO_EXTRATO)return 'extrato';
 if(path===FINANCEIRO_CONTAS_MOVIMENTACOES)return 'contas-e-movimentacoes';
 if(path===FINANCEIRO_CONCILIACAO)return 'conciliacao-financeira';
 if(path===FINANCEIRO_CADASTROS)return 'cadastros';
 for(const s of SECOES_CADASTROS)if(path===rotaCadastro(s))return 'cadastros-'+s;
 return null;
}
export function rotaFinanceiroPermitida(rota,{consultar,compras,cadastros,lancarCompra,lancarDespesa,recebimentos=true,movimentacoes=false,clientesCar=false,conciliacao=false,visaoGeral=false}){
 return consultar===true&&(rota==='central'||rota==='visao-geral'&&visaoGeral===true||rota==='conciliacao-financeira'&&conciliacao===true||(rota==='contas-e-movimentacoes'||rota==='extrato')&&movimentacoes===true||(rota==='recebimentos'||rota==='cliente-car'&&clientesCar===true)&&recebimentos===true||(compras===true&&(rota==='contas-a-pagar'||rota==='recorrencia'||rota==='beneficiario'||rota==='nova-compra'&&lancarCompra===true||rota==='nova-despesa'&&lancarDespesa===true))||(secaoCadastro(rota)!==null&&cadastros===true));
}

/** Central: URL apenas quando a seção existe e o acesso foi concedido. */
export function entradasFinanceiro(comprasVisiveis,cadastrosVisiveis=false,movimentacoesVisiveis=false,conciliacaoVisivel=false,visaoGeralVisivel=false){
 return [
  {id:'visao-geral',titulo:'Visão geral',descricao:'Acompanhe receitas, despesas, resultados e alertas.',href:visaoGeralVisivel===true?FINANCEIRO_VISAO_GERAL:null,bloqueio:visaoGeralVisivel===true?null:'Em breve'},
  {id:'contas-a-receber',titulo:'Contas a receber',descricao:'Acompanhe cobranças, recebimentos e estornos.',href:FINANCEIRO_CONTAS_RECEBER,bloqueio:null},
  {id:'contas-a-pagar',titulo:'Contas a pagar',descricao:'Gerencie compras, despesas e compromissos financeiros.',href:comprasVisiveis===true?FINANCEIRO_CONTAS_PAGAR:null,bloqueio:comprasVisiveis===true?null:'Acesso indisponível'},
  {id:'contas-e-movimentacoes',titulo:'Contas e movimentações',descricao:'Consulte contas financeiras, saldos e extratos.',href:movimentacoesVisiveis===true?FINANCEIRO_CONTAS_MOVIMENTACOES:null,bloqueio:movimentacoesVisiveis===true?null:'Em breve'},
  {id:'conciliacao-financeira',titulo:'Conciliação financeira',descricao:'Confira movimentações e divergências financeiras.',href:conciliacaoVisivel===true?FINANCEIRO_CONCILIACAO:null,bloqueio:conciliacaoVisivel===true?null:'Em breve'},
  {id:'cadastros',titulo:'Cadastros',descricao:'Gerencie fornecedores, categorias, contas e formas de pagamento.',href:cadastrosVisiveis===true?FINANCEIRO_CADASTROS:null,bloqueio:cadastrosVisiveis===true?null:'Em breve'}
 ];
}

/** Navegação lateral contextual; detalhes herdam a seção-mãe, nunca viram itens do menu. */
export function menuFinanceiro(rota,{consultar,recebimentos,compras,cadastros,responsavel=false,movimentacoes=false,conciliacao=false,visaoGeral=false}){
 if(!consultar||!rota)return undefined;
 const icons={'visao-geral':'chart-pie','contas-a-receber':'hand-coins','contas-a-pagar':'calendar-clock','contas-e-movimentacoes':'wallet','conciliacao-financeira':'arrow-left-right','cadastros':'folder'};
 const items=entradasFinanceiro(compras,cadastros,movimentacoes,conciliacao,visaoGeral).map(e=>{
  const href=e.id==='contas-a-receber'&&!recebimentos?null:e.href;
  return {id:e.id,label:e.titulo,href,icon:icons[e.id],blockedReason:href?null:e.id==='contas-a-receber'?'Acesso indisponível':e.bloqueio};
 }).filter(e=>responsavel||e.href!==null);
 const activeHref=(rota==='visao-geral'||rota==='central'&&visaoGeral)?FINANCEIRO_VISAO_GERAL:rota==='conciliacao-financeira'?FINANCEIRO_CONCILIACAO:(rota==='contas-e-movimentacoes'||rota==='extrato')?FINANCEIRO_CONTAS_MOVIMENTACOES:(rota==='recebimentos'||rota==='cliente-car')?FINANCEIRO_CONTAS_RECEBER:secaoCadastro(rota)?FINANCEIRO_CADASTROS:['contas-a-pagar','recorrencia','beneficiario','nova-compra','nova-despesa'].includes(rota)?FINANCEIRO_CONTAS_PAGAR:undefined;
 return {rootHref:FINANCEIRO_HOME,title:'Financeiro',icon:'circle-dollar-sign',routeKey:rota,activeHref:items.some(e=>e.href&&e.href===activeHref)?activeHref:undefined,items};
}
