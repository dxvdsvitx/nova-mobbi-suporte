/** Hash dos efeitos recalculados, nunca dos saldos enviados pelo cliente.
 * Não inclui o recibo nem metadados de transporte. Ordem e chaves determinísticas. */
const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':x!==null&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
export async function assinaturaEfeitos(writes){
 if(!Array.isArray(writes)||!writes.length)throw Error('Operação sem efeitos financeiros.');
 const bytes=new TextEncoder().encode(canon(writes));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}
