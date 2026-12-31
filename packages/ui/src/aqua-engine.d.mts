export function aquaSvg(id: string): string;
export function criarAquaId(): string;
export function animarAqua(root: Element, options?: { respeitarMovimento?: boolean; movimentoReduzido?: 'parar' | 'suave'; inicioRapido?: boolean }): () => void;
