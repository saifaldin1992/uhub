// Staging and local runs only (see app/test-hooks.js): the data client and the structure functions of this page, for the tests.
import { db } from './client.js';
import * as structure from './structure.js';

export const testHandle = () => ({ db, structure });
