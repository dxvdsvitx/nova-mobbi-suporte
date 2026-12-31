import type {ReactNode} from 'react';
import {ICONES_LUCIDE,PALETA_NOTIFICACOES,visualDoTipo,type ElementoSvg} from './visualNotificacoes.model.mjs';

/** Identidade visual homologada dos 13 tipos de notificação.
 * Fonte única de ícones e cores: o CSS não mantém tabela divergente. */
function Elemento({ e }: { e: ElementoSvg }) {
  if (e.tag === 'path') return <path d={e.d} />;
  if (e.tag === 'rect') return <rect width={e.width} height={e.height} x={e.x} y={e.y} rx={e.rx} ry={e.ry} />;
  if (e.tag === 'circle') return <circle cx={e.cx} cy={e.cy} r={e.r} />;
  return <line x1={e.x1} x2={e.x2} y1={e.y1} y2={e.y2} />;
}

export function IconeNotificacao({ tipo }: { tipo: string }): ReactNode {
  const visual = visualDoTipo(tipo);
  if (!visual) return null;
  const paleta = PALETA_NOTIFICACOES[visual.cor];
  const elementos = ICONES_LUCIDE[visual.icone];
  return (
    <span
      className="web-notificacoes__marca"
      data-tipo={tipo}
      aria-hidden="true"
      style={{ backgroundColor: paleta.fundo, color: paleta.cor }}
    >
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {elementos.map((e, i) => <Elemento key={i} e={e} />)}
      </svg>
    </span>
  );
}