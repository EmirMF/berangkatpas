export class HttpError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function fail(status, code, message, details = null) {
  throw new HttpError(status, code, message, details);
}

export const nowIso = () => new Date().toISOString();

export const wrap = (handler) => (req, res, next) =>
  Promise.resolve().then(() => handler(req, res, next)).catch(next);

export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function validTime(value) {
  return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

export function validCoord(lat, lng) {
  return (
    typeof lat === 'number' && Number.isFinite(lat) && lat >= -90 && lat <= 90 &&
    typeof lng === 'number' && Number.isFinite(lng) && lng >= -180 && lng <= 180
  );
}

export function parseNumber(value) {
  if (value === undefined || value === null || value === '') return NaN;
  return Number(value);
}

export const TRAVEL_MODES = ['walk', 'motorcycle', 'car'];

export const ATTRIBUTIONS = {
  berangkatpas: 'Rekomendasi keberangkatan: BerangkatPas (OSRM / © OpenStreetMap contributors · Open-Meteo)',
  culinear: 'Data kuliner: CuliNear (K02 The Deadliners)',
  stepsafe: 'Walkability & trotoar: StepSafe (K01)',
  weatherAqi: 'Cuaca & AQI: Open-Meteo',
};
