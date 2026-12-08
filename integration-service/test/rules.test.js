import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWalkabilityAdvisory,
  evaluateOpeningHours,
  haversineMeters,
  labelIssue,
  labelPersona,
  rankNearbyPlaces,
} from '../src/domain/rules.js';

test('haversineMeters computes realistic Bandung distances', () => {
  const itb = { lat: -6.8915, lng: 107.6107 };
  const gedungSate = { lat: -6.9024, lng: 107.6188 };
  assert.equal(haversineMeters(itb, itb), 0);
  const dist = haversineMeters(itb, gedungSate);
  assert.ok(dist > 1300 && dist < 1700, `Expected ~1.5km, got ${dist}`);
  assert.equal(haversineMeters(itb, null), null);
});

test('evaluateOpeningHours handles normal, closing_soon, closed, and overnight hours', () => {
  assert.equal(evaluateOpeningHours('12:00', '07:00', '20:00').status, 'open');
  const soon = evaluateOpeningHours('19:40', '07:00', '20:00');
  assert.equal(soon.status, 'closing_soon');
  assert.equal(soon.minutesUntilClose, 20);
  assert.equal(evaluateOpeningHours('20:00', '07:00', '20:00').status, 'closed');
  assert.equal(evaluateOpeningHours('06:30', '07:00', '20:00').status, 'closed');

  // Overnight (18:00 - 02:00)
  assert.equal(evaluateOpeningHours('23:30', '18:00', '02:00').status, 'open');
  assert.equal(evaluateOpeningHours('01:00', '18:00', '02:00').status, 'open');
  assert.equal(evaluateOpeningHours('01:45', '18:00', '02:00').status, 'closing_soon');
  assert.equal(evaluateOpeningHours('15:00', '18:00', '02:00').status, 'closed');

  assert.equal(evaluateOpeningHours('12:00', null, null).status, 'unknown');
});

test('buildWalkabilityAdvisory covers zero reports, low walk score, issues, barriers, and AQI', () => {
  const noRep = buildWalkabilityAdvisory({
    mode: 'walk',
    walkability: { score: 90, label: 'Sangat Layak', verifiedReportCount: 0, disabilityBarrierCount: 0, environment: { europeanAqi: 30 } },
    insights: { totalVerifiedReports: 0, dominantIssues: [] },
  });
  assert.ok(noRep.some((a) => a.code === 'NO_SIDEWALK_REPORTS'));

  const risky = buildWalkabilityAdvisory({
    mode: 'walk',
    walkability: { score: 35, label: 'Kurang Layak', verifiedReportCount: 3, disabilityBarrierCount: 2, environment: { europeanAqi: 85 } },
    insights: {
      totalVerifiedReports: 3,
      dominantIssues: [
        { category: 'flooding', label: labelIssue('flooding'), count: 2 },
        { category: 'no_ramp', label: labelIssue('no_ramp'), count: 1 },
      ],
    },
  });
  const codes = new Set(risky.map((a) => a.code));
  assert.ok(codes.has('LOW_WALKABILITY_FOR_WALK'));
  assert.ok(codes.has('DOMINANT_SIDEWALK_ISSUES'));
  assert.ok(codes.has('DISABILITY_BARRIER_PRESENT'));
  assert.ok(codes.has('POOR_AIR_QUALITY'));
});

test('rankNearbyPlaces filters by distance, sorts nearest first, and respects limit', () => {
  const target = { lat: -6.8915, lng: 107.6107 };
  const places = [
    { id: 'far', lat: -6.95, lng: 107.65 },
    { id: 'mid', lat: -6.9024, lng: 107.6188 },
    { id: 'near', lat: -6.893, lng: 107.611 },
    { id: 'near2', lat: -6.896, lng: 107.613 },
  ];
  const ranked = rankNearbyPlaces(places, target, { maxDistanceMeters: 3000, limit: 2 });
  assert.deepEqual(ranked.map((p) => p.id), ['near', 'near2']);
  assert.ok(ranked[0].distanceMeters < ranked[1].distanceMeters);
});

test('labelPersona maps balita to Anak', () => {
  assert.equal(labelPersona('balita'), 'Anak');
  assert.equal(labelPersona('disabilitas'), 'Disabilitas');
  assert.equal(labelPersona('lansia'), 'Lansia');
});
