import { useEffect, useRef, useState } from 'react';
import { Button, InlineNotice, Modal } from '@mobbi/ui';
import { chavePreferenciasSomCorrida, normalizarPreferenciasSomCorrida, SOM_CORRIDAS_PADRAO } from './deliverySom.model.mjs';
import { obterControladorAudioCorridas } from './deliveryAudio.controller.mjs';

function IconeVolume({ mudo }: { mudo: boolean }) {
  return <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11 5 6 9H3v6h3l5 4V5Z" />
    {mudo ? <path d="m16 9 5 6m0-6-5 6" /> : <><path d="M15 9a4 4 0 0 1 0 6" /><path d="M18 6a8 8 0 0 1 0 12" /></>}
  </svg>;
}

function carregar(usuarioId: string, estabelecimentoId: string) {
  const chave = chavePreferenciasSomCorrida(usuarioId, estabelecimentoId);
  if (chave) try { return normalizarPreferenciasSomCorrida(JSON.parse(localStorage.getItem(chave) || 'null')); } catch { /* storage restrito */ }
  return normalizarPreferenciasSomCorrida(null);
}

export function CorridasToque({ usuarioId, estabelecimentoId, permitido, autorizado, disponiveis }: {
  usuarioId: string; estabelecimentoId: string; permitido: boolean; autorizado: boolean; disponiveis: string[];
}) {
  const [config, setConfig] = useState(() => carregar(usuarioId, estabelecimentoId));
  const [aberto, setAberto] = useState(false);
  const [erro, setErro] = useState('');
  const [testando, setTestando] = useState(false);
  const chave = chavePreferenciasSomCorrida(usuarioId, estabelecimentoId);
  const conhecidos = useRef<Set<string> | null>(null);
  const controlador = obterControladorAudioCorridas();
  useEffect(() => {
    controlador.definirOuvintes({
      aoEstado: (tocando: boolean) => { if (!tocando) setTestando(false); },
      aoErro: (mensagem: string) => setErro(mensagem)
    });
  }, [controlador]);

  useEffect(() => { if (chave) try { localStorage.setItem(chave, JSON.stringify(config)); } catch { /* preferência local opcional */ } }, [chave, config]);

  // Dispara o alerta conforme a configuração local e a autorização individual.
  useEffect(() => {
    const ativo = permitido && autorizado && config.ativo;
    if (!ativo) { controlador.parar(); conhecidos.current = null; return; }
    const atuais = new Set(disponiveis);
    if (conhecidos.current === null) {
      conhecidos.current = atuais;
      if (config.modo === 'repetir' && atuais.size > 0) void controlador.tocar('repetir', 'real');
      return;
    }
    const novos = [...atuais].filter(id => !conhecidos.current!.has(id));
    conhecidos.current = atuais;
    if (atuais.size === 0) { controlador.parar(); return; }
    if (novos.length > 0) {
      void controlador.tocar(config.modo, 'real');
    } else if (config.modo === 'repetir' && !controlador.estaAtivo()) {
      void controlador.tocar('repetir', 'real');
    }
  }, [permitido, autorizado, config.ativo, config.modo, disponiveis.join(','), controlador]);

  useEffect(() => () => { controlador.parar(); }, [controlador]);

  if (!permitido) return null;

  function alternarAtivo() {
    controlador.parar();
    setConfig(antes => ({ ...antes, ativo: !antes.ativo }));
  }
  function alterarModo(modo: 'uma-vez' | 'repetir') {
    controlador.parar();
    setConfig(antes => ({ ...antes, modo }));
  }
  function ouvir() {
    setErro('');
    if (testando) { controlador.parar(); setTestando(false); return; }
    setTestando(true);
    void controlador.tocar('uma-vez', 'teste');
  }
  function fechar() { controlador.parar(); setTestando(false); setErro(''); setAberto(false); }

  const toqueAtivo = config.ativo && autorizado;
  return <>
    <Button className="web-delivery__toque-action" variant={toqueAtivo ? 'soft' : 'secondary'} onClick={() => { setErro(''); setAberto(true); }} aria-label={`Toque: ${toqueAtivo ? 'ligado' : 'desligado'}`}>
      <span className="web-delivery__toque-content"><IconeVolume mudo={!toqueAtivo} />Toque</span>
    </Button>
    <Modal open={aberto} title="Configurar toque" onRequestClose={fechar} className="web-delivery__sound-modal"
      footer={<>
        <Button variant="secondary" disabled={!config.ativo} onClick={ouvir}>{testando ? 'Parar teste' : 'Ouvir som'}</Button>
        <Button variant="primary" onClick={fechar}>Concluir</Button>
      </>}>
      <div className="web-delivery__sound-settings">
        <div className="web-delivery__sound-target">
          <span className="web-delivery__sound-label">Aviso a configurar</span>
          <div className="web-delivery__sound-fixed">Nova corrida</div>
          <p className="web-delivery__sound-intro">Aviso sonoro de uma nova corrida disponível para aceite.</p>
        </div>
        <div className="web-delivery__sound-row">
          <div className="web-delivery__sound-row-text"><strong>Alerta</strong><small>{config.ativo ? 'Ligado neste navegador' : 'Silenciado neste navegador'}</small></div>
          <Button className="web-delivery__sound-switch" variant={config.ativo ? 'soft' : 'secondary'} aria-pressed={config.ativo} onClick={alternarAtivo}>
            <span className="web-delivery__sound-switch-content"><IconeVolume mudo={!config.ativo} />{config.ativo ? 'Ligado' : 'Desligado'}</span>
          </Button>
        </div>
        <div className="web-delivery__sound-mode" role="group" aria-label="Frequência do aviso">
          <span className="web-delivery__sound-mode-label">Reprodução</span>
          <div className="web-delivery__sound-choices">
            <Button className="web-delivery__sound-choice" variant={config.modo === 'uma-vez' ? 'soft' : 'secondary'} aria-pressed={config.modo === 'uma-vez'} onClick={() => alterarModo('uma-vez')}>Uma vez</Button>
            <Button className="web-delivery__sound-choice" variant={config.modo === 'repetir' ? 'soft' : 'secondary'} aria-pressed={config.modo === 'repetir'} onClick={() => alterarModo('repetir')}>Repetir</Button>
          </div>
        </div>
        {!autorizado && <InlineNotice>O toque de nova corrida não está autorizado para este usuário. Peça ao responsável para habilitar em Usuários → Notificações.</InlineNotice>}
        {erro && <InlineNotice tone="danger">{erro}</InlineNotice>}
        <p className="web-delivery__sound-note">O toque é configurado neste navegador. Avisos reais dependem da disponibilidade de corridas e da liberação de áudio pelo navegador.</p>
      </div>
    </Modal>
  </>;
}
