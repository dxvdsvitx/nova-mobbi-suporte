import {aceitarCorrida,agruparCorridasProprias,desagruparCorridasProprias,concluirEntregaPropria,registrarOcorrenciaPropria,cancelarEntregaGestao} from './delivery.model.mjs';
export function prepararOperacaoCanonica(ds,p,ator,em,gerar){
 if(!Array.isArray(ds)||ds.some(d=>!d||d.esquema!==1||!Array.isArray(d.historico)||d.historico.length>=100))throw Error('Corrida indisponível. Atualize a consulta.');
 const base={sequencia:1,prefixoSaida:'S-'+gerar()+'-',caixaAtualId:null,caixas:[],entregas:ds,motoristas:[{id:ator.uid,nome:ator.nome}]};
 const op={aceitar:()=>aceitarCorrida(base,p.pedidoId,ator.uid,em),agrupar:()=>agruparCorridasProprias(base,p.ids,ator.uid,em),desagrupar:()=>desagruparCorridasProprias(base,p.saida,ator.uid,em),entregar:()=>concluirEntregaPropria(base,p.pedidoId,ator.uid,em),ocorrencia:()=>registrarOcorrenciaPropria(base,p.pedidoId,ator.uid,p.motivo,p.observacao,p.retornar,em),cancelar:()=>cancelarEntregaGestao(base,p.pedidoId,p.motivo,{...ator,papel:'responsavel'},em)};
 const novo=op[p.acao]?.();if(!novo)throw Error('Corrida indisponível para esta ação.');
 const prova=p.acao==='agrupar'?{membros:[...p.ids],saidasAnteriores:p.ids.map(id=>ds.find(d=>d.id===id).saida)}:{};
 return novo.entregas.filter((d,i)=>d!==ds[i]).map(d=>({...d,...(p.acao==='ocorrencia'&&p.retornar?{grupo:false}:{}),historico:d.historico.map((h,i)=>i===d.historico.length-1?{...h,atorUid:ator.uid,...prova}:h)}));
}

// Lista positiva: não espelhar valores, histórico ou campos administrativos.
export const CAMPOS_ENTREGA_OPERACIONAL=['esquema','estabelecimentoId','id','ticket','caixaId','cliente','bairro','endereco','referencia','distanciaKm','prontoEm','prazoEm','status','saida','ordemSaida','entregador','entregadorId','modalidade','aceitoEm','entregueEm','cancelamento','grupo'];
export function projetarEntregaOperacional(d){
 return Object.fromEntries(CAMPOS_ENTREGA_OPERACIONAL.filter(k=>Object.hasOwn(d,k)).map(k=>[k,d[k]]));
}
