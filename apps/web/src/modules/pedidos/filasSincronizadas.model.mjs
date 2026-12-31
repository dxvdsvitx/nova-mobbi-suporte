import {totalFilaConfirmado} from './contadoresFila.model.mjs';
import {PEDIDOS_FILA_SITUACOES} from './pedidosFila.model.mjs';
export const estadoFilaNovo=()=>({pedidos:[],carregando:true,erro:'',mais:false,carregandoMais:false});
export const estadoFilasNovo=()=>Object.fromEntries(PEDIDOS_FILA_SITUACOES.map(s=>[s,estadoFilaNovo()]));
/** Uma assinatura limitada por situação, independente da aba selecionada.
 * Resumo opcional em uma assinatura; sem agregações, temporizador ou disco.
 * O controlador pertence a um único escopo de autorização. */
export function criarFilasSincronizadas({observar,paginaSeguinte,lerPagina,mensagem,publicar,observarTotais}){
  let ativo=true,filas=estadoFilasNovo(),totais=null,cancelarTotais=null;
  const entradas=Object.fromEntries(PEDIDOS_FILA_SITUACOES.map(s=>[s,{revisao:0,pronto:false,primeira:null,cancelar:null,ocupado:false}]));
  const emitir=()=>{if(ativo)publicar(observarTotais?Object.fromEntries(PEDIDOS_FILA_SITUACOES.map(s=>[s,{...filas[s],totalConfirmado:totalFilaConfirmado(filas[s],totais?.totais[s])}])):filas);};
  const atualizar=(s,fila)=>{filas={...filas,[s]:fila};};
  function invalidar(s){const e=entradas[s];e.revisao++;e.ocupado=false;}
  function invalidarExtras(){
    // Uma mudança observada pode ser uma transição de um pedido de uma página
    // antiga de outra situação. Descartar páginas avulsas, nunca relê-las automaticamente.
    for(const s of PEDIDOS_FILA_SITUACOES){const e=entradas[s];if(e.pronto&&e.primeira&&(e.ocupado||filas[s].pedidos.length>e.primeira.pedidos.length||filas[s].cursor!==e.primeira.cursor)){
      invalidar(s);atualizar(s,e.primeira);
    }}
  }
  function parar(){if(!ativo)return;ativo=false;cancelarTotais?.();cancelarTotais=null;totais=null;for(const s of PEDIDOS_FILA_SITUACOES){invalidar(s);const e=entradas[s];e.cancelar?.();e.cancelar=null;e.primeira=null;e.pronto=false;}filas=estadoFilasNovo();}
  function falhar(s,erro){
    if(!ativo)return;
    if(erro?.code==='permission-denied'||erro?.code==='unauthenticated'){
      // As quatro consultas têm a mesma autorização; não deixar outras abas com dados.
      const negada=Object.fromEntries(PEDIDOS_FILA_SITUACOES.map(a=>[a,{...estadoFilaNovo(),carregando:false,erro:mensagem(erro)}]));
      parar();publicar(negada);return;
    }
    const e=entradas[s];invalidar(s);e.pronto=false;e.primeira=null;atualizar(s,{...estadoFilaNovo(),carregando:false,erro:mensagem(erro)});invalidarExtras();emitir();
  }
  for(const s of PEDIDOS_FILA_SITUACOES){
    if(!ativo)break;
    const e=entradas[s];
    try{
      const cancelar=observar(s,snapshot=>{
        if(!ativo)return;
        if(snapshot.metadata.hasPendingWrites){e.pendente=true;return;}
        if(snapshot.metadata.fromCache){
          if(!e.pronto&&filas[s].carregando)return;
          invalidar(s);e.pronto=false;e.primeira=null;atualizar(s,estadoFilaNovo());invalidarExtras();emitir();return;
        }
        if(e.pronto&&!e.pendente&&!snapshot.docChanges().length&&!snapshot.metadata.hasPendingWrites)return;
        e.pendente=false;
        try{
          const pagina=lerPagina(snapshot.docs,s);invalidarExtras();invalidar(s);
          e.pronto=true;e.primeira={...pagina,carregando:false,erro:'',carregandoMais:false};
          atualizar(s,e.primeira);emitir();
        }catch(erro){falhar(s,erro);}
      },erro=>falhar(s,erro));
      if(ativo)e.cancelar=cancelar;else cancelar();
    }catch(erro){falhar(s,erro);}
  }
  if(ativo&&observarTotais){
    try{const stop=observarTotais(proximo=>{if(!ativo)return;
      if(totais?.revisao!==proximo?.revisao)invalidarExtras();
      totais=proximo;emitir();
    });if(ativo)cancelarTotais=stop;else stop();}catch{totais=null;emitir();}
  }
  async function carregarMais(s,encontrar){
    if(!ativo)return;const e=entradas[s],fila=filas[s];
    if(!e?.pronto||e.ocupado||!fila.mais||!fila.cursor||fila.erro)return;
    const r=e.revisao,vigente=()=>ativo&&e.revisao===r;e.ocupado=true;atualizar(s,{...fila,carregandoMais:true});emitir();
    try{
      // Busca explícita: até três páginas por clique, para no primeiro novo
      // resultado ou fim da fila. Paginação normal continua uma página.
      let acumulada=fila;
      for(let i=0;i<(encontrar?3:1);i++){
        const snapshot=await paginaSeguinte(s,acumulada.cursor);if(!vigente())return;
        if(snapshot.metadata.fromCache||snapshot.metadata.hasPendingWrites)throw Error('Página não confirmada.');
        const pagina=lerPagina(snapshot.docs,s);
        const novos=pagina.pedidos.filter(p=>!acumulada.pedidos.some(x=>x.id===p.id));
        acumulada={...acumulada,...pagina,pedidos:[...acumulada.pedidos,...novos],carregandoMais:false};
        if(!encontrar||novos.some(encontrar)||!pagina.mais||!pagina.cursor||!novos.length)break;
      }
      atualizar(s,acumulada);emitir();
    }catch(erro){if(vigente())falhar(s,erro);}
    finally{if(vigente())e.ocupado=false;}
  }
  return {parar,carregarMais};
}
