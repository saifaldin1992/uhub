// The institution's fields (migration 0058): definitions by section, the values of one person, and the presidency.
import { rpc } from './client.js';

export const fieldsList = (code) => rpc('fields_list', { p_inst: code });
export const saveField = (code, f) => rpc('field_save', { p_inst: code, p_id: f.id || null, p_section: f.section, p_label: f.label,
  p_kind: f.kind, p_choices: f.choices || null, p_required: !!f.required, p_placeholder: f.placeholder || null, p_visible: f.visible !== false,
  p_self_edit: !!f.self_edit, p_sensitive: !!f.sensitive });
export const moveField = (id, dir) => rpc('field_move', { p_id: id, p_dir: dir });
export const removeField = (id) => rpc('field_remove', { p_id: id });
export const fieldsMissing = (code) => rpc('fields_missing', { p_inst: code });
export const personFields = (personId) => rpc('person_fields', { p_person: personId });
export const setFieldValue = (personId, fieldId, value) => rpc('field_value_set', { p_person: personId, p_field: fieldId, p_value: value });
export const presidency = (code) => rpc('institution_presidency', { p_inst: code });
export const setPresidency = (code, role, personId) => rpc('admin_set_presidency', { p_inst: code, p_role: role, p_person: personId || null });
