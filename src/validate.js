// Кіріс деректерін тексеру. Әр функция { value, errors } қайтарады.

// Маңғыстау облысының шамамен шекарасы — картадан тыс нүктелерді қабылдамаймыз
const REGION = { minLat: 41.0, maxLat: 46.0, minLng: 49.0, maxLng: 56.0 };
const PHONE_RE = /^[+\d][\d\s()-]{4,19}$/;

function str(v) {
  return typeof v === 'string' ? v.trim() : '';
}

function checkLength(errors, field, value, min, max, label) {
  if (value.length < min) errors[field] = min === 1 ? `${label} міндетті` : `${label} кемінде ${min} таңба болуы керек`;
  else if (value.length > max) errors[field] = `${label} ${max} таңбадан аспауы керек`;
}

function validatePoint(body, typeCodes) {
  const errors = {};
  const value = {
    name: str(body.name),
    address: str(body.address),
    hours: str(body.hours),
    phone: str(body.phone),
    description: str(body.description),
    source: str(body.source),
    suggested_by: str(body.suggested_by),
    lat: Number(body.lat),
    lng: Number(body.lng),
    types: Array.isArray(body.types) ? [...new Set(body.types.map(String))] : [],
  };

  checkLength(errors, 'name', value.name, 2, 120, 'Атауы');
  checkLength(errors, 'address', value.address, 5, 200, 'Мекенжайы');
  checkLength(errors, 'hours', value.hours, 0, 100, 'Жұмыс уақыты');
  checkLength(errors, 'description', value.description, 0, 500, 'Сипаттама');
  checkLength(errors, 'source', value.source, 0, 200, 'Дереккөз');
  checkLength(errors, 'suggested_by', value.suggested_by, 0, 60, 'Ұсынушы аты');

  if (value.phone && !PHONE_RE.test(value.phone)) errors.phone = 'Телефон пішімі қате';

  if (!Number.isFinite(value.lat) || !Number.isFinite(value.lng)) {
    errors.location = 'Картадан орынды таңдаңыз';
  } else if (value.lat < REGION.minLat || value.lat > REGION.maxLat || value.lng < REGION.minLng || value.lng > REGION.maxLng) {
    errors.location = 'Нүкте Маңғыстау облысының аумағында болуы керек';
  }

  if (value.types.length === 0) errors.types = 'Кемінде бір қалдық түрін таңдаңыз';
  else if (value.types.some((t) => !typeCodes.includes(t))) errors.types = 'Белгісіз қалдық түрі';

  return { value, errors };
}

const COMPLAINT_REASONS = ['wrong_data', 'closed', 'other'];

function validateComplaint(body) {
  const errors = {};
  const value = { reason: str(body.reason), message: str(body.message) };
  if (!COMPLAINT_REASONS.includes(value.reason)) errors.reason = 'Шағым себебін таңдаңыз';
  checkLength(errors, 'message', value.message, value.reason === 'other' ? 5 : 0, 500, 'Хабарлама');
  return { value, errors };
}

// ЖИ тану нәтижесі: модель тапқан түр, жапсырма, сенімділік және пайдаланушы түзеткені
function validateRecognition(body, typeCodes) {
  const errors = {};
  const value = {
    type: str(body.type),
    label: str(body.label),
    confidence: Number(body.confidence),
    corrected: body.corrected === true,
  };
  if (!typeCodes.includes(value.type)) errors.type = 'Белгісіз қалдық түрі';
  checkLength(errors, 'label', value.label, 0, 100, 'Жапсырма');
  if (!Number.isFinite(value.confidence) || value.confidence < 0 || value.confidence > 1) {
    errors.confidence = 'Сенімділік 0 мен 1 аралығында болуы керек';
  }
  return { value, errors };
}

function hasErrors(errors) {
  return Object.keys(errors).length > 0;
}

module.exports = { validatePoint, validateComplaint, validateRecognition, hasErrors, REGION, COMPLAINT_REASONS };
