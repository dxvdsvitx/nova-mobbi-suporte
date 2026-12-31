import { createRoot } from 'react-dom/client';
import '@mobbi/ui/tokens.css';
import '@mobbi/ui/components.css';
import '@mobbi/ui/home-shell.css';
import './styles/web-shell.css';
import './styles/login.css';
import './styles/mobbi-loader.css';
import { startMobbiSplash, finishMobbiSplash } from './lib/mobbi-loader.js';
import { App } from './App';
import { prepararDesbloqueioAlarme } from './modules/pedidos/alarmeNovoPedido.mjs';
import { demoVisual } from './services/firebase-auth';
import { ModalProvider, ToastProvider } from '@mobbi/ui';

// O splash original toca apenas no boot da página, nunca na troca de formulário.
startMobbiSplash('Preparando seu acesso...');
// Desbloqueio de autoplay do alarme de pedido novo: instala listeners no boot,
// antes do render, como na Mobbi v1 (prepareOrderSoundUnlock no bootstrap).
prepararDesbloqueioAlarme();
const root = document.getElementById('root');
if (!root) throw new Error('Elemento raiz não encontrado.');
createRoot(root).render(<ToastProvider><ModalProvider><App /></ModalProvider></ToastProvider>);
window.requestAnimationFrame(() => finishMobbiSplash());

// Indicador exclusivo do terminal DEMO, sem alterar as telas do aplicativo.
if (demoVisual) {
  const marca = document.createElement('div');
  marca.className = 'web-demo-indicador';
  marca.textContent = 'DEMO · Dados fictícios';
  marca.setAttribute('role','status');
  document.body.appendChild(marca);
  const prefixarTitulo = () => { if (!document.title.startsWith('[DEMO] ')) document.title = '[DEMO] ' + document.title; };
  prefixarTitulo();
  const titulo = document.querySelector('title');
  if (titulo) new MutationObserver(prefixarTitulo).observe(titulo,{childList:true,subtree:true,characterData:true});
}

