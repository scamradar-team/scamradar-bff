# Adaptación de cuentas

- `account.ts`: Account define la proyección pública. `readAccount(value)` retorna
  únicamente id/email/role válidos o lanza SERVICE_UNAVAILABLE; descarta hashes.
- `accounts.gateway.ts`: AccountsGateway define register/authenticate/getAccount,
  que retornan Promise<Account>, y close opcional. Credentials solo contiene email
  y password. ACCOUNTS_GATEWAY identifica el puerto en Nest. UnavailableAccountsGateway
  rechaza toda llamada cuando no hay contrato configurado.
- `grpc-accounts.gateway.ts`: GrpcAccountsGateway carga descriptor externo al
  construir y abre canal TLS o conexión local permitida. register/authenticate
  envían credenciales; getAccount usa accountId del sujeto verificado. Correlación
  e identidad viajan como metadata y la credencial interna como x-internal-token.
  `call(method,input,context,identity?)` crea metadata/deadline, ejecuta el método
  unario y proyecta la cuenta. close libera el canal. Nunca reintenta mutaciones.
  Deserializa Account directo y conserva USER=0 como valor predeterminado.
- `grpc-errors.ts`: `mapGrpcError(code,operation)` retorna PublicError sin copiar
  detalles internos, distinguiendo registro, credenciales inválidas y timeout.

Depende de config y security. El formato esperado y sus pendientes están en
`docs/accounts-gateway.md`. No hay persistencia ni hash de contraseñas en esta capa.
