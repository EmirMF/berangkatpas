import express from 'express';
import { randomUUID } from 'node:crypto';
import { fail, now, validDate, wrap } from '../../shared.js';
import { modes } from '../schedules/index.js';
import {
  JOIN_CODE_LENGTH,
  MAX_MEETUP_MEMBERS,
  MEMBER_STATUSES,
  generateJoinCode,
  normalizeJoinCode,
  sanitizeMemberForViewer,
  sortMembersByDeparture,
} from './rules.js';

function validPoint(value) {
  return value && typeof value.lat === 'number' && Number.isFinite(value.lat) && value.lat >= -90 && value.lat <= 90 &&
    typeof value.lng === 'number' && Number.isFinite(value.lng) && value.lng >= -180 && value.lng <= 180;
}

function requiredText(value, limit, field, code = 'INVALID_MEETUP') {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) {
    fail(400, code, `${field} must be 1–${limit} characters`);
  }
  return value.trim();
}

function optionalText(value, limit, field, code = 'INVALID_MEETUP') {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) {
    fail(400, code, `${field} must be 1–${limit} characters`);
  }
  return value.trim();
}

function parsePoint(value, field, code = 'INVALID_MEETUP') {
  if (!validPoint(value)) fail(400, code, `Valid ${field} coordinates are required`);
  return {
    lat: value.lat,
    lng: value.lng,
    label: optionalText(value.label, 120, `${field}.label`, code),
  };
}

function parseMode(value, code = 'INVALID_MEETUP') {
  if (!modes.includes(value)) fail(400, code, 'Unsupported travel mode');
  return value;
}

function parsePreparation(value, code = 'INVALID_MEETUP') {
  const prep = value === undefined || value === null ? 0 : value;
  if (!Number.isInteger(prep) || prep < 0 || prep > 120) {
    fail(400, code, 'preparationMinutes must be an integer from 0 to 120');
  }
  return prep;
}

function parseHideOrigin(value, fallback, code = 'INVALID_MEETUP') {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'boolean') fail(400, code, 'hideOrigin must be a boolean');
  return value;
}

function parseStatus(value, code = 'INVALID_MEMBER') {
  if (!MEMBER_STATUSES.includes(value)) {
    fail(400, code, `status must be one of ${MEMBER_STATUSES.join(', ')}`);
  }
  return value;
}

function validateMeetupCore(input) {
  if (!input || typeof input !== 'object') fail(400, 'INVALID_MEETUP', 'Invalid meetup payload');
  const title = requiredText(input.title, 80, 'title', 'INVALID_MEETUP');
  const destination = parsePoint(input.destination, 'destination', 'INVALID_MEETUP');
  if (!validDate(input.date)) fail(400, 'INVALID_MEETUP', 'date must be a valid YYYY-MM-DD');
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.arrivalTime || '')) {
    fail(400, 'INVALID_MEETUP', 'arrivalTime must be HH:mm');
  }
  return { title, destination, date: input.date, arrivalTime: input.arrivalTime };
}

function validateMemberInput(input, { defaultHideOrigin = true, allowPreparation = true } = {}) {
  if (!input || typeof input !== 'object') fail(400, 'INVALID_MEMBER', 'Invalid member payload');
  const displayName = requiredText(input.displayName, 40, 'displayName', 'INVALID_MEMBER');
  const origin = parsePoint(input.origin, 'origin', 'INVALID_MEMBER');
  const mode = parseMode(input.mode, 'INVALID_MEMBER');
  const hideOrigin = parseHideOrigin(input.hideOrigin, defaultHideOrigin, 'INVALID_MEMBER');
  const preparationMinutes = allowPreparation ? parsePreparation(input.preparationMinutes, 'INVALID_MEMBER') : 0;
  return { displayName, origin, mode, hideOrigin, preparationMinutes };
}

export function createMeetupsContext(db, cfg, { schedules, departure, history, requireUser }) {
  function inTransaction(fn) {
    db.exec('BEGIN IMMEDIATE;');
    try {
      const result = fn();
      db.exec('COMMIT;');
      return result;
    } catch (error) {
      try { db.exec('ROLLBACK;'); } catch { /* ignore rollback errors */ }
      throw error;
    }
  }

  function allocateCode() {
    for (let i = 0; i < 8; i++) {
      const code = generateJoinCode();
      const exists = db.prepare('SELECT 1 FROM meetups WHERE code=?').get(code);
      if (!exists) return code;
    }
    fail(500, 'CODE_GENERATION_FAILED', 'Unable to allocate unique join code');
  }

  function activeMeetupById(id) {
    return db.prepare('SELECT * FROM meetups WHERE id=? AND active=1').get(id) || null;
  }

  function activeMemberForUser(meetupId, userId) {
    return db.prepare('SELECT * FROM meetup_members WHERE meetup_id=? AND user_id=? AND active=1').get(meetupId, userId) || null;
  }

  function activeMembersOf(meetupId) {
    return db.prepare('SELECT * FROM meetup_members WHERE meetup_id=? AND active=1 ORDER BY created_at ASC').all(meetupId);
  }

  function requireMembership(meetupId, userId) {
    const meetup = activeMeetupById(meetupId);
    if (!meetup) fail(404, 'MEETUP_NOT_FOUND', 'Meetup not found');
    const myMember = activeMemberForUser(meetupId, userId);
    if (!myMember) fail(404, 'MEETUP_NOT_FOUND', 'Meetup not found');
    return { meetup, myMember, isHost: meetup.host_user_id === userId };
  }

  function requireHost(meetupId, userId) {
    const ctx = requireMembership(meetupId, userId);
    if (!ctx.isHost) fail(403, 'FORBIDDEN', 'Only the meetup host can perform this action');
    return ctx;
  }

  function linkedScheduleInput(meetup, member) {
    return {
      title: meetup.title,
      origin: { lat: member.origin.lat, lng: member.origin.lng, label: member.origin.label },
      destination: { lat: meetup.destination.lat, lng: meetup.destination.lng, label: meetup.destination.label },
      date: meetup.date,
      arrivalTime: meetup.arrivalTime,
      mode: member.mode,
      preparationMinutes: member.preparationMinutes ?? 0,
    };
  }

  function meetupRowToObj(row) {
    return {
      id: row.id,
      code: row.code,
      hostUserId: row.host_user_id,
      title: row.title,
      destination: { lat: row.destination_lat, lng: row.destination_lng, label: row.destination_label },
      date: row.travel_date,
      arrivalTime: row.arrival_time,
      active: Boolean(row.active),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async function computeMemberWithRecommendation(meetup, row) {
    const origin = { lat: row.origin_lat, lng: row.origin_lng, label: row.origin_label };
    let preparationMinutes = 0;
    let recommendation = null;
    let recommendationError = null;
    try {
      if (row.user_id && row.schedule_id) {
        const linked = schedules.getForUser(row.user_id, row.schedule_id);
        preparationMinutes = linked.preparationMinutes ?? 0;
        if (linked.active) {
          recommendation = await departure.getOrCreate(row.user_id, linked, meetup.date);
        } else {
          const calibration = history.getCalibration(row.user_id);
          recommendation = await departure.calculate(
            { origin, destination: meetup.destination, arrivalTime: meetup.arrivalTime, mode: row.mode, preparationMinutes },
            meetup.date,
            calibration.currentBufferMinutes,
            { calibration }
          );
        }
      } else {
        recommendation = await departure.calculate(
          { origin, destination: meetup.destination, arrivalTime: meetup.arrivalTime, mode: row.mode, preparationMinutes: 0 },
          meetup.date,
          cfg.defaultBuffer
        );
      }
    } catch (error) {
      recommendationError = {
        code: error?.code || 'RECOMMENDATION_UNAVAILABLE',
        message: error?.message || 'Estimate unavailable',
      };
    }
    return {
      id: row.id,
      userId: row.user_id,
      scheduleId: row.schedule_id,
      displayName: row.display_name,
      isHost: Boolean(row.user_id && row.user_id === meetup.hostUserId),
      origin,
      mode: row.mode,
      hideOrigin: Boolean(row.hide_origin),
      status: row.status,
      preparationMinutes,
      recommendation,
      recommendationError,
    };
  }

  async function buildMeetupDetail(meetupRow, viewerUserId) {
    const meetup = meetupRowToObj(meetupRow);
    const isHost = meetup.hostUserId === viewerUserId;
    const rows = activeMembersOf(meetup.id);
    const computed = await Promise.all(rows.map((row) => computeMemberWithRecommendation(meetup, row)));
    const sanitized = sortMembersByDeparture(
      computed.map((member) => sanitizeMemberForViewer(member, { viewerUserId, isHost }))
    );
    const mine = sanitized.find((m) => m.isMe) || null;
    return {
      id: meetup.id,
      code: meetup.code,
      title: meetup.title,
      destination: meetup.destination,
      date: meetup.date,
      arrivalTime: meetup.arrivalTime,
      isHost,
      myMemberId: mine?.id ?? null,
      myScheduleId: mine?.scheduleId ?? null,
      memberCount: sanitized.length,
      maxMembers: MAX_MEETUP_MEMBERS,
      members: sanitized,
      createdAt: meetup.createdAt,
      updatedAt: meetup.updatedAt,
    };
  }

  const router = express.Router();
  router.use(requireUser);

  router.get('/', wrap((req, res) => {
    const rows = db.prepare(`
      SELECT m.*, mm.id AS my_member_id, mm.schedule_id AS my_schedule_id,
             mm.status AS my_status, mm.mode AS my_mode,
             (SELECT COUNT(*) FROM meetup_members c WHERE c.meetup_id = m.id AND c.active = 1) AS member_count
      FROM meetups m
      JOIN meetup_members mm ON mm.meetup_id = m.id
      WHERE m.active = 1 AND mm.user_id = ? AND mm.active = 1
      ORDER BY m.travel_date ASC, m.arrival_time ASC, m.created_at DESC
    `).all(req.user.id);
    res.json({
      items: rows.map((r) => ({
        id: r.id,
        code: r.code,
        title: r.title,
        destination: { lat: r.destination_lat, lng: r.destination_lng, label: r.destination_label },
        date: r.travel_date,
        arrivalTime: r.arrival_time,
        isHost: r.host_user_id === req.user.id,
        myMemberId: r.my_member_id,
        myScheduleId: r.my_schedule_id,
        myStatus: r.my_status,
        myMode: r.my_mode,
        memberCount: Number(r.member_count),
        maxMembers: MAX_MEETUP_MEMBERS,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
      })),
    });
  }));

  router.post('/', wrap(async (req, res) => {
    const core = validateMeetupCore(req.body);
    const member = validateMemberInput(req.body, { defaultHideOrigin: true, allowPreparation: true });
    const meetupRow = inTransaction(() => {
      const meetupId = randomUUID();
      const memberId = randomUUID();
      const code = allocateCode();
      const timestamp = now();
      const schedule = schedules.createForUser(req.user.id, linkedScheduleInput(core, member));
      db.prepare(`
        INSERT INTO meetups(id,code,host_user_id,title,destination_lat,destination_lng,destination_label,travel_date,arrival_time,active,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,1,?,?)
      `).run(
        meetupId, code, req.user.id, core.title,
        core.destination.lat, core.destination.lng, core.destination.label,
        core.date, core.arrivalTime, timestamp, timestamp
      );
      db.prepare(`
        INSERT INTO meetup_members(id,meetup_id,user_id,schedule_id,display_name,origin_lat,origin_lng,origin_label,mode,hide_origin,status,active,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,'planned',1,?,?)
      `).run(
        memberId, meetupId, req.user.id, schedule.id, member.displayName,
        member.origin.lat, member.origin.lng, member.origin.label,
        member.mode, member.hideOrigin ? 1 : 0, timestamp, timestamp
      );
      return activeMeetupById(meetupId);
    });
    res.status(201).json(await buildMeetupDetail(meetupRow, req.user.id));
  }));

  router.post('/join', wrap(async (req, res) => {
    const code = normalizeJoinCode(req.body?.code);
    if (!code || code.length !== JOIN_CODE_LENGTH) {
      fail(400, 'INVALID_CODE', `Join code must be ${JOIN_CODE_LENGTH} characters`);
    }
    const member = validateMemberInput(req.body, { defaultHideOrigin: true, allowPreparation: true });
    const meetupRow = inTransaction(() => {
      const meetup = db.prepare('SELECT * FROM meetups WHERE code=? AND active=1').get(code);
      if (!meetup) fail(404, 'MEETUP_NOT_FOUND', 'Meetup with this code was not found');
      const existing = activeMemberForUser(meetup.id, req.user.id);
      if (existing) fail(409, 'ALREADY_JOINED', 'You have already joined this meetup');
      const count = db.prepare('SELECT COUNT(*) AS count FROM meetup_members WHERE meetup_id=? AND active=1').get(meetup.id).count;
      if (count >= MAX_MEETUP_MEMBERS) {
        fail(409, 'MEETUP_FULL', `Meetup has reached the maximum of ${MAX_MEETUP_MEMBERS} members`);
      }
      const core = meetupRowToObj(meetup);
      const schedule = schedules.createForUser(req.user.id, linkedScheduleInput(core, member));
      const timestamp = now();
      db.prepare(`
        INSERT INTO meetup_members(id,meetup_id,user_id,schedule_id,display_name,origin_lat,origin_lng,origin_label,mode,hide_origin,status,active,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,'planned',1,?,?)
      `).run(
        randomUUID(), meetup.id, req.user.id, schedule.id, member.displayName,
        member.origin.lat, member.origin.lng, member.origin.label,
        member.mode, member.hideOrigin ? 1 : 0, timestamp, timestamp
      );
      return meetup;
    });
    res.status(201).json(await buildMeetupDetail(meetupRow, req.user.id));
  }));

  router.get('/:id', wrap(async (req, res) => {
    const { meetup } = requireMembership(req.params.id, req.user.id);
    res.json(await buildMeetupDetail(meetup, req.user.id));
  }));

  router.put('/:id', wrap(async (req, res) => {
    const { meetup } = requireHost(req.params.id, req.user.id);
    const core = validateMeetupCore(req.body);
    const updatedRow = inTransaction(() => {
      const timestamp = now();
      db.prepare(`
        UPDATE meetups
        SET title=?, destination_lat=?, destination_lng=?, destination_label=?, travel_date=?, arrival_time=?, updated_at=?
        WHERE id=? AND active=1
      `).run(
        core.title, core.destination.lat, core.destination.lng, core.destination.label,
        core.date, core.arrivalTime, timestamp, meetup.id
      );
      const members = activeMembersOf(meetup.id);
      for (const m of members) {
        if (m.user_id && m.schedule_id) {
          const existingSchedule = schedules.getForUser(m.user_id, m.schedule_id);
          if (existingSchedule.active) {
            schedules.updateForUser(m.user_id, m.schedule_id, {
              title: core.title,
              origin: { lat: m.origin_lat, lng: m.origin_lng, label: m.origin_label },
              destination: core.destination,
              date: core.date,
              arrivalTime: core.arrivalTime,
              mode: m.mode,
              preparationMinutes: existingSchedule.preparationMinutes ?? 0,
            });
          }
        }
      }
      return activeMeetupById(meetup.id);
    });
    res.json(await buildMeetupDetail(updatedRow, req.user.id));
  }));

  router.delete('/:id', wrap((req, res) => {
    const { meetup } = requireHost(req.params.id, req.user.id);
    inTransaction(() => {
      const timestamp = now();
      const members = activeMembersOf(meetup.id);
      for (const m of members) {
        if (m.user_id && m.schedule_id) {
          schedules.deactivateForUser(m.user_id, m.schedule_id);
        }
      }
      db.prepare('UPDATE meetup_members SET active=0, updated_at=? WHERE meetup_id=? AND active=1').run(timestamp, meetup.id);
      db.prepare('UPDATE meetups SET active=0, updated_at=? WHERE id=?').run(timestamp, meetup.id);
    });
    res.status(204).end();
  }));

  router.post('/:id/guests', wrap(async (req, res) => {
    const { meetup } = requireHost(req.params.id, req.user.id);
    const guest = validateMemberInput(req.body, { defaultHideOrigin: false, allowPreparation: false });
    const row = inTransaction(() => {
      const count = db.prepare('SELECT COUNT(*) AS count FROM meetup_members WHERE meetup_id=? AND active=1').get(meetup.id).count;
      if (count >= MAX_MEETUP_MEMBERS) {
        fail(409, 'MEETUP_FULL', `Meetup has reached the maximum of ${MAX_MEETUP_MEMBERS} members`);
      }
      const id = randomUUID();
      const timestamp = now();
      db.prepare(`
        INSERT INTO meetup_members(id,meetup_id,user_id,schedule_id,display_name,origin_lat,origin_lng,origin_label,mode,hide_origin,status,active,created_at,updated_at)
        VALUES(?,?,NULL,NULL,?,?,?,?,?,?,'planned',1,?,?)
      `).run(
        id, meetup.id, guest.displayName,
        guest.origin.lat, guest.origin.lng, guest.origin.label,
        guest.mode, guest.hideOrigin ? 1 : 0, timestamp, timestamp
      );
      return db.prepare('SELECT * FROM meetup_members WHERE id=?').get(id);
    });
    const computed = await computeMemberWithRecommendation(meetupRowToObj(meetup), row);
    res.status(201).json(sanitizeMemberForViewer(computed, { viewerUserId: req.user.id, isHost: true }));
  }));

  router.patch('/:id/members/:memberId', wrap(async (req, res) => {
    const { meetup, isHost } = requireMembership(req.params.id, req.user.id);
    const target = db.prepare('SELECT * FROM meetup_members WHERE id=? AND meetup_id=? AND active=1').get(req.params.memberId, meetup.id);
    if (!target) fail(404, 'MEMBER_NOT_FOUND', 'Meetup member not found');
    const isGuest = !target.user_id;
    const isSelf = Boolean(target.user_id && target.user_id === req.user.id);
    if ((isGuest && !isHost) || (!isGuest && !isSelf)) {
      fail(403, 'FORBIDDEN', 'You do not have permission to update this member');
    }

    const body = req.body || {};
    const fields = ['displayName', 'origin', 'mode', 'hideOrigin', 'preparationMinutes', 'status'];
    if (!fields.some((k) => Object.prototype.hasOwnProperty.call(body, k))) {
      fail(400, 'INVALID_MEMBER', 'At least one updatable field is required');
    }

    const nextDisplayName = body.displayName !== undefined
      ? requiredText(body.displayName, 40, 'displayName', 'INVALID_MEMBER')
      : target.display_name;
    const nextOrigin = body.origin !== undefined
      ? parsePoint(body.origin, 'origin', 'INVALID_MEMBER')
      : { lat: target.origin_lat, lng: target.origin_lng, label: target.origin_label };
    const nextMode = body.mode !== undefined
      ? parseMode(body.mode, 'INVALID_MEMBER')
      : target.mode;
    const nextHideOrigin = body.hideOrigin !== undefined
      ? parseHideOrigin(body.hideOrigin, Boolean(target.hide_origin), 'INVALID_MEMBER')
      : Boolean(target.hide_origin);
    const nextStatus = body.status !== undefined
      ? parseStatus(body.status, 'INVALID_MEMBER')
      : target.status;
    const hasPrep = !isGuest && body.preparationMinutes !== undefined;
    const nextPrep = hasPrep ? parsePreparation(body.preparationMinutes, 'INVALID_MEMBER') : null;

    const updated = inTransaction(() => {
      const timestamp = now();
      db.prepare(`
        UPDATE meetup_members
        SET display_name=?, origin_lat=?, origin_lng=?, origin_label=?, mode=?, hide_origin=?, status=?, updated_at=?
        WHERE id=? AND meetup_id=?
      `).run(
        nextDisplayName, nextOrigin.lat, nextOrigin.lng, nextOrigin.label,
        nextMode, nextHideOrigin ? 1 : 0, nextStatus, timestamp, target.id, meetup.id
      );
      const travelChanged = body.origin !== undefined || body.mode !== undefined || hasPrep;
      if (!isGuest && target.schedule_id && travelChanged) {
        const existingSchedule = schedules.getForUser(target.user_id, target.schedule_id);
        const meetupObj = meetupRowToObj(meetup);
        schedules.updateForUser(target.user_id, target.schedule_id, {
          title: meetupObj.title,
          origin: nextOrigin,
          destination: meetupObj.destination,
          date: meetupObj.date,
          arrivalTime: meetupObj.arrivalTime,
          mode: nextMode,
          preparationMinutes: hasPrep ? nextPrep : (existingSchedule.preparationMinutes ?? 0),
        });
      }
      return db.prepare('SELECT * FROM meetup_members WHERE id=?').get(target.id);
    });

    const computed = await computeMemberWithRecommendation(meetupRowToObj(meetup), updated);
    res.json(sanitizeMemberForViewer(computed, { viewerUserId: req.user.id, isHost }));
  }));

  router.delete('/:id/members/:memberId', wrap((req, res) => {
    const { meetup, isHost } = requireMembership(req.params.id, req.user.id);
    const target = db.prepare('SELECT * FROM meetup_members WHERE id=? AND meetup_id=? AND active=1').get(req.params.memberId, meetup.id);
    if (!target) fail(404, 'MEMBER_NOT_FOUND', 'Meetup member not found');
    const isSelf = Boolean(target.user_id && target.user_id === req.user.id);
    if (isHost && isSelf) {
      fail(400, 'HOST_CANNOT_LEAVE', 'Host cannot leave the meetup; cancel the meetup instead');
    }
    if (!isHost && !isSelf) {
      fail(403, 'FORBIDDEN', 'You do not have permission to remove this member');
    }
    inTransaction(() => {
      if (target.user_id && target.schedule_id) {
        schedules.deactivateForUser(target.user_id, target.schedule_id);
      }
      db.prepare('UPDATE meetup_members SET active=0, updated_at=? WHERE id=? AND meetup_id=?').run(now(), target.id, meetup.id);
    });
    res.status(204).end();
  }));

  return { router };
}
