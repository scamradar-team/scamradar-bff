# Seguridad de entrada

- `identity.ts`: IdentityContext contiene sujeto/rol/correlación/versión; CallContext
  añade deadline y RequestContext IP, autorización y cuenta resuelta por solicitud.
- `token.service.ts`: TokenService recibe AppConfig. `issue(account)` retorna
  accessToken/expiresAt/account; `verify(header,correlationId)` retorna identidad
  inmutable o UNAUTHENTICATED. Usa HS256 explícito, issuer/audience, iat/exp/jti y
  duración máxima. No confía en identidad enviada fuera del JWT firmado.
- `access.guard.ts`: AccessGuard recibe tokens, AuthService y limiter.
  `authorize(level,context)` retorna Promise<void> o error; exige deadline,
  aplica cuota, autentica privados y verifica rol vigente para ADMIN.
- `request-limiter.ts`: RequestLimiter mantiene ventanas por clave en memoria.
  `consume(key,limit,now?)` incrementa sincrónicamente o lanza RATE_LIMITED con
  retryAfterSeconds; elimina ventanas vencidas y limita el número de claves.
- `errors.ts`: PublicCode y PublicError definen mensajes públicos. El constructor
  recibe código y espera opcional. `formatPublicError(error)` devuelve una forma
  saneada, conserva path/correlación y elimina extensiones o textos internos.

Las cuotas no son distribuidas. La propiedad de casos/reportes debe verificarse
también en el servicio propietario al implementar sus adaptadores.
