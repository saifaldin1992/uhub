// University cards (docs/cards, phase 1): search, issue, status changes, replacement, history, settings, counts.
import { db, rpc } from './client.js';

export const overview = (code) => rpc('cards_overview', { p_inst: code });
export const people = (code, query, category, unit) =>
  rpc('card_people', { p_inst: code, p_query: query || null, p_category: category ? Number(category) : null, p_unit: unit || null });
export const recordInfo = (recordId) => db.from('person_records')
  .select('id,person_id,institution_code,category,status,full_number,record_number').eq('id', recordId).maybeSingle();
export const cardsOfRecord = (recordId) => db.from('cards').select('*').eq('record_id', recordId).order('issued_at', { ascending: false });
export const card = (id) => db.from('cards').select('*').eq('id', id).maybeSingle();
export const cardEvents = (cardIds) => db.from('card_events').select('*').in('card_id', cardIds).order('at', { ascending: false });
export const issueCard = (recordId, kinds) => rpc('card_issue', { p_record: recordId, p_kinds: kinds });
export const setStatus = (id, status, reason) => rpc('card_set_status', { p_card: id, p_status: status, p_reason: reason || null });
/** Replace (cause: lost, damaged, photo — with the institution's fee — or other) or renew a card (decision 12). */
export const replaceCard = (id, reason, renew, cause, receipt) => rpc('card_replace', { p_card: id, p_reason: reason,
  p_renew: Boolean(renew), p_cause: cause || null, p_receipt: receipt || null });
export const saveFees = (code, replace, photo) => rpc('card_fees_save', { p_inst: code, p_replace: replace, p_photo: photo });
export const settings = (code) => db.from('card_settings').select('*').eq('institution_code', code).maybeSingle();
export const saveSettings = (code, s) => rpc('card_settings_save', { p_inst: code, p_prefix: s.prefix, p_start: s.start,
  p_digits: s.digits, p_allow_two: s.allowTwo });

/** Every card of the institution, newest first, optionally of one status (up to 1000). */
export function allCards(code, status) {
  let q = db.from('cards').select('id,card_number,issue_no,status,kinds,issued_on,expires_on,record_id,snapshot')
    .eq('institution_code', code).order('issued_at', { ascending: false }).limit(1000);
  if (status) q = q.eq('status', status);
  return q;
}

/** The card history of the institution with the card number (up to 1000 events). */
export const institutionEvents = (code) => db.from('card_events')
  .select('id,at,event,from_status,to_status,reason,card:cards!card_id(card_number,snapshot)')
  .eq('institution_code', code).order('at', { ascending: false }).limit(1000);

/** A short-lived link to a stored photo (the path saved with the card). */
export async function photoLink(path) {
  if (!path) return null;
  const { data } = await db.storage.from('person-photos').createSignedUrl(path, 600);
  return data?.signedUrl || null;
}
export const preview = (recordId) => rpc('card_preview', { p_record: recordId });
export const qrToken = (id) => rpc('card_qr_token', { p_card: id });
export const renewQr = (id, reason) => rpc('card_renew_qr', { p_card: id, p_reason: reason });
export const bindNfc = (id, uid) => rpc('card_bind_nfc', { p_card: id, p_uid: uid });
export const releaseNfc = (id, reason) => rpc('card_release_nfc', { p_card: id, p_reason: reason });
export const chips = (cardIds) => db.from('card_credentials').select('card_id,uid_last4,status,bound_at,revoked_at,revoke_reason')
  .in('card_id', cardIds).order('bound_at', { ascending: false });
export const myDigitalCards = () => rpc('my_digital_cards');
