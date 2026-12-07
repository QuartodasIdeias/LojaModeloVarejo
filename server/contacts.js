import crypto from 'node:crypto';
import { sanitizeText, signCrossChannelToken, verifyCrossChannelToken } from './security.js';

function makeContactCode() {
  const num = crypto.randomInt(1000, 9999);
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const l1 = letters[crypto.randomInt(0, letters.length)];
  const l2 = letters[crypto.randomInt(0, letters.length)];
  return `LM-${l1}${l2}${num}`;
}

export function getOrCreateSiteContact(db, siteSessionId, displayName = 'Visitante') {
  const sid = sanitizeText(siteSessionId, 120);
  if (!sid) throw new Error('siteSessionId obrigatório');

  let contact = db.prepare('SELECT * FROM unified_contacts WHERE site_session_id = ?').get(sid);
  if (contact) return contact;

  const now = Date.now();
  const code = makeContactCode();
  const info = db.prepare(`
    INSERT INTO unified_contacts (
      contact_code, display_name, site_session_id, last_channel, last_seen_at, created_at
    ) VALUES (?, ?, ?, 'site', ?, ?)
  `).run(code, sanitizeText(displayName, 80) || 'Visitante', sid, now, now);

  contact = db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(info.lastInsertRowid);
  return contact;
}

export function resolveCrossChannelToken(db, token, siteSessionId, secret) {
  const payload = verifyCrossChannelToken(token, secret);
  if (!payload) return null;

  let contact = null;
  if (payload.contactId) {
    contact = db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(Number(payload.contactId));
  }
  if (!contact && payload.igUserId) {
    contact = db.prepare('SELECT * FROM unified_contacts WHERE ig_user_id = ?').get(String(payload.igUserId));
  }
  if (!contact && payload.contactCode) {
    contact = db.prepare('SELECT * FROM unified_contacts WHERE contact_code = ?').get(String(payload.contactCode));
  }
  if (!contact) return null;

  const sid = sanitizeText(siteSessionId, 120);
  if (sid && contact.site_session_id !== sid) {
    // Se havia um contato temporário só dessa sessão sem mensagens, pode manter ou atualizar
    db.prepare('UPDATE unified_contacts SET site_session_id = ?, last_seen_at = ? WHERE id = ?')
      .run(sid, Date.now(), contact.id);
    contact = db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(contact.id);
  }
  return contact;
}

export function upsertSocialContact(db, { channel = 'instagram', externalId, username = '', displayName = '', refCode = '' }) {
  const extId = sanitizeText(externalId, 120);
  const now = Date.now();
  let contact = null;

  // 1. Se veio refCode (ex: ig.me/m/lojamodelooqdi?ref=LM-AB1234), vincula ao contato do site
  if (refCode) {
    const cleanRef = sanitizeText(refCode, 40).toUpperCase();
    contact = db.prepare('SELECT * FROM unified_contacts WHERE contact_code = ?').get(cleanRef);
    if (contact) {
      if (channel === 'instagram' && extId) {
        db.prepare('UPDATE unified_contacts SET ig_user_id = ?, ig_username = COALESCE(NULLIF(?, \'\'), ig_username), last_channel = ?, last_seen_at = ? WHERE id = ?')
          .run(extId, sanitizeText(username, 80), channel, now, contact.id);
      } else if (channel === 'facebook' && extId) {
        db.prepare('UPDATE unified_contacts SET fb_user_id = ?, last_channel = ?, last_seen_at = ? WHERE id = ?')
          .run(extId, channel, now, contact.id);
      }
      return db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(contact.id);
    }
  }

  // 2. Busca por externalId
  if (channel === 'instagram' && extId) {
    contact = db.prepare('SELECT * FROM unified_contacts WHERE ig_user_id = ?').get(extId);
  } else if (channel === 'facebook' && extId) {
    contact = db.prepare('SELECT * FROM unified_contacts WHERE fb_user_id = ?').get(extId);
  }

  if (contact) {
    db.prepare(`
      UPDATE unified_contacts
      SET display_name = COALESCE(NULLIF(?, ''), display_name),
          ig_username = COALESCE(NULLIF(?, ''), ig_username),
          last_channel = ?,
          last_seen_at = ?
      WHERE id = ?
    `).run(sanitizeText(displayName, 80), sanitizeText(username, 80), channel, now, contact.id);
    return db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(contact.id);
  }

  // 3. Cria novo contato unificado
  const code = makeContactCode();
  const info = db.prepare(`
    INSERT INTO unified_contacts (
      contact_code, display_name, ig_user_id, ig_username, fb_user_id, last_channel, last_seen_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    code,
    sanitizeText(displayName, 80) || (username ? `@${sanitizeText(username, 60)}` : 'Cliente Instagram'),
    channel === 'instagram' ? extId : '',
    channel === 'instagram' ? sanitizeText(username, 80) : '',
    channel === 'facebook' ? extId : '',
    channel,
    now,
    now
  );
  return db.prepare('SELECT * FROM unified_contacts WHERE id = ?').get(info.lastInsertRowid);
}

export function appendMessage(db, { contactId, channel = 'site', direction = 'in', senderName = '', body, metadata = {} }) {
  const cleanBody = sanitizeText(body, 2000);
  if (!cleanBody) return null;
  const now = Date.now();
  const info = db.prepare(`
    INSERT INTO unified_messages (contact_id, channel, direction, sender_name, body, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    Number(contactId),
    channel,
    direction,
    sanitizeText(senderName, 80),
    cleanBody,
    JSON.stringify(metadata || {}),
    now
  );
  db.prepare('UPDATE unified_contacts SET last_channel = ?, last_seen_at = ? WHERE id = ?')
    .run(channel, now, Number(contactId));
  return db.prepare('SELECT * FROM unified_messages WHERE id = ?').get(info.lastInsertRowid);
}

export function listMessages(db, contactId, limit = 50) {
  return db.prepare(`
    SELECT id, contact_id, channel, direction, sender_name, body, metadata_json, created_at
    FROM unified_messages
    WHERE contact_id = ?
    ORDER BY created_at ASC, id ASC
    LIMIT ?
  `).all(Number(contactId), limit);
}

export function buildSignedProductLink(contact, productSlug, baseUrl, secret) {
  const token = signCrossChannelToken({
    contactId: contact.id,
    contactCode: contact.contact_code,
    igUserId: contact.ig_user_id || undefined
  }, secret);
  const cleanBase = String(baseUrl || '').replace(/\/+$/, '');
  const cleanSlug = String(productSlug || '').replace(/^\/+/, '');
  return `${cleanBase}/produto/${cleanSlug}?c=${encodeURIComponent(token)}`;
}
