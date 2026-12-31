export function limitarAqua(rect: Pick<DOMRect, 'left'|'top'|'right'|'bottom'>, largura: number, altura: number): { left: number; top: number; width: number; height: number };
export function travarAreaAqua(area: HTMLElement): () => void;
export function vincularOverlayAqua(area: HTMLElement, overlay: HTMLElement): () => void;
