import { beforeEach, expect, test } from '@jest/globals';
import { AuthService } from '../../src/auth/auth.service';
import { validateCredentials } from '../../src/auth/credentials';
import { TokenService } from '../../src/security/token.service';
import { RequestLimiter } from '../../src/security/request-limiter';
import { AccessGuard } from '../../src/security/access.guard';
import { readAccount } from '../../src/accounts/account';
import { UnavailableAccountsGateway } from '../../src/accounts/accounts.gateway';
import { fakeAccounts, testConfig, user, admin, credentials, requestContext } from '../support/auth-fixtures';

let accounts: ReturnType<typeof fakeAccounts>;
let auth: AuthService;
const tokens = new TokenService(testConfig());
beforeEach(() => {
  accounts = fakeAccounts();
  auth = new AuthService(accounts, tokens, new RequestLimiter());
});

test('normaliza correo y conserva exactamente la contraseña', () => {
  expect(validateCredentials({ email: ' Usuario@Example.test ', password: ' clave ' }, false))
    .toEqual({ email: 'usuario@example.test', password: ' clave ' });
});
test.each([null, {}, { ...credentials, role: 'ADMIN' }, { email: 'no-correo', password: 'x' },
  { email: 'x'.repeat(255) + '@x.test', password: 'x' }, { email: user.email, password: '' },
  { email: user.email, password: 'x'.repeat(129) }, { email: 42, password: 'x' }])
  ('rechaza entrada de credenciales inválida %j', (input) => {
    expect(() => validateCredentials(input, false)).toThrow('datos');
  });
test('registro exige 12 caracteres; acceso acepta credenciales existentes', () => {
  expect(() => validateCredentials({ ...credentials, password: 'x' }, true)).toThrow();
  expect(validateCredentials({ ...credentials, password: 'x' }, false).password).toBe('x');
});
test('registro e inicio delegan credenciales sin asignar rol desde navegador', async () => {
  await expect(auth.access(credentials, true, requestContext())).resolves.toHaveProperty('accessToken');
  await expect(auth.access(credentials, false, requestContext())).resolves.toHaveProperty('accessToken');
  expect(accounts.register.mock.calls[0][0]).toEqual(credentials);
  expect(accounts.authenticate.mock.calls[0][0]).toEqual(credentials);
});
test('no emite sesión administrativa desde registro público', async () => {
  accounts.register.mockResolvedValue(admin);
  await expect(auth.access(credentials, true, requestContext())).rejects.toHaveProperty('extensions.code', 'REGISTRATION_REJECTED');
});
test('no filtra campos adicionales de cuentas', () => {
  expect(readAccount({ ...user, hashedPassword: 'dato-no-publico' })).toEqual(user);
});
test.each([null, {}, { ...user, role: 'analyst' }, { ...user, id: '' }, { ...user, email: '' }])
  ('rechaza respuestas de cuentas incompatibles', (value) => expect(() => readAccount(value)).toThrow());
test('me solo consulta el sujeto verificado y no admite una cuenta ajena', async () => {
  const context = requestContext({ identity: { subjectId: user.id, role: 'USER', correlationId: 'test', authVersion: 1 } });
  await expect(auth.currentAccount(context)).resolves.toEqual(user);
  await auth.currentAccount(context);
  expect(accounts.getAccount).toHaveBeenCalledTimes(1);
  expect(accounts.getAccount).toHaveBeenCalledWith(context.identity!, context);
  accounts.getAccount.mockResolvedValue({ ...user, id: 'ajeno' });
  await expect(auth.currentAccount({ ...context, currentAccount: undefined }))
    .rejects.toHaveProperty('extensions.code', 'NOT_FOUND');
  await expect(auth.currentAccount(requestContext())).rejects.toHaveProperty('extensions.code', 'UNAUTHENTICATED');
});
test('la guarda administrativa verifica también el rol vigente en cuentas', async () => {
  const guard = new AccessGuard(tokens, auth, new RequestLimiter());
  const context = requestContext({ authorization: `Bearer ${tokens.issue(admin).accessToken}` });
  await expect(guard.authorize('ADMIN', context)).rejects.toHaveProperty('extensions.code', 'NOT_FOUND');
  accounts.getAccount.mockResolvedValue({ ...admin, role: 'USER' });
  await expect(guard.authorize('ADMIN', requestContext({ authorization: context.authorization })))
    .rejects.toHaveProperty('extensions.code', 'FORBIDDEN');
  accounts.getAccount.mockResolvedValue(admin);
  await expect(guard.authorize('ADMIN', requestContext({ authorization: context.authorization }))).resolves.toBeUndefined();
});
test('rechaza solicitudes que ya excedieron su deadline', async () => {
  await expect(new AccessGuard(tokens, auth, new RequestLimiter()).authorize('PUBLIC', requestContext({ deadline: 0 })))
    .rejects.toHaveProperty('extensions.code', 'TIMEOUT');
});
test('sin integración no se inventan cuentas', async () => {
  const unavailable = new UnavailableAccountsGateway();
  for (const operation of [() => unavailable.register(), () => unavailable.authenticate(), () => unavailable.getAccount()]) {
    await expect(operation()).rejects.toHaveProperty('extensions.code', 'SERVICE_UNAVAILABLE');
  }
});
