import { randomBytes } from 'node:crypto';

export const MAX_MEETUP_MEMBERS = 10;
export const MEMBER_STATUSES = ['planned', 'departed', 'arrived'];
export const JOIN_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const JOIN_CODE_LENGTH = 6;

export function generateJoinCode(randomBytesFn = randomBytes) {
  const bytes = randomBytesFn(JOIN_CODE_LENGTH);
  let out = '';
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) {
    out += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
  }
  return out;
}

export function normalizeJoinCode(value) {
  if (typeof value !== 'string') return '';
  return value.toUpperCase().replace(/[\s-]+/g, '').trim();
}

export function pickSafeRecommendation(rec) {
  if (!rec) return null;
  return {
    arrivalAt: rec.arrivalAt,
    departAt: rec.departAt,
    prepareAt: rec.prepareAt,
    preparationMinutes: rec.preparationMinutes ?? 0,
    routeMinutes: rec.routeMinutes,
    weatherMinutes: rec.weatherMinutes,
    bufferMinutes: rec.bufferMinutes,
    totalMinutes: rec.totalMinutes,
    rainProbability: rec.rainProbability ?? null,
    mode: rec.mode,
    estimate: rec.estimate ?? null,
    source: rec.source ?? null,
  };
}

export function sanitizeMemberForViewer(member, { viewerUserId, isHost }) {
  const isMe = Boolean(member.userId && member.userId === viewerUserId);
  const isGuest = !member.userId;
  const canSeeCoords = isMe || (isGuest && Boolean(isHost));
  const canSeeOriginLabel = canSeeCoords || !member.hideOrigin;
  return {
    id: member.id,
    displayName: member.displayName,
    isHost: Boolean(member.isHost),
    isMe,
    isGuest,
    mode: member.mode,
    status: member.status,
    hideOrigin: Boolean(member.hideOrigin),
    originHidden: !canSeeOriginLabel,
    originLabel: canSeeOriginLabel ? (member.origin?.label ?? null) : null,
    ...(canSeeCoords ? { origin: member.origin } : {}),
    ...(isMe ? { scheduleId: member.scheduleId ?? null, preparationMinutes: member.preparationMinutes ?? 0 } : {}),
    recommendation: pickSafeRecommendation(member.recommendation),
    recommendationError: member.recommendationError ?? null,
  };
}

export function sortMembersByDeparture(members) {
  return [...members].sort((a, b) => {
    const aDep = a.recommendation?.departAt || null;
    const bDep = b.recommendation?.departAt || null;
    if (aDep && bDep && aDep !== bDep) return aDep.localeCompare(bDep);
    if (aDep && !bDep) return -1;
    if (!aDep && bDep) return 1;
    return String(a.displayName || '').localeCompare(String(b.displayName || ''), 'id');
  });
}
