import { defineConfig, type PluginOption } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig(async ({ command, mode }) => {
  const lan = mode === 'lan';
  const plugins: PluginOption[] = [react()];
  if (lan) plugins.push(basicSsl());
  // Só o processo do Emulator Delivery recebe a ponte. Ao alterar esta
  // configuração, o Vite pode recarregar sem encerrar o laboratório.
  if (command === 'serve' && mode === 'mobbi-cap-local' && process.env.MOBBI_DELIVERY_LOCAL === '1') {
    const { ambientePonteDelivery, pluginDeliveryRecarregavel } = await import('../../scripts/delivery-homologacao-aberta.mjs');
    if (ambientePonteDelivery({ command, mode })) plugins.push(pluginDeliveryRecarregavel());
  }
  return {
    plugins,
    server: { strictPort: true, ...(lan ? { host: '0.0.0.0' } : {}) },
    build: { target: 'es2022' }
  };
});
