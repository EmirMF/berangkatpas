import test from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import {
  JOIN_CODE_ALPHABET,
  JOIN_CODE_LENGTH,
  MAX_MEETUP_MEMBERS,
  generateJoinCode,
  normalizeJoinCode,
  sanitizeMemberForViewer,
  sortMembersByDeparture,
} from '../src/contexts/meetups/rules.js';

const cfg = {
  jwtSecret: 'test-secret-which-is-at-least-32-characters',
  timeoutMs: 1000,
  rainThreshold: 50,
  rainExtra: { walk: 0.2, motorcycle: 0.15, car: 0.1 },
  defaultBuffer: 10,
};

function mockFetch(url) {
  const s = String(url);
  if (s.includes('open-meteo')) {
    return Promise.resolve({
      ok: true,
      json: async () => ({
        hourly: { time: ['2026-12-25T19:00', '2026-12-26T20:00'], precipitation_probability: [20, 70] },
      }),
    });
  }
  // Vary route duration based on origin lat to test earliest-departure sorting deterministically
  if (s.includes('107.6186,-6.8722')) {
    // Farther origin: 45 min
    return Promise.resolve({ ok: true, json: async () => ({ code: 'Ok', routes: [{ duration: 2700 }] }) });
  }
  if (s.includes('107.604,-6.881')) {
    // Medium origin: 30 min
    return Promise.resolve({ ok: true, json: async () => ({ code: 'Ok', routes: [{ duration: 1800 }] }) });
  }
  // Default / closer origin: 15 min
  return Promise.resolve({ ok: true, json: async () => ({ code: 'Ok', routes: [{ duration: 900 }] }) });
}

async function fixture(fetchImpl = mockFetch) {
  const db = openDb(':memory:');
  const server = createApp({ db, cfg, fetchImpl }).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, method = 'GET', body, headers = {}) {
    const r = await fetch(base + path, {
      method,
      headers: { ...headers, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, body: r.status === 204 ? null : await r.json() };
  }
  async function register(email) {
    const res = await request('/api/v1/auth/register', 'POST', { email, password: 'password123' });
    assert.equal(res.status, 201);
    return { user: res.body.user, headers: { Authorization: `Bearer ${res.body.token}` } };
  }
  return {
    db,
    request,
    register,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      db.close();
    },
  };
}

test('meetup domain rules: code generation, normalization, privacy sanitization, and sorting', () => {
  const code = generateJoinCode();
  assert.equal(code.length, JOIN_CODE_LENGTH);
  for (const ch of code) assert.ok(JOIN_CODE_ALPHABET.includes(ch));
  assert.equal(normalizeJoinCode(' k7m-4xp '), 'K7M4XP');

  const rawMember = {
    id: 'm1',
    userId: 'u-budi',
    scheduleId: 'sched-1',
    displayName: 'Budi',
    isHost: false,
    origin: { lat: -6.87, lng: 107.61, label: 'Rumah Budi Dago' },
    mode: 'car',
    hideOrigin: true,
    status: 'planned',
    preparationMinutes: 15,
    recommendation: {
      arrivalAt: '2026-12-25T19:00:00+07:00',
      departAt: '2026-12-25T18:05:00+07:00',
      prepareAt: '2026-12-25T17:50:00+07:00',
      preparationMinutes: 15,
      routeMinutes: 45,
      weatherMinutes: 0,
      bufferMinutes: 10,
      totalMinutes: 55,
      mode: 'car',
      navigationUrl: 'https://www.openstreetmap.org/directions?route=-6.87,107.61;-6.91,107.60',
    },
  };

  // Other user (even host!) cannot see hidden origin label, coords, scheduleId, or navigationUrl
  const asOther = sanitizeMemberForViewer(rawMember, { viewerUserId: 'u-host', isHost: true });
  assert.equal(asOther.originHidden, true);
  assert.equal(asOther.originLabel, null);
  assert.equal(asOther.origin, undefined);
  assert.equal(asOther.scheduleId, undefined);
  assert.equal(asOther.recommendation.navigationUrl, undefined);

  // When hideOrigin=false, other user sees label only, never coords
  const asOtherPublic = sanitizeMemberForViewer({ ...rawMember, hideOrigin: false }, { viewerUserId: 'u-host', isHost: true });
  assert.equal(asOtherPublic.originHidden, false);
  assert.equal(asOtherPublic.originLabel, 'Rumah Budi Dago');
  assert.equal(asOtherPublic.origin, undefined);

  // Self sees full origin + scheduleId
  const asSelf = sanitizeMemberForViewer(rawMember, { viewerUserId: 'u-budi', isHost: false });
  assert.equal(asSelf.isMe, true);
  assert.deepEqual(asSelf.origin, rawMember.origin);
  assert.equal(asSelf.scheduleId, 'sched-1');

  // Sorting places earliest departAt first and failed recommendations last
  const sorted = sortMembersByDeparture([
    { displayName: 'Zaki', recommendation: null },
    { displayName: 'Andi', recommendation: { departAt: '2026-12-25T18:35:00+07:00' } },
    { displayName: 'Budi', recommendation: { departAt: '2026-12-25T18:05:00+07:00' } },
  ]);
  assert.deepEqual(sorted.map((x) => x.displayName), ['Budi', 'Andi', 'Zaki']);
});

test('meetup lifecycle: create, join by code, linked schedules, privacy, sorting, and guest management', async () => {
  const f = await fixture();
  try {
    const host = await f.register('host@example.com');
    const friend = await f.register('friend@example.com');
    const outsider = await f.register('outsider@example.com');

    // 1. Host creates meetup -> gets 6-char code + linked personal schedule
    const created = await f.request('/api/v1/meetups', 'POST', {
      title: 'Kumpul di Braga',
      destination: { lat: -6.9175, lng: 107.6096, label: 'Kopi Toko Djawa' },
      date: '2026-12-25',
      arrivalTime: '19:00',
      displayName: 'Andi',
      origin: { lat: -6.8915, lng: 107.6107, label: 'Kampus ITB' },
      mode: 'motorcycle',
      preparationMinutes: 15,
    }, host.headers);
    assert.equal(created.status, 201);
    assert.equal(created.body.code.length, 6);
    assert.equal(created.body.isHost, true);
    assert.ok(created.body.myScheduleId);
    assert.equal(created.body.members.length, 1);
    assert.equal(created.body.members[0].hideOrigin, true);
    assert.equal(created.body.members[0].recommendation.routeMinutes, 15);
    assert.equal(created.body.members[0].recommendation.departAt, '2026-12-25T18:35:00+07:00');

    // Verify linked schedule exists in host's /api/v1/schedules
    const hostSchedules = await f.request('/api/v1/schedules', 'GET', undefined, host.headers);
    assert.equal(hostSchedules.status, 200);
    assert.equal(hostSchedules.body.items.length, 1);
    assert.equal(hostSchedules.body.items[0].id, created.body.myScheduleId);
    assert.equal(hostSchedules.body.items[0].preparationMinutes, 15);

    // 2. Friend joins via code (case-insensitive with hyphen) with default hideOrigin=true
    const joined = await f.request('/api/v1/meetups/join', 'POST', {
      code: `${created.body.code.slice(0, 3).toLowerCase()}-${created.body.code.slice(3)}`,
      displayName: 'Budi',
      origin: { lat: -6.8722, lng: 107.6186, label: 'Rumah Dago Atas' },
      mode: 'car',
      preparationMinutes: 10,
    }, friend.headers);
    assert.equal(joined.status, 201);
    assert.equal(joined.body.isHost, false);
    assert.ok(joined.body.myScheduleId);
    assert.equal(joined.body.members.length, 2);

    // Budi (45m + 10m = 18:05) must be sorted BEFORE Andi (15m + 10m = 18:35)
    assert.deepEqual(joined.body.members.map((m) => m.displayName), ['Budi', 'Andi']);

    // Privacy check from friend's view: Andi's origin is hidden (default true)
    const andiFromFriend = joined.body.members.find((m) => m.displayName === 'Andi');
    assert.equal(andiFromFriend.originHidden, true);
    assert.equal(andiFromFriend.originLabel, null);
    assert.equal(andiFromFriend.origin, undefined);
    assert.equal(andiFromFriend.scheduleId, undefined);

    // Joining again is rejected with 409 ALREADY_JOINED
    const dup = await f.request('/api/v1/meetups/join', 'POST', {
      code: created.body.code,
      displayName: 'Budi',
      origin: { lat: -6.8722, lng: 107.6186 },
      mode: 'car',
    }, friend.headers);
    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'ALREADY_JOINED');

    // Outsider cannot read meetup detail (returns 404 to avoid leaking existence)
    const leak = await f.request(`/api/v1/meetups/${created.body.id}`, 'GET', undefined, outsider.headers);
    assert.equal(leak.status, 404);

    // 3. Host adds manual guest (Sari, medium 30m -> 18:20)
    const guest = await f.request(`/api/v1/meetups/${created.body.id}/guests`, 'POST', {
      displayName: 'Sari',
      origin: { lat: -6.881, lng: 107.604, label: 'Ciumbuleuit' },
      mode: 'walk',
    }, host.headers);
    assert.equal(guest.status, 201);
    assert.equal(guest.body.isGuest, true);
    assert.equal(guest.body.originLabel, 'Ciumbuleuit');
    assert.equal(guest.body.recommendation.departAt, '2026-12-25T18:20:00+07:00');

    // Non-host cannot add manual guest
    const badGuest = await f.request(`/api/v1/meetups/${created.body.id}/guests`, 'POST', {
      displayName: 'Dina',
      origin: { lat: -6.881, lng: 107.604, label: 'Ciumbuleuit' },
      mode: 'walk',
    }, friend.headers);
    assert.equal(badGuest.status, 403);

    // 4. Friend toggles hideOrigin=false & updates status to 'departed'
    const friendMemberId = joined.body.myMemberId;
    const patched = await f.request(
      `/api/v1/meetups/${created.body.id}/members/${friendMemberId}`,
      'PATCH',
      { hideOrigin: false, status: 'departed', mode: 'motorcycle' },
      friend.headers
    );
    assert.equal(patched.status, 200);
    assert.equal(patched.body.hideOrigin, false);
    assert.equal(patched.body.status, 'departed');
    assert.equal(patched.body.mode, 'motorcycle');

    // Linked schedule mode updated automatically
    const friendSched = await f.request(`/api/v1/schedules/${joined.body.myScheduleId}`, 'GET', undefined, friend.headers);
    assert.equal(friendSched.body.mode, 'motorcycle');

    // Host now sees Budi's originLabel (because hideOrigin=false), still NO lat/lng, and sees 3 members sorted Budi -> Sari -> Andi
    const detailFromHost = await f.request(`/api/v1/meetups/${created.body.id}`, 'GET', undefined, host.headers);
    assert.equal(detailFromHost.status, 200);
    assert.deepEqual(detailFromHost.body.members.map((m) => m.displayName), ['Budi', 'Sari', 'Andi']);
    const budiFromHost = detailFromHost.body.members[0];
    assert.equal(budiFromHost.originLabel, 'Rumah Dago Atas');
    assert.equal(budiFromHost.origin, undefined);
    assert.equal(budiFromHost.status, 'departed');

    // Friend viewing guest Sari sees label only, NO coordinates
    const detailFromFriend = await f.request(`/api/v1/meetups/${created.body.id}`, 'GET', undefined, friend.headers);
    const sariFromFriend = detailFromFriend.body.members.find((m) => m.displayName === 'Sari');
    assert.equal(sariFromFriend.originLabel, 'Ciumbuleuit');
    assert.equal(sariFromFriend.origin, undefined);

    // 5. Host updates meetup time/date -> all linked schedules update automatically
    const updatedMeetup = await f.request(`/api/v1/meetups/${created.body.id}`, 'PUT', {
      title: 'Kumpul Braga Rescheduled',
      destination: { lat: -6.9175, lng: 107.6096, label: 'Kopi Toko Djawa' },
      date: '2026-12-26',
      arrivalTime: '20:00',
    }, host.headers);
    assert.equal(updatedMeetup.status, 200);
    assert.equal(updatedMeetup.body.arrivalTime, '20:00');
    const friendSchedAfter = await f.request(`/api/v1/schedules/${joined.body.myScheduleId}`, 'GET', undefined, friend.headers);
    assert.equal(friendSchedAfter.body.date, '2026-12-26');
    assert.equal(friendSchedAfter.body.arrivalTime, '20:00');
    assert.equal(friendSchedAfter.body.title, 'Kumpul Braga Rescheduled');

    // 6. List meetups for friend
    const friendList = await f.request('/api/v1/meetups', 'GET', undefined, friend.headers);
    assert.equal(friendList.status, 200);
    assert.equal(friendList.body.items.length, 1);
    assert.equal(friendList.body.items[0].memberCount, 3);
    assert.equal(friendList.body.items[0].myScheduleId, joined.body.myScheduleId);

    // 7. Host cannot leave their own meetup (must delete/cancel)
    const hostLeave = await f.request(`/api/v1/meetups/${created.body.id}/members/${created.body.myMemberId}`, 'DELETE', undefined, host.headers);
    assert.equal(hostLeave.status, 400);
    assert.equal(hostLeave.body.error.code, 'HOST_CANNOT_LEAVE');

    // 8. Friend leaves -> friend's linked schedule becomes inactive
    const left = await f.request(`/api/v1/meetups/${created.body.id}/members/${friendMemberId}`, 'DELETE', undefined, friend.headers);
    assert.equal(left.status, 204);
    const friendSchedLeft = await f.request(`/api/v1/schedules/${joined.body.myScheduleId}`, 'GET', undefined, friend.headers);
    assert.equal(friendSchedLeft.body.active, false);

    // 9. Host cancels meetup -> host's linked schedule also becomes inactive
    const cancelled = await f.request(`/api/v1/meetups/${created.body.id}`, 'DELETE', undefined, host.headers);
    assert.equal(cancelled.status, 204);
    const hostSchedCancelled = await f.request(`/api/v1/schedules/${created.body.myScheduleId}`, 'GET', undefined, host.headers);
    assert.equal(hostSchedCancelled.body.active, false);
    const hostListAfter = await f.request('/api/v1/meetups', 'GET', undefined, host.headers);
    assert.equal(hostListAfter.body.items.length, 0);
  } finally {
    await f.close();
  }
});

test('meetup enforces max 10 members and degrades gracefully on single-member route failure', async () => {
  const partialFailureFetch = (url) => {
    const s = String(url);
    if (s.includes('open-meteo')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ hourly: { time: ['2026-12-25T19:00'], precipitation_probability: [10] } }),
      });
    }
    if (s.includes('107.655,-6.955')) {
      return Promise.reject(new Error('OSRM failed for this origin'));
    }
    return Promise.resolve({ ok: true, json: async () => ({ code: 'Ok', routes: [{ duration: 1200 }] }) });
  };

  const f = await fixture(partialFailureFetch);
  try {
    const host = await f.register('cap@example.com');
    const created = await f.request('/api/v1/meetups', 'POST', {
      title: 'Kumpul Besar',
      destination: { lat: -6.9175, lng: 107.6096, label: 'Braga' },
      date: '2026-12-25',
      arrivalTime: '19:00',
      displayName: 'Host',
      origin: { lat: -6.8915, lng: 107.6107, label: 'ITB' },
      mode: 'motorcycle',
    }, host.headers);
    assert.equal(created.status, 201);

    // Add 9 guests (total 10 = MAX_MEETUP_MEMBERS); last one triggers route failure
    for (let i = 1; i <= MAX_MEETUP_MEMBERS - 1; i++) {
      const origin = i === MAX_MEETUP_MEMBERS - 1
        ? { lat: -6.955, lng: 107.655, label: 'Lokasi Gangguan' }
        : { lat: -6.89 + i * 0.001, lng: 107.61, label: `Tamu ${i}` };
      const res = await f.request(`/api/v1/meetups/${created.body.id}/guests`, 'POST', {
        displayName: `Tamu ${i}`,
        origin,
        mode: 'car',
      }, host.headers);
      assert.equal(res.status, 201);
    }

    // 11th member (guest or join) is rejected with 409 MEETUP_FULL
    const overflowGuest = await f.request(`/api/v1/meetups/${created.body.id}/guests`, 'POST', {
      displayName: 'Kelebihan',
      origin: { lat: -6.89, lng: 107.61 },
      mode: 'walk',
    }, host.headers);
    assert.equal(overflowGuest.status, 409);
    assert.equal(overflowGuest.body.error.code, 'MEETUP_FULL');

    const lateUser = await f.register('late@example.com');
    const overflowJoin = await f.request('/api/v1/meetups/join', 'POST', {
      code: created.body.code,
      displayName: 'Telat Gabung',
      origin: { lat: -6.89, lng: 107.61 },
      mode: 'walk',
    }, lateUser.headers);
    assert.equal(overflowJoin.status, 409);
    assert.equal(overflowJoin.body.error.code, 'MEETUP_FULL');

    // Detail endpoint still returns 200; failed member placed at bottom with recommendationError
    const detail = await f.request(`/api/v1/meetups/${created.body.id}`, 'GET', undefined, host.headers);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.memberCount, MAX_MEETUP_MEMBERS);
    const last = detail.body.members[detail.body.members.length - 1];
    assert.equal(last.displayName, `Tamu ${MAX_MEETUP_MEMBERS - 1}`);
    assert.equal(last.recommendation, null);
    assert.equal(last.recommendationError.code, 'ROUTE_UNAVAILABLE');
    assert.ok(detail.body.members[0].recommendation.departAt);
  } finally {
    await f.close();
  }
});
