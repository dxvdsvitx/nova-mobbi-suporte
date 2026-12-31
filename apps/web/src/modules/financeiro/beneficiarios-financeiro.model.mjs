import {normalizar} from './cadastros.model.mjs';
import {saldo,pago,baixado,mesSomado,filtrarPagar} from './contas-pagar.model.mjs';
import {dataValida,somarDias} from './periodo.model.mjs';
import {periodoSerieValido} from './recorrencias.model.mjs';

// Os totais são de obrigações individuais, nunca do total contratado repetido em cada parcela.
export function posicaoBeneficiario(ocorrencias,hoje){
 const r={total:0,pago:0,principal:0,aberto:0,quantidade:0,abertas:0,vencidas:0,valorVencido:0,primeiroVencido:'',aVencer:0,valorAVencer:0,vencemHoje:0,proximo:null,previstas:0,canceladas:0};
 for(const x of ocorrencias){
  if(x.cancelamento){r.canceladas++;continue;}
  const restante=saldo(x);r.quantidade++;r.total+=x.valor;r.pago+=pago(x);r.principal+=baixado(x);r.aberto+=restante;
  if(restante>0){r.abertas++;if(x.previsto)r.previstas++;if(x.vencimento<hoje){r.vencidas++;r.valorVencido+=restante;if(!r.primeiroVencido||x.vencimento<r.primeiroVencido)r.primeiroVencido=x.vencimento;}else{r.aVencer++;r.valorAVencer+=restante;if(x.vencimento===hoje)r.vencemHoje++;if(!r.proximo||x.vencimento<r.proximo.vencimento||(x.vencimento===r.proximo.vencimento&&x.id<r.proximo.id))r.proximo={id:x.id,descricao:x.descricao,vencimento:x.vencimento,saldo:restante,previsto:x.previsto};}}
 }
 return r;
}
export function agruparBeneficiarios(registros,hoje,cadastros=[]){
 const nomes=new Map(cadastros.map(x=>[x.chave,x.nome]));const grupos=new Map();
 for(const x of registros){if(!grupos.has(x.beneficiario))grupos.set(x.beneficiario,[]);grupos.get(x.beneficiario).push(x);}
 return Array.from(grupos,([id,ocorrencias])=>({id,nome:nomes.get(id)??ocorrencias[0].nomeBeneficiario,tipo:id.startsWith('pessoas:')?'pessoas':'fornecedores',ocorrencias,resumo:posicaoBeneficiario(ocorrencias,hoje)})).sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR')||a.id.localeCompare(b.id));
}
export function filtrarBeneficiarios(grupos,busca='',tipo=''){
 const q=normalizar(busca);return grupos.filter(g=>(!tipo||g.tipo===tipo)&&(!q||normalizar(g.nome).includes(q)));
}
// Histórico operacional: janela inicial do mês corrente e até três meses por consulta.
export function periodoBeneficiario(hoje,modo,inicio='',fim=''){
 if(!dataValida(hoje))return null;
 const mes=hoje.slice(0,7)+'-01';
 if(modo==='mes')return {inicio:mes,fim:somarDias(mesSomado(mes,1),-1)};
 if(modo==='trimestre')return {inicio:mesSomado(mes,-2),fim:somarDias(mesSomado(mes,1),-1)};
 if(modo==='personalizado'&&periodoSerieValido(inicio,fim))return {inicio,fim};
 return null;
}
export function historicoBeneficiario(grupo,hoje,periodo,filtros={}){
 if(!periodo||!periodoSerieValido(periodo.inicio,periodo.fim))return [];
 return filtrarPagar(grupo.ocorrencias,hoje,{...filtros,beneficiario:grupo.id,inicio:periodo.inicio,fim:periodo.fim});
}
