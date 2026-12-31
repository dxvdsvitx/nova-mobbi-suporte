/** Apresentação da política confirmada, sem inferir saúde ou roteamento efetivo. */
export function SeletorModoContingencia({ativa,disabled,onChange}:{ativa:boolean|null;disabled:boolean;onChange:()=>void}){
  const conhecido=ativa!==null;
  return <div className="core-infra__mode">
    <div className="core-infra__routes" aria-label="Rotas de registro">
      <div className="core-infra__route" data-rota="padrao" data-selected={ativa===false}>
        <span className="core-infra__route-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M7 18h11a4 4 0 0 0 .4-8A6.5 6.5 0 0 0 6 9a4.5 4.5 0 0 0 1 9Z"/></svg></span>
        <div className="core-infra__route-info"><small>Modo padrão</small><strong>Cloudflare Worker</strong></div>
        <span className="core-infra__route-state">{!conhecido?'—':ativa===false?'Selecionada':'Em espera'}</span>
      </div>
      <div className="core-infra__route" data-rota="contingencia" data-selected={ativa===true}>
        <span className="core-infra__route-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><ellipse cx="12" cy="5" rx="7" ry="3"/><path d="M5 5v14c0 4 14 4 14 0V5M5 12c0 4 14 4 14 0"/></svg></span>
        <div className="core-infra__route-info"><small>Modo contingência</small><strong>Firebase only</strong></div>
        <span className="core-infra__route-state">{!conhecido?'—':ativa===true?'Selecionada':'Em espera'}</span>
      </div>
    </div>
    <div className="core-infra__mode-control">
      <div><strong>Contingência operacional</strong><p id="core-infra-mode-hint" className="core-infra__mode-hint">{!conhecido?'Consulte ou inicialize o controle.':ativa?'Retornar ao modo padrão exige confirmação.':'Ativar a rota alternativa exige confirmação.'}</p></div>
      <button type="button" role="switch" aria-label="Modo contingência" aria-checked={ativa===true} aria-describedby="core-infra-mode-hint" className="core-infra__mode-switch" disabled={disabled||!conhecido} data-modo={!conhecido?'desconhecido':ativa?'contingencia':'padrao'} onClick={onChange}>
        <span className="core-infra__switch-track" aria-hidden="true"><span className="core-infra__switch-thumb"/></span>
      </button>
    </div>
  </div>;
}
