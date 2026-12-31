// Pendências reais para os avisos financeiros agrupados.
// Mapeamento aos estados operacionais existentes (sem inventar estados):
//   recebimento_vencido     CAR: estado 'pendentes', vencimento < hoje, saldo > 0.
//   pagamento_vencido       CAP: sem cancelamento, saldo > 0, vencimento < hoje.
//   divergencia_financeira  Conciliação: estado 'estornos' (conferido != previsto).
const idValido=id=>typeof id==='string'&&id.length>0&&id.length<=160;
const dataValida=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d);
export function pendenciasVencidasCar(registros,hoje){
 if(!Array.isArray(registros)||!dataValida(hoje))return [];
 return registros.filter(r=>{
  if(!r||r.estado!=='pendentes')return false;
  const venc=r.vencimento??r.manual?.vencimento;
  return dataValida(venc)&&venc<hoje&&Number.isSafeInteger(r.totalCentavos)&&r.totalCentavos>0;
 }).map(r=>r.id).filter(idValido);
}
export function saldoObrigacao(x){
 if(!x||x.cancelamento)return 0;
 const baixado=x.resumoConsulta?x.resumoConsulta.principal:(Array.isArray(x.pagamentos)?x.pagamentos.filter(p=>!p.reversao).reduce((s,p)=>s+(Number.isSafeInteger(p.principal)?p.principal:0),0):0);
 return Number.isSafeInteger(x.valor)?Math.max(0,x.valor-baixado):0;
}
export function pendenciasVencidasCap(registros,hoje){
 if(!Array.isArray(registros)||!dataValida(hoje))return [];
 return registros.filter(x=>x&&!x.cancelamento&&dataValida(x.vencimento)&&x.vencimento<hoje&&saldoObrigacao(x)>0).map(x=>x.id).filter(idValido);
}
export function pendenciasDivergenciaCf(registros){
 if(!Array.isArray(registros))return [];
 return registros.filter(r=>r&&r.estado==='estornos').map(r=>r.id).filter(idValido);
}
export function hojeFinanceiro(agora=Date.now()){
 return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Rio_Branco',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(agora));
}