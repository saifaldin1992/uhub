// The institution behind an institution link (public, read-only information for its sign-in page).
import { rpc } from './client.js';

export async function institutionByLink(link) {
  const { data, error } = await rpc('institution_by_link', { p_link: link });
  return { data: data?.[0] || null, error };
}
