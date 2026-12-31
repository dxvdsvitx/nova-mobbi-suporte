/** V136: somente estado de demonstração. Não representa sessão real nem autoriza registro. */
export function criarSimulacaoCaixa(){
  const historico=Array.from({length:17},(_,i)=>({id:`demo-${17-i}`,abertoEm:Date.UTC(2026,10,24-i,13),fechadoEm:Date.UTC(2026,10,24-i,23),abertoPor:'Responsável principal',fechadoPor:'Responsável principal'}));
  return {atual:null,historico,proximoId:18};
}
export function simularOperacaoCaixa(estado,acao,agora){
  if(!Number.isFinite(agora))return estado;
  if(acao==='abrir'&&!estado.atual){return {...estado,atual:{id:`demo-${estado.proximoId}`,abertoEm:agora,abertoPor:'Responsável principal',fechadoEm:null,fechadoPor:null},proximoId:estado.proximoId+1};}
  if(acao==='fechar'&&estado.atual&&agora>=estado.atual.abertoEm){return {...estado,atual:null,historico:[{...estado.atual,fechadoEm:agora,fechadoPor:'Responsável principal'},...estado.historico]};}
  return estado;
}
