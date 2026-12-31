/** Mapas agregados por vencimento, sem identificação de compromissos/receitas. */
import {dataValida,somarDias} from './periodo.model.mjs';
import {saldo,mesSomado} from './contas-pagar.model.mjs';
const exigir=x=>{if(!x)throw Error('Dados de atenção financeira temporariamente indisponíveis.');};
const zero=()=>({valor:0,qtd:0});
export function deltaVencimentos(dias,antes,depois){
 exigir(dias&&typeof dias==='object'&&!Array.isArray(dias));
 const z={...dias};
 for(const [r,sinal] of [[antes,-1],[depois,1]]){
  if(!r||r.valor===0)continue;
  exigir(dataValida(r.data)&&Number.isSafeInteger(r.valor)&&r.valor>0);
  const a=z[r.data]??zero(),valor=a.valor+sinal*r.valor,qtd=a.qtd+sinal;
  exigir(Number.isSafeInteger(valor)&&Number.isSafeInteger(qtd)&&valor>=0&&qtd>=0&&(valor===0)===(qtd===0));
  z[r.data]={valor,qtd};
 }
 exigir(Object.keys(z).length<=4000);
 return z;
}
export function vencimentoCap(d){return d?{data:d.registro.vencimento,valor:d.saldo}:null;}
export function vencimentoCar(d){return d?.estado==='pendentes'?{data:d.vencimento,valor:d.totalCentavos}:null;}
export function vencimentoImplicito(o,n){
 return {data:mesSomado(o.primeiroVencimento,n-1),valor:o.modelo.repeticao==='parcelada'?Math.floor(o.modelo.totalOrigem/o.modelo.quantidade)+(n<=o.modelo.totalOrigem%o.modelo.quantidade?1:0):o.valorAtual};
}
export function planejarVencimentos(fontes,ordem){
 let cap={},car={};
 for(const r of fontes.obrigacoes)cap=deltaVencimentos(cap,null,{data:r.vencimento,valor:saldo(r)});
 for(const r of fontes.receitas)car=deltaVencimentos(car,null,vencimentoCar({...r,estado:'pendentes'}));
 return {cap:{esquema:1,ordem,intencaoId:'',dias:cap},car:{esquema:1,ordem,intencaoId:'',dias:car}};
}
export function resumirVencimentos(hoje,cap,car){
 exigir(dataValida(hoje));
 let receber=0,receberQtd=0,receberVencidos=0,vencidos=0,vencidosQtd=0,semana=0,semanaQtd=0;
 const validar=(dia,d)=>{exigir(dataValida(dia)&&Number.isSafeInteger(d.valor)&&Number.isSafeInteger(d.qtd)&&d.valor>=0&&d.qtd>=0&&(d.valor===0)===(d.qtd===0));};
 for(const [dia,d] of Object.entries(cap)){validar(dia,d);if(dia<hoje){vencidos+=d.valor;vencidosQtd+=d.qtd;}else if(dia>hoje&&dia<=somarDias(hoje,7)){semana+=d.valor;semanaQtd+=d.qtd;}}
 for(const [dia,d] of Object.entries(car)){validar(dia,d);receber+=d.valor;receberQtd+=d.qtd;if(dia<hoje)receberVencidos+=d.qtd;}
 const r={receber,receberQtd,receberVencidos,vencidos,vencidosQtd,semana,semanaQtd};
 exigir(Object.values(r).every(Number.isSafeInteger));return r;
}
