'use strict';

const { isEmail, normalizeEmail } = require('./validation');
const { nowIso } = require('./helpers');

const DEFAULT_COLORS = {
  color_bg: '#060914',
  color_panel: '#0c1425',
  color_blue: '#438cff',
  color_cyan: '#35e0dc',
  color_white: '#f5f8ff',
  color_muted: '#91a0b8',
};

const COLOR_KEYS = Object.keys(DEFAULT_COLORS);

const IMAGE_RULES = {
  logo: { maxBytes: 400 * 1024, pattern: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/ },
  favicon: { maxBytes: 150 * 1024, pattern: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/ },
  avatar: { maxBytes: 200 * 1024, pattern: /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/ },
};

const IMAGE_MESSAGES = {
  logo: 'Das Logo muss ein PNG-, JPG- oder WebP-Bild mit höchstens 400 KB sein.',
  favicon: 'Das Favicon muss ein PNG-, JPG- oder WebP-Bild mit höchstens 150 KB sein.',
  avatar: 'Der Avatar muss ein PNG-, JPG- oder WebP-Bild mit höchstens 200 KB sein.',
};

function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value);
}

function isHttpUrl(value) {
  if (typeof value !== 'string' || value.length > 300) return false;
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

// Prüft eine Bild-Upload-Daten-URL (aus dem Browser als Base64) auf Typ und Größe.
function validateImageDataUri(value, kind) {
  const rule = IMAGE_RULES[kind] || IMAGE_RULES.logo;
  if (typeof value !== 'string' || value === '') return { value: '', error: '' };
  if (value.length > rule.maxBytes * 2) {
    return { value: '', error: IMAGE_MESSAGES[kind] || IMAGE_MESSAGES.logo };
  }
  if (!rule.pattern.test(value)) {
    return { value: '', error: IMAGE_MESSAGES[kind] || IMAGE_MESSAGES.logo };
  }
  const base64 = value.slice(value.indexOf(',') + 1);
  const bytes = Buffer.byteLength(base64, 'base64');
  if (bytes === 0 || bytes > rule.maxBytes) {
    return { value: '', error: IMAGE_MESSAGES[kind] || IMAGE_MESSAGES.logo };
  }
  return { value, error: '' };
}

function decodeImageDataUri(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!match) return null;
  return { mime: match[1], buffer: Buffer.from(match[2], 'base64') };
}

function buildSite(settings) {
  return {
    name: settings.site_name || 'NitroNode',
    domain: settings.site_domain || 'nitronode.de',
    url: settings.site_url || '',
    tagline: 'Hosting, das Klarheit schafft.',
    description: settings.site_description || '',
    supportEmail: settings.site_contact_email || settings.support_email || '',
    contactEmail: settings.site_contact_email || settings.support_email || '',
    github: settings.site_github || '',
    owner: 'Vxlancity',
  };
}

function phoneHref(phone) {
  const cleaned = String(phone || '').replace(/[^+\d]/g, '');
  return cleaned;
}

function buildProvider(settings) {
  return {
    name: settings.legal_company || '',
    street: settings.legal_street || '',
    city: settings.legal_city || '',
    country: settings.legal_country || 'Deutschland',
    phoneDisplay: settings.legal_phone || '',
    phoneHref: phoneHref(settings.legal_phone),
    email: settings.legal_email || '',
    centralContactEmail: settings.legal_contact_email || settings.site_contact_email || '',
    hostingProvider: settings.legal_hosting || '',
  };
}

function themeCss(settings) {
  const colors = COLOR_KEYS.map((key) => {
    const value = isHexColor(settings[key]) ? settings[key] : DEFAULT_COLORS[key];
    const cssVar = {
      color_bg: '--bg',
      color_panel: '--panel',
      color_blue: '--blue',
      color_cyan: '--cyan',
      color_white: '--white',
      color_muted: '--muted',
    }[key];
    return `${cssVar}:${value}`;
  });
  return `:root{${colors.join(';')}}\n`;
}

function text(body, key) {
  const value = body && typeof body[key] === 'string' ? body[key] : '';
  return value.replace(/\u0000/g, '').trim();
}

function lines(body, key) {
  const raw = body && body[key];
  if (Array.isArray(raw)) return raw.map((value) => (typeof value === 'string' ? value.replace(/\u0000/g, '').trim() : ''));
  if (typeof raw === 'string') return [raw.replace(/\u0000/g, '').trim()];
  return [];
}

function validateWebsite(body, current = {}) {
  const values = {
    site_name: text(body, 'site_name'),
    site_description: text(body, 'site_description'),
    site_contact_email: normalizeEmail(text(body, 'site_contact_email')),
    site_github: text(body, 'site_github'),
  };
  for (const key of COLOR_KEYS) {
    const raw = text(body, key).toLowerCase();
    values[key] = raw || DEFAULT_COLORS[key];
  }
  const logoInput = body && typeof body.logo_data === 'string' ? body.logo_data.trim() : '';
  const faviconInput = body && typeof body.favicon_data === 'string' ? body.favicon_data.trim() : '';
  const removeLogo = text(body, 'remove_logo') === '1';
  const removeFavicon = text(body, 'remove_favicon') === '1';
  values.logo_data = logoInput || (removeLogo ? '' : current.logo_data || '');
  values.favicon_data = faviconInput || (removeFavicon ? '' : current.favicon_data || '');

  const errors = {};
  if (values.site_name.length < 2) errors.site_name = 'Der Seitenname muss mindestens 2 Zeichen lang sein.';
  else if (values.site_name.length > 60) errors.site_name = 'Der Seitenname darf höchstens 60 Zeichen lang sein.';
  else if (/[\u0000-\u001f\u007f<>]/.test(values.site_name)) errors.site_name = 'Der Seitenname enthält nicht erlaubte Zeichen.';

  if (values.site_description.length < 10) errors.site_description = 'Die Kurzbeschreibung muss mindestens 10 Zeichen lang sein.';
  else if (values.site_description.length > 320) errors.site_description = 'Die Kurzbeschreibung darf höchstens 320 Zeichen lang sein.';

  if (!isEmail(values.site_contact_email)) errors.site_contact_email = 'Bitte gib eine gültige Kontaktadresse an.';
  if (values.site_github && !isHttpUrl(values.site_github)) {
    errors.site_github = 'Bitte gib einen vollständigen Link mit https:// an oder lass das Feld leer.';
  }
  for (const key of COLOR_KEYS) {
    if (!isHexColor(values[key])) errors[key] = 'Bitte einen gültigen Hex-Farbwert angeben (z. B. #438cff).';
  }
  if (logoInput) {
    const check = validateImageDataUri(logoInput, 'logo');
    if (check.error) errors.logo_data = check.error;
  }
  if (faviconInput) {
    const check = validateImageDataUri(faviconInput, 'favicon');
    if (check.error) errors.favicon_data = check.error;
  }
  return { values, errors };
}

function validateLegal(body) {
  const values = {
    legal_company: text(body, 'legal_company'),
    legal_street: text(body, 'legal_street'),
    legal_city: text(body, 'legal_city'),
    legal_country: text(body, 'legal_country') || 'Deutschland',
    legal_phone: text(body, 'legal_phone'),
    legal_email: normalizeEmail(text(body, 'legal_email')),
    legal_contact_email: normalizeEmail(text(body, 'legal_contact_email')),
    legal_hosting: text(body, 'legal_hosting'),
  };
  const errors = {};
  if (values.legal_company.length < 2) errors.legal_company = 'Bitte gib die Firma bzw. den Namen an.';
  else if (values.legal_company.length > 100) errors.legal_company = 'Der Name darf höchstens 100 Zeichen lang sein.';
  if (values.legal_street.length < 2) errors.legal_street = 'Bitte gib Straße und Hausnummer an.';
  else if (values.legal_street.length > 120) errors.legal_street = 'Die Straße darf höchstens 120 Zeichen lang sein.';
  if (values.legal_city.length < 2) errors.legal_city = 'Bitte gib PLZ und Ort an.';
  else if (values.legal_city.length > 80) errors.legal_city = 'Der Ort darf höchstens 80 Zeichen lang sein.';
  if (values.legal_country.length < 2 || values.legal_country.length > 60) errors.legal_country = 'Bitte gib das Land an.';
  if (values.legal_phone && !/^[+\d][\d\s/().-]{2,38}$/.test(values.legal_phone)) {
    errors.legal_phone = 'Bitte gib eine gültige Telefonnummer an oder lass das Feld leer.';
  }
  if (!isEmail(values.legal_email)) errors.legal_email = 'Bitte gib eine gültige E-Mail-Adresse an.';
  if (!isEmail(values.legal_contact_email)) errors.legal_contact_email = 'Bitte gib eine gültige zentrale Kontaktadresse an.';
  if (values.legal_hosting.length > 120) errors.legal_hosting = 'Der Hosting-Anbieter darf höchstens 120 Zeichen lang sein.';
  return { values, errors };
}

function validateContent(body, { includeServices = true } = {}) {
  const legal = validateLegal(body);
  const values = {
    ...legal.values,
    announcement_on: text(body, 'announcement_on') === '1' ? '1' : '0',
    announcement: text(body, 'announcement'),
    team: [],
    services: includeServices ? [] : undefined,
  };
  const errors = { ...legal.errors };

  if (values.announcement.length > 240) errors.announcement = 'Der Hinweis darf höchstens 240 Zeichen lang sein.';
  if (values.announcement_on === '1' && values.announcement.length === 0) {
    errors.announcement = 'Bitte gib einen Hinweistext ein oder schalte den Hinweisbalken aus.';
  }

  const teamNames = lines(body, 'team_name');
  const teamRoles = lines(body, 'team_role');
  const teamAreas = lines(body, 'team_area');
  const teamAvatars = lines(body, 'team_avatar');
  const teamIds = lines(body, 'team_id');
  const count = teamNames.length;
  if (count > 30) errors.team = 'Es können höchstens 30 Teammitglieder angelegt werden.';
  for (let i = 0; i < Math.min(count, 30); i += 1) {
    const name = (teamNames[i] || '').trim();
    const role = (teamRoles[i] || '').trim();
    const area = (teamAreas[i] || '').trim();
    const avatarInput = (teamAvatars[i] || '').trim();
    if (!name && !role && !area && !avatarInput) continue; // leere Zeile überspringen
    if (name.length < 2) errors[`team_${i}_name`] = 'Bitte gib einen Namen mit mindestens 2 Zeichen an.';
    else if (name.length > 60) errors[`team_${i}_name`] = 'Der Name darf höchstens 60 Zeichen lang sein.';
    if (role.length < 2) errors[`team_${i}_role`] = 'Bitte gib eine Rolle an.';
    else if (role.length > 60) errors[`team_${i}_role`] = 'Die Rolle darf höchstens 60 Zeichen lang sein.';
    if (area.length > 80) errors[`team_${i}_area`] = 'Die Aufgabe darf höchstens 80 Zeichen lang sein.';
    let avatar = avatarInput;
    if (avatarInput) {
      const check = validateImageDataUri(avatarInput, 'avatar');
      if (check.error) errors[`team_${i}_avatar`] = check.error;
      else avatar = check.value;
    }
    if (typeof teamIds[i] === 'string' && !/^\d{0,10}$/.test(teamIds[i])) teamIds[i] = '';
    if (avatarInput) values.team.push({ id: teamIds[i] || '', name, role, area, avatar });
    else values.team.push({ id: teamIds[i] || '', name, role, area, avatar: teamAvatars[i] === '' && teamIds[i] ? 'keep' : '' });
  }

  const serviceNames = includeServices ? lines(body, 'service_name') : [];
  const serviceUrls = includeServices ? lines(body, 'service_url') : [];
  const serviceSorts = includeServices ? lines(body, 'service_sort') : [];
  const serviceIds = includeServices ? lines(body, 'service_id') : [];
  const serviceCount = serviceNames.length;
  if (serviceCount > 50) errors.services = 'Es können höchstens 50 Statusdienste angelegt werden.';
  for (let i = 0; i < Math.min(serviceCount, 50); i += 1) {
    const name = (serviceNames[i] || '').trim();
    const url = (serviceUrls[i] || '').trim();
    const sort = (serviceSorts[i] || '').trim() || String((i + 1) * 10);
    const id = (serviceIds[i] || '').trim();
    if (!name) continue;
    if (name.length < 2) errors[`service_${i}_name`] = 'Bitte gib einen Namen mit mindestens 2 Zeichen an.';
    else if (name.length > 80) errors[`service_${i}_name`] = 'Der Name darf höchstens 80 Zeichen lang sein.';
    if (url && !isHttpUrl(url)) errors[`service_${i}_url`] = 'Bitte einen vollständigen Link mit https:// angeben oder leer lassen.';
    if (!/^\d{1,4}$/.test(sort)) errors[`service_${i}_sort`] = 'Reihenfolge muss eine Zahl zwischen 0 und 9999 sein.';
    if (id && !/^\d{1,10}$/.test(id)) errors[`service_${i}_id`] = 'Ungültige Dienst-Nummer.';
    values.services.push({ id, name, url, sort_order: sort });
  }

  return { values, errors };
}

function applyWebsiteSettings(db, values) {
  const pairs = {
    site_name: values.site_name,
    site_description: values.site_description,
    site_contact_email: values.site_contact_email,
    support_email: values.site_contact_email,
    site_github: values.site_github,
    logo_data: values.logo_data || '',
    favicon_data: values.favicon_data || '',
  };
  for (const key of COLOR_KEYS) pairs[key] = values[key];
  for (const [key, value] of Object.entries(pairs)) {
    db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(key, String(value), nowIso());
  }
}

function applyContentSettings(db, values) {
  const pairs = {
    announcement_on: values.announcement_on,
    announcement: values.announcement,
    legal_company: values.legal_company,
    legal_street: values.legal_street,
    legal_city: values.legal_city,
    legal_country: values.legal_country,
    legal_phone: values.legal_phone,
    legal_email: values.legal_email,
    legal_contact_email: values.legal_contact_email,
    legal_hosting: values.legal_hosting,
  };
  for (const [key, value] of Object.entries(pairs)) {
    db.prepare(
      `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    ).run(key, String(value || ''), nowIso());
  }
  applyTeam(db, values.team || []);
  if (Array.isArray(values.services)) applyServices(db, values.services);
}

function applyTeam(db, members) {
  const now = nowIso();
  const existing = db.prepare('SELECT * FROM team_members ORDER BY sort_order ASC, id ASC').all();
  const byId = new Map(existing.map((row) => [String(row.id), row]));
  const keptIds = [];
  let sort = 10;
  for (const member of members) {
    const avatarRaw = member.avatar === 'keep' && byId.get(String(member.id)) ? byId.get(String(member.id)).avatar : member.avatar || '';
    const avatar = avatarRaw === 'keep' ? '' : avatarRaw;
    if (member.id && byId.has(String(member.id))) {
      db.prepare(
        `UPDATE team_members SET name = ?, role = ?, area = ?, avatar = ?, sort_order = ?, updated_at = ? WHERE id = ?`
      ).run(member.name, member.role, member.area || '', avatar, sort, now, byId.get(String(member.id)).id);
      keptIds.push(byId.get(String(member.id)).id);
    } else {
      const result = db
        .prepare(
          `INSERT INTO team_members (name, role, area, avatar, sort_order, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(member.name, member.role, member.area || '', avatar, sort, now, now);
      keptIds.push(Number(result.lastInsertRowid));
    }
    sort += 10;
  }
  for (const row of existing) {
    if (!keptIds.includes(row.id)) db.prepare('DELETE FROM team_members WHERE id = ?').run(row.id);
  }
}

function applyServices(db, services) {
  const now = nowIso();
  const existing = db.prepare('SELECT * FROM services ORDER BY sort_order ASC, id ASC').all();
  const byId = new Map(existing.map((row) => [String(row.id), row]));
  const keptIds = [];
  for (const service of services) {
    if (service.id && byId.has(String(service.id))) {
      const current = byId.get(String(service.id));
      db.prepare(
        `UPDATE services SET name = ?, url = ?, sort_order = ?, updated_at = ? WHERE id = ?`
      ).run(service.name, service.url || '', Number(service.sort_order), now, current.id);
      keptIds.push(current.id);
    } else {
      const result = db
        .prepare(
          `INSERT INTO services (name, category, description, status, note, url, sort_order, created_at, updated_at)
           VALUES (?, 'Plattform', '', 'operational', '', ?, ?, ?, ?)`
        )
        .run(service.name, service.url || '', Number(service.sort_order), now, now);
      keptIds.push(Number(result.lastInsertRowid));
    }
  }
  for (const row of existing) {
    if (!keptIds.includes(row.id)) db.prepare('DELETE FROM services WHERE id = ?').run(row.id);
  }
}

function readSiteValues(db, data) {
  const settings = data.readSettings(db);
  return {
    settings,
    website: {
      site_name: settings.site_name,
      site_description: settings.site_description,
      site_contact_email: settings.site_contact_email || settings.support_email,
      site_github: settings.site_github,
      logo_data: settings.logo_data || '',
      favicon_data: settings.favicon_data || '',
      ...Object.fromEntries(COLOR_KEYS.map((key) => [key, isHexColor(settings[key]) ? settings[key] : DEFAULT_COLORS[key]])),
    },
    content: {
      announcement_on: settings.announcement_on === '1' ? '1' : '0',
      announcement: settings.announcement || '',
      legal_company: settings.legal_company || '',
      legal_street: settings.legal_street || '',
      legal_city: settings.legal_city || '',
      legal_country: settings.legal_country || 'Deutschland',
      legal_phone: settings.legal_phone || '',
      legal_email: settings.legal_email || '',
      legal_contact_email: settings.legal_contact_email || '',
      legal_hosting: settings.legal_hosting || '',
      team: data.listTeam(db),
      services: data.listServices(db),
    },
  };
}

module.exports = {
  DEFAULT_COLORS,
  COLOR_KEYS,
  IMAGE_RULES,
  isHexColor,
  isHttpUrl,
  validateImageDataUri,
  decodeImageDataUri,
  buildSite,
  buildProvider,
  themeCss,
  validateWebsite,
  validateLegal,
  validateContent,
  applyWebsiteSettings,
  applyContentSettings,
  applyTeam,
  applyServices,
  readSiteValues,
};
