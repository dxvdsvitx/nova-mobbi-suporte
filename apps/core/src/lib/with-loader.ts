import { hideMobbiLoading, showMobbiLoading } from './mobbi-loader.js';

/** Não mostra overlay para tarefas rápidas. Nada é salvo no navegador. */
export async function withMobbiLoading<T>(operation: () => Promise<T>, label: string): Promise<T> {
  const timer = window.setTimeout(() => showMobbiLoading(label), 220);
  try {
    return await operation();
  } finally {
    window.clearTimeout(timer);
    hideMobbiLoading(true);
  }
}
