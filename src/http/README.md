# Transporte HTTP

`transport.ts` define InternalRequest con correlación y deadline internos.
`transportMiddleware(config,limiter)` retorna middleware Express para generar
correlación, no-store/nosniff, CORS exacto, POST exclusivo, cuota por IP de socket
y JSON de máximo 64 KiB. No confía en X-Forwarded-For ni identidades de cabeceras.

`transportError(error,req,res,next)` responde 400/413/429 con error saneado,
sin registrar ni reenviar el cuerpo original. Si la respuesta ya empezó no escribe.
Depende de Express, cors, AppConfig y controles de security; se monta antes de Apollo.
