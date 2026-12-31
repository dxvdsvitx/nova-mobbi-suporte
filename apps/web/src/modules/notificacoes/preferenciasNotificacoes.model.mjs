import {DISPAROS,DISPAROS_FINANCEIROS,DISPAROS_DELIVERY} from './catalogo.model.mjs';
export const TIPOS_VISUAIS=Object.freeze(['novo','confirmado','finalizado','cancelado']);
export const TIPOS_FINANCEIROS=Object.freeze(Object.keys(DISPAROS_FINANCEIROS));
// Tipos financeiros já existentes (fonte viva) e os três novos agrupados.
export const TIPOS_FINANCEIROS_LEGADOS=Object.freeze(['recebimento_pendente','estorno_pendente']);
export const TIPOS_FINANCEIROS_NOVOS=Object.freeze(['recebimento_vencido','pagamento_vencido','divergencia_financeira']);
export const TIPOS_TOQUES=Object.freeze(['novo','finalizado']);
export const TIPOS_VISUAIS_DELIVERY=Object.freeze(Object.keys(DISPAROS_DELIVERY));
export const TIPOS_TOQUES_DELIVERY=Object.freeze(['nova_corrida']);
export const rotuloEvento=t=>DISPAROS[t].titulo;
function lista(v,tipos){if(!Array.isArray(v)||v.length>tipos.length||new Set(v).size!==v.length||v.some(x=>!tipos.includes(x)))throw Error('Preferências de notificações inválidas.');return tipos.filter(x=>v.includes(x));}
export function validarPreferenciasNotificacoes(v){return {visuais:lista(v?.visuais,TIPOS_VISUAIS),toques:lista(v?.toques,TIPOS_TOQUES),...(v?.financeiro===undefined?{}:{financeiro:lista(v.financeiro,TIPOS_FINANCEIROS)}),...(v?.delivery===undefined?{}:{delivery:{visuais:lista(v.delivery?.visuais,TIPOS_VISUAIS_DELIVERY),toques:lista(v.delivery?.toques,TIPOS_TOQUES_DELIVERY)}})};}
// Ausência do documento: manter os padrões por autorização e incluir cancelamento da contraparte na cozinha.
export function preferenciasLegadas({aceite,atendimento}){return {visuais:[...(aceite?['novo']:[]),...(atendimento?['finalizado','cancelado']:aceite?['cancelado']:[])],toques:[...(aceite?['novo']:[]),...(atendimento?['finalizado']:[])]};}
export function preferenciasEfetivas(acesso,config,destinos){return acesso?config===null?preferenciasLegadas(destinos):validarPreferenciasNotificacoes(config):{visuais:[],toques:[]};}
// Padrão dos tipos financeiros: responsável com autorização efetiva à subseção
// recebe os três novos habilitados; colaborador existente mantém desabilitado
// até autorização individual. Não altera preferências anteriores.
export function preferenciasFinanceirasPadrao({responsavel=false,autorizado=false}={}){
 return [...TIPOS_FINANCEIROS_LEGADOS,...(responsavel===true&&autorizado===true?TIPOS_FINANCEIROS_NOVOS:[])];
}
export function aplicarPadroesFinanceiros(config,{responsavel=false,autorizado=false}={}){
 if(!config||typeof config!=='object'||!Array.isArray(config.financeiro))return config;
 const atuais=config.financeiro;
 const novos=responsavel===true&&autorizado===true?TIPOS_FINANCEIROS_NOVOS.filter(t=>!atuais.includes(t)):[];
 if(!novos.length)return config;
 return {...config,financeiro:TIPOS_FINANCEIROS.filter(t=>atuais.includes(t)||novos.includes(t))};
}
// Financeiro mantém a projeção autorizada original; os demais recebem somente a operacional.
export function avisosDaParticao(lista,operacional,atendimento){
 // A janela é ordenada por criação. Se uma chegada ainda está na janela,
 // sua transição posterior também está nela. Não apagar documentos/auditoria.
 // Resolver com a lista BRUTA, mesmo se o usuário não habilitou avisos de aceite.
 // Identidade canônica: pedidoId (nunca o número visual).
 const resolvidos=new Set(operacional?lista.filter(e=>DISPAROS.novo.resolverEm.includes(e.tipo)).map(e=>e.pedidoId):[]);
 // Pedido aceito é condicional: encerra globalmente em finalização ou cancelamento.
 const terminais=new Set(operacional?lista.filter(e=>e.tipo==='finalizado'||e.tipo==='cancelado').map(e=>e.pedidoId):[]);
 return lista.filter(e=>{
  if(e.tipo==='novo'&&resolvidos.has(e.pedidoId))return false;
  if(e.tipo==='confirmado'&&terminais.has(e.pedidoId))return false;
  if(e.tipo==='cancelado'){
   // Legado operacional não identificava o autor: não inferir pela descrição.
   const destino=DISPAROS.cancelado.destinoPorAutor[e.perfilAutor];
   return operacional?!atendimento&&destino==='cozinha':atendimento&&destino==='atendimento';
  }
  return operacional?(!atendimento||e.tipo==='novo'||e.tipo==='confirmado'):atendimento;
 });
}