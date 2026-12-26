'use strict';

const {
  SERVICE_STATUSES,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  ROLES,
} = require('./content');

const dateTimeFormatter = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Berlin',
});

const dateFormatter = new Intl.DateTimeFormat('de-DE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Europe/Berlin',
});

function nowIso() {
  return new Date().toISOString();
}

function formatDateTime(value) {
  if (!value) return '–';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '–';
  return `${dateTimeFormatter.format(date)} Uhr`;
}

function formatDate(value) {
  if (!value) return '–';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '–';
  return dateFormatter.format(date);
}

function formatRelative(value, reference = Date.now()) {
  if (!value) return '–';
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return '–';
  const diff = reference - time;
  if (diff < 0) return formatDateTime(value);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'gerade eben';
  if (minutes < 60) return `vor ${minutes} Min.`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'gestern';
  if (days < 7) return `vor ${days} Tagen`;
  return formatDateTime(value);
}

const STATUS_PRIORITY = ['operational', 'maintenance', 'degraded', 'outage'];

const AGGREGATE_COPY = {
  none: {
    key: 'none',
    tone: 'muted',
    label: 'Keine Dienste erfasst',
    message: 'Für die Statusseite sind noch keine Dienste eingetragen.',
  },
  operational: {
    key: 'operational',
    tone: 'ok',
    label: 'Alle Systeme betriebsbereit',
    message: 'Alle erfassten Dienste sind verfügbar.',
  },
  maintenance: {
    key: 'maintenance',
    tone: 'info',
    label: 'Wartung aktiv',
    message: 'Ein oder mehrere Dienste werden gerade gewartet.',
  },
  degraded: {
    key: 'degraded',
    tone: 'warn',
    label: 'Beeinträchtigung aktiv',
    message: 'Ein oder mehrere Dienste sind nur eingeschränkt verfügbar.',
  },
  outage: {
    key: 'outage',
    tone: 'danger',
    label: 'Störung aktiv',
    message: 'Ein oder mehrere Dienste sind derzeit nicht verfügbar.',
  },
};

function aggregateStatus(services = []) {
  if (!services.length) return AGGREGATE_COPY.none;
  let highest = 'operational';
  for (const service of services) {
    if (STATUS_PRIORITY.indexOf(service.status) > STATUS_PRIORITY.indexOf(highest)) {
      highest = service.status;
    }
  }
  return AGGREGATE_COPY[highest] || AGGREGATE_COPY.none;
}

function statusMeta(key) {
  return SERVICE_STATUSES[key] || SERVICE_STATUSES.operational;
}

function severityMeta(key) {
  return INCIDENT_SEVERITIES[key] || INCIDENT_SEVERITIES.minor;
}

function incidentStatusMeta(key) {
  return INCIDENT_STATUSES[key] || INCIDENT_STATUSES.investigating;
}

function roleMeta(key) {
  return ROLES[key] || ROLES.user;
}

function safeLocalPath(raw, fallback = '/') {
  if (typeof raw !== 'string') return fallback;
  const value = raw.trim();
  if (!value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return fallback;
  if (/[\r\n\t]/.test(value)) return fallback;
  if (value === '/login' || value === '/register' || value === '/logout') return fallback;
  return value;
}

function safeAdminReturn(raw, fallback = '/admin') {
  const value = safeLocalPath(raw, '');
  if (!value || (value !== '/admin' && !value.startsWith('/admin/') && !value.startsWith('/admin?'))) {
    return fallback;
  }
  return value;
}

function normalizeIp(value) {
  if (!value) return '';
  let ip = String(value).trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip;
}

function getInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'NN';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

module.exports = {
  nowIso,
  formatDateTime,
  formatDate,
  formatRelative,
  aggregateStatus,
  statusMeta,
  severityMeta,
  incidentStatusMeta,
  roleMeta,
  safeLocalPath,
  safeAdminReturn,
  normalizeIp,
  getInitials,
};
