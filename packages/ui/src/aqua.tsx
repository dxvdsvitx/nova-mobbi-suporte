import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { aquaSvg, criarAquaId, animarAqua } from './aqua-engine.mjs';
import { vincularOverlayAqua } from './aqua-overlay.mjs';
import { criarTempoAqua } from './aqua-tempo.mjs';

/** Indicador de espera. Consultas rápidas não exibem a animação. */
export function MobbiAqua({ texto = 'Carregando…', ativo = true, duracaoMinimaMs = 0, interromper = false }: { texto?: string; ativo?: boolean; duracaoMinimaMs?: number; interromper?: boolean }) {
  const [visivel, setVisivel] = useState(false);
  const [area, setArea] = useState<HTMLElement | null>(null);
  const ancora = useRef<HTMLSpanElement>(null);
  const host = useRef<HTMLSpanElement>(null);
  const camada = useRef<HTMLDivElement>(null);
  const tempo = useRef<ReturnType<typeof criarTempoAqua> | null>(null);
  useLayoutEffect(() => {
    const controle = criarTempoAqua(setVisivel);
    tempo.current = controle;
    return () => { controle.encerrar(); tempo.current = null; };
  }, []);
  useLayoutEffect(() => {
    tempo.current?.atualizar(ativo, duracaoMinimaMs, interromper);
  }, [ativo, duracaoMinimaMs, interromper]);
  useLayoutEffect(() => {
    const el = ancora.current;
    setArea(el?.closest<HTMLElement>('.mobbi-shell__content') ?? null);
  }, []);
  const destino = area?.parentElement ?? null;
  useLayoutEffect(() => {
    if (!visivel || !area || !camada.current) return;
    return vincularOverlayAqua(area, camada.current);
  }, [visivel, area]);
  useLayoutEffect(() => {
    const el = host.current;
    if (!visivel || !el) return;
    el.innerHTML = aquaSvg(criarAquaId()); // SVG estático interno, nunca dados de usuário.
    const parar = animarAqua(el, { movimentoReduzido: 'suave', inicioRapido: true });
    return () => { parar(); el.replaceChildren(); };
  }, [visivel, destino]);
  const indicador = <span className={`mb-aqua mb-aqua--pagina${visivel ? ' mb-aqua--visivel' : ''}`} role="status">
    <span ref={host} className="mb-aqua__symbol" aria-hidden="true"/>
    <span className="mb-aqua__label">{texto}</span>
  </span>;
  return <><span ref={ancora} hidden aria-hidden="true"/>{destino ? (visivel && createPortal(
    <div ref={camada} className="mb-aqua-overlay">{indicador}</div>, destino
  )) : (ativo || visivel) && indicador}</>;
}
