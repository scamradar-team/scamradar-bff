# Orquestación de acceso

- `credentials.ts`: `validateCredentials(value,registration)` retorna Credentials
  con correo recortado/en minúsculas y contraseña intacta. Valida formato/límites,
  rechaza campos adicionales y lanza BAD_USER_INPUT. Registro exige 12–128 caracteres;
  inicio permite 1–128. Correo máximo 254 caracteres.
- `auth.service.ts`: AuthService recibe AccountsGateway, TokenService y RequestLimiter.
  `access(input,registration,context)` valida, limita por correo, delega a cuentas y
  retorna sesión firmada. Registro solo permite resultado USER.
  `currentAccount(context)` retorna la cuenta del sujeto verificado, la conserva
  durante esa solicitud y rechaza respuestas de otra cuenta con NOT_FOUND.

No valida hashes ni conserva credenciales. Conecta GraphQL con el puerto externo
de cuentas y los controles de `security/`.
