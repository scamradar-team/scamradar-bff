import { createApplication } from './application';
import { loadConfig } from './config';

async function main() {
  const config = loadConfig();
  const runtime = await createApplication(config);
  await runtime.app.listen(config.port, '0.0.0.0');
  console.log('Servicio de entrada iniciado.');
  let closing = false;
  async function shutdown() {
    if (closing) return;
    closing = true;
    await runtime.close();
  }
  process.once('SIGTERM', () => { void shutdown(); });
  process.once('SIGINT', () => { void shutdown(); });
}

main().catch(() => { console.error('No se pudo iniciar el servicio. Revisa la configuración.'); process.exitCode = 1; });
