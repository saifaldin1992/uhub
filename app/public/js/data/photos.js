// The person's photo (private storage, one folder per person) and English name — docs/cards, decision C1.
import { db, rpc } from './client.js';

const BUCKET = 'person-photos';

/** The current photo as a short-lived link ({ data: { url, at } | null, error }). */
export async function currentPhoto(personId) {
  const { data, error } = await db.from('person_photos').select('path,uploaded_at').eq('person_id', personId)
    .is('replaced_at', null).maybeSingle();
  if (error || !data) return { data: null, error };
  const { data: link, error: linkErr } = await db.storage.from(BUCKET).createSignedUrl(data.path, 600);
  return { data: link ? { url: link.signedUrl, at: data.uploaded_at } : null, error: linkErr };
}

/** Uploads a JPEG Blob and makes it the current photo (the previous one is kept in the history). */
export async function uploadPhoto(personId, blob) {
  const path = `${personId}/${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 8)}.jpg`;
  const { error } = await db.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
  if (error) return { data: null, error };
  return rpc('set_person_photo', { p_person: personId, p_path: path });
}

export const setNameEn = (personId, name) => rpc('set_person_name_en', { p_person: personId, p_name: name });

/** The English name and whether the caller may change the file. */
export async function identity(personId) {
  const [{ data: p, error }, { data: canEdit }] = await Promise.all([
    db.from('persons').select('full_name,full_name_en').eq('id', personId).maybeSingle(),
    rpc('can_edit_person', { p: personId })]);
  return { data: p ? { ...p, canEdit: canEdit === true } : null, error };
}

/** The other numbers of the same person in the institution (the internal link, decision 11) — for the institution's offices. */
export const personLinks = (personId) => rpc('person_links', { p_person: personId });
