/** Fonte do catálogo válida quando o pedido nasceu. Não aceita reconstruir
 * preço a partir da conferência fornecida pelo navegador. Firestore REST
 * retorna UTC com até nove dígitos fracionários. Preserve essa precisão:
 * dois commits no mesmo milissegundo podem ter preços diferentes. */
function instanteUtc(x){
 if(typeof x!=='string'||!Number.isFinite(Date.parse(x)))return null;
 const m=x.match(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/);
 return m?m[1]+'.'+(m[2]??'').padEnd(9,'0')+'Z':null;
}
export async function itemNaData(tx,tenant,id,atual,instante){
 const data=instanteUtc(instante);
 if(!data)throw Error('Data do pedido inválida.');
 const vigente=x=>{const c=instanteUtc(x?.criadoEm),a=instanteUtc(x?.atualizadoEm);return c!==null&&a!==null&&c<=a&&a<=data;};
 if(vigente(atual))return atual;
 const arquivo=await tx.buscarItemHistorico(tenant,id,data),fim=instanteUtc(arquivo?.encerradoEm);
 if(!arquivo||!vigente(arquivo.item)||fim===null||fim<=data)throw Error('Preço histórico indisponível.');
 return arquivo.item;
}
