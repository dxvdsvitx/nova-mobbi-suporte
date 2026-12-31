// Um listener por escopo autorizado; central e filas reutilizam a mesma assinatura.
export function criarContadoresCompartilhados(observar,autorizado=()=>true){
 let stop=null,valor=null,geracao=0;const consumidores=new Set();
 function limpar(){geracao++;const s=stop;stop=null;valor=null;consumidores.clear();s?.();}
 function assinar(fn){
  if(!autorizado()){fn(null);return ()=>{};}
  const cb=v=>fn(v);consumidores.add(cb);
  if(!stop){const g=++geracao;try{const s=observar(v=>{if(g!==geracao)return;valor=autorizado()?v:null;for(const c of [...consumidores])c(valor);});if(g===geracao)stop=s;else s();}catch{valor=null;}}
  cb(valor);
  return ()=>{consumidores.delete(cb);if(!consumidores.size)limpar();};
 }
 return {assinar,limpar};
}
