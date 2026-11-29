# Fixtures explícitos E2E

investigator.py construye la aplicación real con create_app(Settings) e inyecta
PolicyProvider de la revisión de investigator construida. before_complete() simula
indisponibilidad cuando se activa el control. ProviderControl valida JSON sin campos
extra; control_provider(body, authorization) exige Bearer temporal y devuelve
{simulated:true, fail:boolean}. Uvicorn ejecuta esta entrada solo en el perfil E2E.
No se incorpora a la imagen ni al Deployment normal del investigador.

nginx.conf sirve la web por 8080 con cabeceras, SPA y 404 de assets; reenvía /graphql
al Service del BFF. Web y Chromium comparten loopback. No navega enlaces de ofertas.

El administrador se prepara mediante tests/integration/admin-fixture.py del BFF,
montado en un Job de la imagen real de análisis. Su contraseña viene de un Secret
sintético del estado privado; el registro público sigue asignando USER.
