import renderer, { act } from 'react-test-renderer';
jest.mock('../src/components/Icon', () => () => null);
jest.mock('react-native-svg', () => {
  const React = require('react');
  const Stub = ({ children }) => React.createElement('Svg', null, children);
  return { __esModule: true, default: Stub, Circle: Stub };
});

import WalkabilityCard, { UNAVAILABLE_TEXT } from '../src/components/WalkabilityCard';

const dump = (el) => {
  let t;
  act(() => {
    t = renderer.create(el);
  });
  return JSON.stringify(t.toJSON());
};

const data = {
  walkability: {
    score: 56,
    label: 'Cukup',
    verifiedReportCount: 2,
    disabilityBarrierCount: 1,
    hasReports: true,
    environment: { temperatureC: 24.5, rainMm: 0, europeanAqi: 74 },
  },
  insights: { dominantIssues: [{ label: 'Tidak ada ramp akses', count: 1 }] },
  advisories: [{ level: 'warn', code: 'MODERATE', message: 'Kelayakan jalan kaki cukup terbatas' }],
};

describe('WalkabilityCard', () => {
  test('menampilkan skor, label, isu dominan, lingkungan, dan advisory', () => {
    const out = dump(<WalkabilityCard data={data} />);
    expect(out).toContain('Kelayakan trotoar');
    expect(out).toContain('"56"');
    expect(out).toContain('Cukup');
    expect(out).toContain('Tidak ada ramp akses');
    expect(out).toContain('25°C');
    expect(out).toContain('Kelayakan jalan kaki cukup terbatas');
  });

  test('StepSafe mati menampilkan banner pengganti tanpa crash', () => {
    expect(dump(<WalkabilityCard data={null} unavailable />)).toContain(UNAVAILABLE_TEXT);
    expect(dump(<WalkabilityCard data={{ walkability: null }} />)).toContain(UNAVAILABLE_TEXT);
  });

  test('tombol coba lagi hanya ada bila onRetry diberikan', () => {
    expect(dump(<WalkabilityCard data={null} unavailable />)).not.toContain('Coba lagi');
    expect(dump(<WalkabilityCard data={null} unavailable onRetry={() => {}} />)).toContain('Coba lagi');
  });

  test('tanpa laporan menampilkan pesan dari server atau pesan bawaan', () => {
    const none = { walkability: { score: 50, label: 'Cukup', verifiedReportCount: 0, hasReports: false, noReportsMessage: 'Belum ada laporan trotoar di area ini' } };
    expect(dump(<WalkabilityCard data={none} />)).toContain('Belum ada laporan trotoar di area ini');
    const bare = { walkability: { score: 50, verifiedReportCount: 0 } };
    expect(dump(<WalkabilityCard data={bare} />)).toContain('Belum ada laporan trotoar di area ini');
  });

  test('moda bukan jalan kaki tidak menampilkan skor trotoar, hanya kondisi lingkungan', () => {
    const out = dump(<WalkabilityCard data={data} walkMode={false} />);
    expect(out).toContain('Kondisi di tujuan');
    expect(out).not.toContain('Kelayakan trotoar');
    expect(out).not.toContain('dari 100');
    expect(out).toContain('25°C');
    expect(dump(<WalkabilityCard data={null} walkMode={false} unavailable />)).toBe('null');
  });

  test('keadaan memuat tidak menampilkan data lama', () => {
    expect(dump(<WalkabilityCard data={data} loading />)).toContain('Memuat');
  });
});
