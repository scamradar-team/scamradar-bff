import { afterAll, beforeAll, expect, test } from '@jest/globals';
import { randomUUID } from 'node:crypto';
import {
  publishAnalysisEvent, startBff, testIdentity, waitForTrackingConsumer, waitForValue,
} from './tracking-helpers';

const FOLLOW = 'mutation($input:FollowDomainInput!){followDomain(input:$input){id domain createdAt}}';
const UNFOLLOW = 'mutation($input:FollowDomainInput!){unfollowDomain(input:$input){domain removed}}';
const FOLLOWED = 'query($page:PageInput){followedDomains(page:$page){nodes{id domain createdAt} pageInfo{endCursor hasNextPage}}}';
const NOTIFICATIONS = 'query($page:PageInput){notifications(page:$page){nodes{id domain message createdAt readAt} pageInfo{endCursor hasNextPage}}}';
const MARK = 'mutation($id:ID!){markNotificationRead(id:$id){id domain message createdAt readAt}}';

let api: Awaited<ReturnType<typeof startBff>>;
beforeAll(async () => {
  api = await startBff();
  await waitForTrackingConsumer();
}, 65000);
afterAll(async () => { await api?.close(); });

test('GraphQL propaga identidad, paginación y notificaciones reales de tracking', async () => {
  const owner = testIdentity();
  const second = testIdentity();
  const stranger = testIdentity();
  const ownerToken = api.tokenFor(owner);
  const secondToken = api.tokenFor(second);
  const strangerToken = api.tokenFor(stranger);
  const suffix = randomUUID().replaceAll('-', '');
  const domain = `tienda-${suffix}.example.test`;
  const extraDomain = `otro-${suffix}.example.test`;
  const forgedIdentity = JSON.stringify({ subjectId: second.id, role: 'USER', authVersion: 1 });

  const followed = await api.query(FOLLOW, { input: { domain: domain.toUpperCase() } }, ownerToken, forgedIdentity);
  expect(followed.body.errors).toBeUndefined();
  expect(followed.body.data.followDomain.domain).toBe(domain);
  const duplicate = await api.query(FOLLOW, { input: { domain } }, ownerToken);
  expect(duplicate.body.data.followDomain.id).toBe(followed.body.data.followDomain.id);
  await api.query(FOLLOW, { input: { domain: extraDomain } }, ownerToken);
  await api.query(FOLLOW, { input: { domain } }, secondToken);

  const ownerPage = await api.query(FOLLOWED, { page: { first: 1 } }, ownerToken);
  const secondPage = await api.query(FOLLOWED, { page: { first: 1 } }, secondToken);
  expect(ownerPage.body.data.followedDomains.pageInfo.hasNextPage).toBe(true);
  expect(secondPage.body.data.followedDomains.nodes).toHaveLength(1);
  const foreignCursor = secondPage.body.data.followedDomains.pageInfo.endCursor;
  const cursorError = await api.query(FOLLOWED, { page: { first: 1, after: foreignCursor } }, ownerToken);
  expect(cursorError.body.errors[0].extensions.code).toBe('BAD_USER_INPUT');
  const nextOwnerPage = await api.query(FOLLOWED, {
    page: { first: 1, after: ownerPage.body.data.followedDomains.pageInfo.endCursor },
  }, ownerToken);
  expect(nextOwnerPage.body.data.followedDomains.nodes).toHaveLength(1);
  const allOwnerDomains = await api.query(FOLLOWED, { page: { first: 10 } }, ownerToken);
  expect(allOwnerDomains.body.data.followedDomains.nodes).toHaveLength(2);
  expect(allOwnerDomains.body.data.followedDomains.nodes.filter((item: { domain: string }) => item.domain === domain)).toHaveLength(1);
  const secondDomains = await api.query(FOLLOWED, { page: { first: 10 } }, secondToken);
  expect(secondDomains.body.data.followedDomains.nodes.map((item: { domain: string }) => item.domain)).toEqual([domain]);

  const removed = await api.query(UNFOLLOW, { input: { domain: extraDomain } }, ownerToken);
  const removedAgain = await api.query(UNFOLLOW, { input: { domain: extraDomain } }, ownerToken);
  expect(removed.body.data.unfollowDomain).toEqual({ domain: extraDomain, removed: true });
  expect(removedAgain.body.data.unfollowDomain).toEqual({ domain: extraDomain, removed: false });

  await publishAnalysisEvent(owner.id, domain);
  await publishAnalysisEvent(owner.id, null);
  const ownerNotifications = await waitForValue(
    async () => api.query(NOTIFICATIONS, { page: { first: 20 } }, ownerToken),
    (response) => {
      expect(response.body.errors).toBeUndefined();
      return response.body.data.notifications.nodes.length === 2;
    },
  );
  expect(ownerNotifications.body.data.notifications.nodes.map((item: { domain: string | null }) => item.domain).sort())
    .toEqual([null, domain].sort());
  expect(ownerNotifications.body.data.notifications.nodes.every((item: { readAt: string | null }) => item.readAt === null)).toBe(true);
  const secondNotifications = await api.query(NOTIFICATIONS, { page: { first: 20 } }, secondToken);
  const strangerNotifications = await api.query(NOTIFICATIONS, { page: { first: 20 } }, strangerToken);
  expect(secondNotifications.body.data.notifications.nodes).toEqual([]);
  expect(strangerNotifications.body.data.notifications.nodes).toEqual([]);

  const privateAlert = ownerNotifications.body.data.notifications.nodes.find((item: { domain: string | null }) => item.domain === null);
  const marked = await api.query(MARK, { id: privateAlert.id }, ownerToken);
  expect(marked.body.errors).toBeUndefined();
  expect(marked.body.data.markNotificationRead).toMatchObject({
    id: privateAlert.id, domain: null, message: expect.any(String),
    createdAt: expect.any(String), readAt: expect.any(String),
  });
  const markedAgain = await api.query(MARK, { id: privateAlert.id }, ownerToken);
  expect(markedAgain.body.data.markNotificationRead.readAt).toBe(marked.body.data.markNotificationRead.readAt);
  const foreignRead = await api.query(MARK, { id: privateAlert.id }, secondToken);
  expect(foreignRead.body.errors[0].extensions.code).toBe('NOT_FOUND');
}, 60000);
