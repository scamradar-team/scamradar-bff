# Autenticación de entrada · SR-T007

## Flujo implementado

1. `register` y `login` validan correo/contraseña y cuotas por IP/cuenta.
2. El gateway delega registro/autenticación a cuentas; nunca calcula o guarda hashes.
3. Se acepta únicamente una cuenta con `id`, `email`, `role` USER/ADMIN. Se descartan
   campos adicionales. El registro público solo emite sesión para USER.
4. El BFF firma HS256 con emisor, audiencia, sujeto, rol, iat, exp y jti aleatorio.
5. Cada operación privada exige Bearer válido, algoritmo permitido, firma, emisor,
   audiencia, caducidad, duración y claims mínimos. No confía en cabeceras de identidad.
6. `me` consulta exclusivamente el sujeto verificado y rechaza una respuesta de otra cuenta.
7. Toda operación ADMIN exige rol ADMIN en JWT y rol vigente obtenido de cuentas.
   Sin cuentas disponibles no se permite la operación administrativa.

La política se ejecuta en cada campo raíz del SDL, también con alias/fragments.
createCase, case y analysis delegan al adaptador Cases descrito en cases.md.
domainReports y la aceptación/reintento REST delegan a ServiceOperations.
Seguimiento y operaciones sin contrato compatible conservan indisponibilidad
explícita después de la guarda; ver services.md y service-contract-gaps.md.
Restringir revisión está implementado; no se ejecutan revisiones ni servidores ajenos.
No hay renovación/revocación de tokens o lógica de cuentas en navegador.

## Configuración

| Variable | Uso |
| --- | --- |
| `JWT_SECRET` | Obligatoria, al menos 32 bytes; generar aleatoriamente y guardar como secreto. |
| `JWT_ISSUER`, `JWT_AUDIENCE` | Por defecto scamradar-bff y scamradar-web; deben coincidir al verificar. |
| `JWT_TTL_SECONDS` | Entero 60–900; por defecto 900. |
| `PORT` | Puerto interno, por defecto 3000; Compose fija 3000. |
| `BFF_HTTP_PORT` | Puerto publicado por Compose en localhost, por defecto 3000. |
| `CORS_ORIGINS` | Orígenes exactos separados por coma; sin comodines, credenciales o rutas. |
| `NODE_ENV` | production exige orígenes HTTPS y prohíbe gRPC inseguro. |

Las variables de cuentas se detallan en `accounts-gateway.md`. La clave no tiene
valor de respaldo. No registrar solicitudes completas, JWT, contraseñas o credenciales.
Rotar la clave invalida los tokens previos; no hay registro de revocación individual.

## Límites efectivos

- Solo POST JSON; CORS permite los orígenes configurados y omite cookies.
- Cuerpo máximo 64 KiB; lotes HTTP rechazados y un único documento/operación.
- Profundidad máxima 8 y 200 campos expandidos, contando alias y fragments.
- Máximo 120 solicitudes/minuto por IP de conexión; no se confía en X-Forwarded-For.
- Login/registro comparten 5 intentos/minuto por IP y 5 por correo normalizado.
- Operaciones privadas: 120 campos raíz/minuto por sujeto. Los alias cuentan.
- Cuotas de ventana fija en memoria con máximo 10000 claves; al agotarse falla
  cerrado. **Solo una réplica**: no equivalen a cuotas distribuidas ni sobreviven reinicios.
  Tras un proxy todas las conexiones pueden compartir cuota; no habilitar confianza
  en proxies sin definir su lista confiable y revisar la estrategia de cuotas.
- Presupuesto total de llamada 10 s; cada gRPC usa el menor entre tiempo restante y 3 s.
  No se reintentan mutaciones automáticamente tras timeout.
- Errores GraphQL/HTTP saneados con código, correlación generada y retryable;
  no incluyen trazas, cuerpos originales, mensajes gRPC o valores de credenciales.

Las pruebas de acceso cubren aislamiento de `me`. La suite separada de casos
verifica propiedad entre cuentas reales; su reproducción está en cases.md.

## Estado de la entrega

Implementados servidor de entrada, credenciales, JWT, guardas, límites y adaptador
gRPC adaptado al contrato integrado por el PR #3 de analysis. El 15 de noviembre
de 2026 se verificó GraphQL → BFF → AccountService → PostgreSQL usando ese código
real y datos temporales. También se mantienen dobles unitarios, con evidencia separada.
USER se consume sin convertir roles de analista/revisor; full_name lo resuelve
el proveedor cuando se omite. No se modifican el registro público ni modelos ajenos.

El alcance funcional de SR-T007 queda verificado localmente. El servicio de cuentas
actual no ofrece TLS; la prueba usa exclusivamente una red Docker interna y la
excepción explícita de desarrollo. Producción permanece bloqueada por configuración
si se intenta usar gRPC sin TLS. El recorrido de casos se documenta en cases.md.

## Verificación del 14 de noviembre de 2026

La construcción Docker del target validation compiló y aprobó 130 pruebas, con
95,09 % de líneas, 94,52 % de ramas y 91,52 % de funciones. No se excluye código
propio. La imagen runtime arrancó como UID 1000, sin Jest ni fixtures, y se
comprobaron respuestas HTTP UNAUTHENTICATED y SERVICE_UNAVAILABLE sin cuentas.
`npm audit --omit=dev` no reportó vulnerabilidades conocidas. La auditoría completa
mantiene alertas bajas/moderadas en dependencias de desarrollo; no se confunden
con el árbol de ejecución. Estas comprobaciones no acreditan integración con analysis.

## Verificación real del 15 de noviembre de 2026

Las 130 pruebas de contrato/servidor siguen aprobadas en Docker. Se añadieron
6 pruebas separadas contra analysis del commit 327d29e y PostgreSQL 16, con las
migraciones inicial y USER aplicadas desde cero. Cubren registro y login reales,
consulta de cuenta propia, duplicados, credenciales inválidas, JWT inválido/vencido,
rol insuficiente, aislamiento entre usuarios y credencial interna incorrecta.
No se usaron cuentas existentes ni se publicaron puertos del entorno de prueba.
Reproducción y alcance de los fixtures: `docs/accounts-verification.md`.
