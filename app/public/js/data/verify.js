// Public card verification (no sign-in): the server checks the signed code and answers valid / invalid (docs/cards 7, C8).
import { invoke } from './client.js';

export const verifyCard = (token) => invoke('card-verify', { token });
