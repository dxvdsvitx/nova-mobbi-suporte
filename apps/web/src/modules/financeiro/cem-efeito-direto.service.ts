import {marcadoresEfeito,deltaPedidosRecebimento} from './vg-atencao.model.mjs';
import {VG_COLECAO,VG_CAMPOS,deltaVg} from './visao-geral-direta.model.mjs';
import {doc,increment,type Transaction} from 'firebase/firestore';
import {getWebFirestore} from '../../services/firebase-firestore';
import {efeitoFinanceiroDireto} from './cem-direto.model.mjs';
const ref=(t:string,c:string,i:string)=>doc(getWebFirestore(),'estabelecimentos',t,c,i);
/** O perfil CAR/CAP/caixa não lê saldo: o incremento é validado pelas Rules. */
export async function gravarEfeitoDireto(tx:Transaction,t:string,z:any,contexto:Record<string,any>){
 if(contexto.config?.esquema!==1)return;
 const e=efeitoFinanceiroDireto(z,contexto);
 tx.set(ref(t,'financeiroContingenciaCemEfeitos',e.intencaoId),e);
 if(contexto.config.vgAtencao===true){
  const b=['estabelecimentos',t,VG_COLECAO,String(contexto.config.visaoVersao)];
  for(const x of await marcadoresEfeito(z,e))tx.set(doc(getWebFirestore(),b.join('/')+'/'+x.colecao+'/'+x.id),x.dados);
  const delta=deltaPedidosRecebimento(z);
  if(delta)tx.update(doc(getWebFirestore(),b.join('/')+'/resumos/pedidos'),{valor:increment(delta.valor),qtd:increment(delta.qtd),origem:'diario',revisao:e.ordem});
 }
 if(contexto.config.visaoVersao!==undefined){
  if(contexto.config.visaoVersao!==z.intent.versaoPolitica)throw Error('Dados financeiros temporariamente indisponíveis.');
  const v=deltaVg(z,e,contexto);
  if(v)tx.set(doc(getWebFirestore(),'estabelecimentos',t,VG_COLECAO,String(contexto.config.visaoVersao),'dias',v.data),{esquema:1,data:v.data,ordem:e.ordem,intencaoId:e.intencaoId,...Object.fromEntries(VG_CAMPOS.map(k=>[k,increment(v[k])]))},{merge:true});
 }

 for(const q of e.movimento?.entradas??[])tx.update(ref(t,'financeiroContingenciaCemSaldos',q.contaId),{saldoCentavos:increment(q.centavos),ordem:e.ordem,ultimaIntencaoId:e.intencaoId});
 if(z.intent.modulo==='cem'&&z.intent.acao==='estornar'){
  const k=e.movimento.estornoDe;tx.set(ref(t,'financeiroContingenciaCemEstornos',k),{esquema:1,estabelecimentoId:t,movimentoId:k,intencaoId:e.intencaoId,ordem:e.ordem});
 }
}
