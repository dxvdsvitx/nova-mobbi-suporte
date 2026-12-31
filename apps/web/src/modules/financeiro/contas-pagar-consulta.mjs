// Não exibir uma consulta parcial nem misturar revisões. Uma página de transporte
// não é uma página visual; os modelos existentes recebem somente um snapshot completo.
export async function juntarPaginasPagar(primeira,buscar){
 if('inalterado' in primeira||!primeira.continuacao)return primeira;
 const {continuacao:_,...base}=primeira;
 const registros=[],revisoes=Object.create(null),series=Object.create(null),vistos=new Set();
 let p=primeira;
 for(;;){
  if(p.versao!==base.versao||p.hoje!==base.hoje||p.padrao!==base.padrao||p.delta!==base.delta||!Array.isArray(p.registros)||!p.registros.length)throw Error('Consulta financeira alterada ou incompleta. Atualize a consulta.');
  for(const x of p.registros){if(Object.hasOwn(revisoes,x.id)||!Number.isInteger(p.revisoes[x.id])||!Number.isInteger(p.series[x.origem]))throw Error('Página financeira inconsistente.');registros.push(x);revisoes[x.id]=p.revisoes[x.id];}
  for(const [id,r] of Object.entries(p.series)){if(Object.hasOwn(series,id)&&series[id]!==r)throw Error('Origem financeira alterada durante a consulta.');series[id]=r;}
  if(!p.continuacao)break;
  const c=p.continuacao,k=JSON.stringify(c);if(c.versao!==base.versao||vistos.has(k))throw Error('Cursor financeiro inconsistente.');vistos.add(k);
  p=await buscar(c);if(!p||'inalterado' in p)throw Error('Página financeira indisponível.');
 }
 return {...base,registros,revisoes,series};
}
// Atualização pontual sem misturar versões: o servidor só emite delta para uma
// revisão contígua, mesmo dia e mesmo modo, após validar autorização atual.
export function mesclarConsultaPagar(anterior,r){
 if(!anterior||typeof r.delta!=='string'||r.continuacao||!r.registros.length||r.registros.some(x=>x.origem!==r.delta)||Object.keys(r.series).length!==1||!Object.hasOwn(r.series,r.delta))throw Error('Atualização financeira incompleta. Atualize a consulta.');
 const {delta,...nova}=r;
 const preservados=anterior.registros.filter(x=>x.origem!==delta),registros=[...preservados,...r.registros];
 const revisoes=Object.assign(Object.create(null),Object.fromEntries(preservados.map(x=>[x.id,anterior.revisoes[x.id]])),r.revisoes);
 const series={...anterior.series,...r.series};
 return {...nova,registros,revisoes,series};
}
