import { expect, jest, test } from '@jest/globals';
import { TrackingOperations } from '../../src/tracking/operations';
import { createTrackingGateway, UnavailableTrackingGateway, type TrackingGateway } from '../../src/tracking/gateway';
import { requestContext, testConfig } from '../support/auth-fixtures';
import { PublicError } from '../../src/security/errors';

const identity = { subjectId: 'propietario', role: 'USER' as const, authVersion: 1 as const, correlationId: 'traza' };
const row = { id: 'f1', domain: 'example.test', createdAt: '2026-11-27T00:00:00.000Z' };
const notice = { ...row, message: 'Aviso', readAt: null };
function setup() {
  const gateway = { call: jest.fn<TrackingGateway['call']>(), close: jest.fn<TrackingGateway['close']>().mockResolvedValue(undefined) };
  return { gateway, operations: new TrackingOperations(gateway), context: requestContext({ identity }) };
}
test('las cinco operaciones delegan entradas mínimas con identidad verificada', async () => {
  const { gateway, operations, context } = setup();
  gateway.call.mockResolvedValue(row);
  expect(await operations.execute('followDomain', { input: { domain: 'example.test' } }, context)).toEqual(row);
  expect(gateway.call).toHaveBeenLastCalledWith('FollowDomain', { domain: 'example.test' }, identity, context.deadline);
  gateway.call.mockResolvedValue({ domain: 'example.test', removed: true });
  expect(await operations.execute('unfollowDomain', { input: { domain: 'example.test' } }, context)).toEqual({ domain: 'example.test', removed: true });
  gateway.call.mockResolvedValue({ nodes: [row], pageInfo: { endCursor: null, hasNextPage: false } });
  await operations.execute('followedDomains', {}, context);
  expect(gateway.call).toHaveBeenLastCalledWith('ListFollowedDomains', { page: { first: 20 } }, identity, context.deadline);
  gateway.call.mockResolvedValue({ nodes: [notice], pageInfo: { endCursor: null, hasNextPage: false } });
  await operations.execute('notifications', {}, context);
  expect(gateway.call).toHaveBeenLastCalledWith('ListNotifications', { page: { first: 20 } }, identity, context.deadline);
});
test('marcar devuelve el aviso completo y la fecha persistida, sin paginar toda la colección', async () => {
  const { gateway, operations, context } = setup();
  gateway.call.mockResolvedValueOnce(notice).mockResolvedValueOnce({ id: row.id, readAt: row.createdAt });
  expect(await operations.execute('markNotificationRead', { id: row.id }, context)).toEqual({ ...notice, readAt: row.createdAt });
  expect(gateway.call.mock.calls.map(([method]) => method)).toEqual(['GetNotification', 'MarkNotificationRead']);
});
test('un aviso ajeno o un ID incorrecto no provoca el marcado', async () => {
  const { gateway, operations, context } = setup();
  gateway.call.mockRejectedValueOnce(new PublicError('NOT_FOUND'));
  await expect(operations.execute('markNotificationRead', { id: 'ajeno' }, context)).rejects.toMatchObject({ extensions: { code: 'NOT_FOUND' } });
  expect(gateway.call).toHaveBeenCalledTimes(1);
  gateway.call.mockResolvedValue({ ...notice, id: 'otro' });
  await expect(operations.execute('markNotificationRead', { id: row.id }, context)).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });
});
test('rechaza operaciones sin sesión, vencidas o desconocidas', async () => {
  const { gateway, operations, context } = setup();
  await expect(operations.execute('notifications', {}, requestContext())).rejects.toMatchObject({ extensions: { code: 'UNAUTHENTICATED' } });
  await expect(operations.execute('notifications', {}, { ...context, deadline: 0 })).rejects.toMatchObject({ extensions: { code: 'TIMEOUT' } });
  await expect(operations.execute('otra', {}, context)).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });
  expect(gateway.call).not.toHaveBeenCalled();
  await operations.close(); expect(gateway.close).toHaveBeenCalledTimes(1);
});
test('sin configuración el adaptador no simula resultados', async () => {
  const gateway = createTrackingGateway(testConfig());
  expect(gateway).toBeInstanceOf(UnavailableTrackingGateway);
  await expect(gateway.call('ListNotifications', {}, identity, Date.now() + 1000)).rejects.toMatchObject({ extensions: { code: 'SERVICE_UNAVAILABLE' } });
  await gateway.close();
});
