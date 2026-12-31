/** Leitura CAR de pedidos, limitada a projeções financeiras e repasses.
 * Nunca lê o documento bruto do pedido ou os saldos das contas. */
import {pagamentoEfetivoDireto} from './recebimento-direto.model.mjs';
import {planoEfetivoRepasse,COLECAO_REPASSES_DIRETOS} from './car-repasses-direto.model.mjs';
import {ABAS_RECEBIMENTOS} from './recebimentos.model.mjs';
import {dataPedidoMs} from '../pedidos/pedidosFila.model.mjs';
import {inicioDiaUtc} from './periodo.model.mjs';
const erro=()=>Error('Dados dos pedidos temporariamente indisponíveis. Atualize a consulta.');
const exigir=x=>{if(!x)throw erro();};
const pago='financeiroContingenciaPagamentos',pedidos='pedidosOperacionaisValores';
const id=x=>typeof x==='string'&&/^p_[a-f0-9]{48}$/.test(x);
const rev=e=>e.versao+e.ordem+e.carRev;
const marca=e=>JSON.stringify([e.ativa,e.config,e.versao,e.ordem,e.carRev,e.caixa,e.transicao]);
export async function consultarPedidosCarDireto({tenant,entrada,ler,listarPedidos,estado}){
 const antes=await estado();exigir(antes.ativa===true&&antes.config===2&&antes.caixa&&['aberto','fechado'].includes(antes.caixa.situacao)&&Number.isSafeInteger(rev(antes))&&entrada.revisaoConsulta===rev(antes));
 const condicoes=await ler('financeiroContingenciaCarConfig','condicoesPedidos');exigir(condicoes?.esquema===1&&condicoes.estabelecimentoId===tenant);
 const [pagos,finalizados,sombras]=await Promise.all([listarPedidos('pagos',antes.caixa),listarPedidos('finalizados',antes.caixa),listarPedidos('sombras',antes.caixa)]);
 const ids=new Map(),sh=new Map();
 for(const x of [...pagos,...finalizados]){exigir(id(x.id));ids.set(x.id,x.dados);}
 for(const x of sombras){exigir(id(x.id));sh.set(x.id,x.dados);if(!ids.has(x.id))ids.set(x.id,null);}
 exigir(ids.size<=1000);
 const itens=[];
 const rows=[...ids];
 for(let i=0;i<rows.length;i+=16){
  const lote=await Promise.all(rows.slice(i,i+16).map(async([pid,doc])=>{
   const f=doc??await ler(pedidos,pid);exigir(f);
   const s=sh.get(pid)??null;
   const {pedido:r,pg}=pagamentoEfetivoDireto(tenant,pid,f,s);
   const aba=Object.keys(ABAS_RECEBIMENTOS).find(a=>[ABAS_RECEBIMENTOS[a].situacao].flat().includes(r.situacao)&&pg.situacao===ABAS_RECEBIMENTOS[a].pagamento);
   if(!aba||aba==='pendentes'&&antes.caixa.situacao==='aberto'&&antes.caixa.sessaoId===r.caixaSessaoId)return null;
   if(aba==='pendentes')return {...r,estado:aba,financeiroDataMs:dataPedidoMs(f.criadoEm),nomeClientePrevia:''};
   const [canon,shadow]=await Promise.all([ler('financeiroCarPedidos',pid),ler(COLECAO_REPASSES_DIRETOS,pid)]);
   const repasses=planoEfetivoRepasse({tenant,pid,fonte:f,pagamento:s,canon,shadow,condicoes});
   const data=aba==='estornados'?s?.estornadoEm:s?.recebidoEm;
   const financeiroDataMs=data?dataPedidoMs(data):dataPedidoMs(inicioDiaUtc(canon?.data,'America/Rio_Branco'));
   exigir(repasses&&Number.isFinite(financeiroDataMs));
   return {...r,estado:aba,financeiroDataMs,nomeClientePrevia:'',repasses};
  }));
  itens.push(...lote.filter(Boolean));
 }
 exigir(marca(await estado())===marca(antes));
 return {itens,revisaoConsulta:rev(antes)};
}
