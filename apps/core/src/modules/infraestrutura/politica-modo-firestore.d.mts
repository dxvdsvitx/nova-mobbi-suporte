import type { Firestore } from 'firebase/firestore';
import type { PoliticaModo, ModoOperacional } from '@mobbi/fundacao/modo';

export const CAMINHO_POLITICA: string;
export type AlteracaoPolitica = { modo: ModoOperacional; versaoEsperada: number; motivo: string; eventoId: string };
export function lerPoliticaModo(db: Firestore): Promise<PoliticaModo | null>;
export function transacionarPoliticaModo(db: Firestore, atorUid: string, args: AlteracaoPolitica): Promise<void>;
