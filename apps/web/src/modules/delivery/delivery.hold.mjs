/** Mesmo tempo da V1. Um gesto cancelado nunca dispara o aceite. */
export const DURACAO_ACEITE_MS=1400;
export function criarPressaoAceite(agendar=(fn,ms)=>setTimeout(fn,ms),limpar=id=>clearTimeout(id)){
 let sessao=null;
 return {
  iniciar(chave,concluir){
   if(sessao)return false;
   const atual={chave,timer:null};sessao=atual;
   atual.timer=agendar(()=>{
    if(sessao!==atual)return;
    sessao=null;concluir();
   },DURACAO_ACEITE_MS);
   return true;
  },
  cancelar(chave){
   if(!sessao||(chave!==undefined&&sessao.chave!==chave))return false;
   const atual=sessao;sessao=null;limpar(atual.timer);return true;
  },
  ativa:()=>sessao!==null
 };
}

/** Fallback linear por quadro quando WAAPI não está disponível.
 * O timer de criarPressaoAceite continua sendo a única autorização de aceite.
 * É um indicador funcional da pressão: nunca quantizar o progresso em etapas.
 */
export function criarProgressoAceite(agendar=fn=>requestAnimationFrame(fn),limpar=id=>cancelAnimationFrame(id),agora=()=>performance.now()){
 let sessao=null;
 const parar=()=>{
  if(!sessao)return;
  const atual=sessao;sessao=null;
  if(atual.quadro!==null)limpar(atual.quadro);
 };
 return {
  iniciar(atualizar){
   parar();
   const atual={inicio:agora(),quadro:null};sessao=atual;
   atualizar(0);
   const quadro=tempo=>{
    if(sessao!==atual)return;
    atual.quadro=null;
    const fracao=Math.min(1,Math.max(0,(tempo-atual.inicio)/DURACAO_ACEITE_MS));
    atualizar(fracao*100);
    if(sessao===atual&&fracao<1)atual.quadro=agendar(quadro);
   };
   atual.quadro=agendar(quadro);
  },
  parar
 };
}
