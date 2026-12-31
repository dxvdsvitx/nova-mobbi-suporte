import {estadoFilasNovo} from './filasSincronizadas.model.mjs';
export const RETENCAO_FILA_MS=300_000;
/** Instância exclusiva de um escopo autenticado, criada pelo provider da sessão.
 * Lazy: nenhum I/O antes do primeiro consumidor. Um único prazo de descarte,
 * nunca polling. O cache não é persistido nem compartilhado entre sessões. */
export function criarRepositorioFilas({criarControle,autorizado=()=>true,agendar=(fn,ms)=>setTimeout(fn,ms),cancelar=id=>clearTimeout(id),agora=()=>Date.now()}){
 const vazio=estadoFilasNovo();
 let filas=vazio,controle=null,geracao=0,espera=null,prazo=0,versaoEspera=0;
 const assinantes=new Set();
 function emitir(){for(const fn of [...assinantes])fn();}
 function cancelarEspera(){versaoEspera++;if(espera!==null)cancelar(espera);espera=null;prazo=0;}
 function descartar(){cancelarEspera();geracao++;const anterior=controle;controle=null;filas=vazio;anterior?.parar();}
 function iniciar(){
  if(controle||!autorizado()||!assinantes.size)return;
  const g=++geracao;
  const novo=criarControle(proximo=>{if(g!==geracao)return;if(!autorizado()){descartar();emitir();return;}filas=proximo;emitir();});
  if(g!==geracao||!autorizado()){novo.parar();return;}controle=novo;
 }
 function assinar(fn){
  if(!autorizado())return ()=>{};
  // Também verifica o prazo se o navegador retardou o timer em segundo plano.
  if(espera!==null&&agora()>=prazo)descartar();else cancelarEspera();
  // Cada consumidor tem sua própria inscrição, mesmo se compartilhar callback.
  const inscrito=()=>fn();assinantes.add(inscrito);iniciar();
  return ()=>{
   if(!assinantes.delete(inscrito)||assinantes.size)return;
   if(!controle||!autorizado()){descartar();return;}
   prazo=agora()+RETENCAO_FILA_MS;
   const g=geracao,v=++versaoEspera;
   espera=agendar(()=>{if(g===geracao&&v===versaoEspera&&!assinantes.size)descartar();},RETENCAO_FILA_MS);
  };
 }
 function obter(){return autorizado()&&(espera===null||agora()<prazo)?filas:vazio;}
 async function carregarMais(situacao,encontrar){if(assinantes.size&&autorizado())await controle?.carregarMais(situacao,encontrar);}
 function reconsultar(){if(!assinantes.size||!autorizado())return;descartar();emitir();iniciar();}
 // Chamado na desmontagem/troca de escopo, sem aguardar o prazo de inatividade.
 function limpar(){assinantes.clear();descartar();}
 return {assinar,obter,carregarMais,reconsultar,limpar};
}
