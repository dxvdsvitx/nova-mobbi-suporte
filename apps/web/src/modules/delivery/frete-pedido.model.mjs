/** Snapshots imutáveis de frete; avulso não possui bairroId nem distância presumida. */
const objeto=f=>!!f&&typeof f==='object'&&!Array.isArray(f);
const chaves=(f,s)=>objeto(f)&&Object.keys(f).sort().join(',')===s;
const valores=f=>Number.isSafeInteger(f.valorCentavos)&&f.valorCentavos>=0&&f.valorCentavos<=99999999&&Number.isSafeInteger(f.tempoMin)&&Number.isSafeInteger(f.tempoMax)&&f.tempoMin>=0&&f.tempoMax>=f.tempoMin&&f.tempoMax<=1440;
export function dadosFreteAvulsoValidos(f){return chaves(f,'tempoMax,tempoMin,valorCentavos')&&valores(f)&&f.tempoMin>0;}
export function freteAvulso(f){return chaves(f,'autorUid,distanciaKm,revisao,revisaoOrigem,tempoMax,tempoMin,tipo,valorCentavos')&&f.tipo==='avulso'&&typeof f.autorUid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(f.autorUid)&&f.distanciaKm===null&&Number.isSafeInteger(f.revisao)&&f.revisao>=0&&Number.isSafeInteger(f.revisaoOrigem)&&f.revisaoOrigem>=1&&valores(f)&&f.tempoMin>0;}
export function fretePedidoValido(f){
 return freteAvulso(f)||chaves(f,'bairroId,distanciaKm,revisao,tempoMax,tempoMin,valorCentavos')&&typeof f.bairroId==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(f.bairroId)&&Number.isSafeInteger(f.revisao)&&f.revisao>=1&&Number.isFinite(f.distanciaKm)&&f.distanciaKm>=0&&f.distanciaKm<=100&&valores(f);
}
export function mesmoFrete(a,b){return fretePedidoValido(a)&&fretePedidoValido(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);}
