import { createRoot } from 'react-dom/client';
import '@mobbi/ui/tokens.css';
import '@mobbi/ui/components.css';
import '@mobbi/ui/home-shell.css';
import './styles/login.css';
import './modules/estabelecimentos/estabelecimentos.css';
import './styles/mobbi-loader.css';
import { startMobbiSplash, finishMobbiSplash } from './lib/mobbi-loader.js';
import { App } from './App';
import { ModalProvider, ToastProvider } from '@mobbi/ui';

// O splash original toca apenas no boot da página, nunca na troca de formulário.
startMobbiSplash('Preparando seu acesso...');
const root = document.getElementById('root');
if (!root) throw new Error('Elemento raiz não encontrado.');
createRoot(root).render(<ToastProvider><ModalProvider><App /></ModalProvider></ToastProvider>);
window.requestAnimationFrame(() => finishMobbiSplash());
