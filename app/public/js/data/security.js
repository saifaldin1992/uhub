// Account security (migration 0050): finding the people of the institution, and the notice a person sees after a reset.
import { rpc } from './client.js';

export const securityPeople = (code, query) => rpc('security_people', { p_inst: code, p_query: query });
export const myNotice = () => rpc('my_security_notice');
export const ackNotice = () => rpc('ack_security_notice');
