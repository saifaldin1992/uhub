// The institution's lists (migration 0060): one category of people, filtered on the server, with the columns of «الحقول».
import { rpc } from './client.js';

export const listOptions = (code) => rpc('institution_list_options', { p_inst: code });
export const institutionList = (code, category, filters, fields) =>
  rpc('institution_list', { p_inst: code, p_category: category, p_filters: filters, p_fields: fields?.length ? fields : null });
