// Staging and local runs only (main.js never loads this file on production): the end-to-end tests reach the router and the data
// client of THIS page through window.appTest. The published files are bundled under content names, so a test cannot import them.
import { navigate } from './router.js';
import { testHandle } from '../data/test-handle.js';

export function install() {
  window.appTest = { navigate, ...testHandle() };
}
