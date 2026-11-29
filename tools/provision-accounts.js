#!/usr/bin/env node
/*
 * uhub account provisioning.
 * Creates a Supabase Auth user for every student and teacher that has no account yet.
 *
 * Login identifier : the unified number (the Auth e-mail is <uid>@accounts.uhub.example, never a real address)
 * Password         : random, 12 characters, returned ONCE in out/initial-passwords.csv (mode 600)
 *                    the user must change it at first sign-in (persons.must_change_password = true)
 *
 * Usage:
 *   DATABASE_URL=... SUPABASE_URL=https://<project>.supabase.co SUPABASE_SERVICE_KEY=... \
 *     node tools/provision-accounts.js [--out out] [--dry-run]
 *
 * SUPABASE_SERVICE_KEY is a secret: keep it in the environment, never in files or chat.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(opt('--out', 'out'));
const DRY = args.includes('--dry-run');
const { DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_KEY } = process.env;
const EMAIL_DOMAIN = 'accounts.uhub.example';

function fail(m){ console.error('error: ' + m); process.exit(1); }
if (!DATABASE_URL) fail('DATABASE_URL is not set');
if (!DRY && (!SUPABASE_URL || !SUPABASE_SERVICE_KEY)) fail('SUPABASE_URL and SUPABASE_SERVICE_KEY are required (use --dry-run to test without them)');

// 12 characters from a safe alphabet (no 0/O/1/l/I to keep printed slips readable)
function randomPassword(){
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(12);
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
}

async function createAuthUser(uid, password){
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', apikey: SUPABASE_SERVICE_KEY, authorization: `Bearer ${SUPABASE_SERVICE_KEY}` },
    body: JSON.stringify({ email: `${uid}@${EMAIL_DOMAIN}`, password, email_confirm: true, user_metadata: { uid } })
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`auth admin API ${res.status}: ${body.msg || body.message || JSON.stringify(body)}`);
  return body.id;
}

async function main(){
  const db = new Client({ connectionString: DATABASE_URL, ssl: /supabase/.test(DATABASE_URL) ? { rejectUnauthorized: false } : undefined });
  await db.connect();
  const pending = (await db.query(
    `select id, uid, full_name from persons where auth_user_id is null and is_active order by uid`)).rows;
  console.log(`${pending.length} person(s) without an account`);
  if (DRY || pending.length === 0){ await db.end(); return; }

  fs.mkdirSync(OUT, { recursive: true });
  const slips = path.join(OUT, 'initial-passwords.csv');
  const lines = ['﻿uid,full_name,initial_password'];
  let done = 0, failed = [];
  for (const p of pending){
    const pw = randomPassword();
    try {
      const authId = await createAuthUser(p.uid, pw);
      await db.query(
        `update persons set auth_user_id=$1, must_change_password=true where id=$2`, [authId, p.id]);
      lines.push(`${p.uid},"${p.full_name.replace(/"/g,'""')}",${pw}`);
      done++;
    } catch (e){
      failed.push({ uid: p.uid, error: e.message });
    }
  }
  fs.writeFileSync(slips, lines.join('\n') + '\n', { encoding: 'utf8', mode: 0o600 });
  fs.chmodSync(slips, 0o600);
  await db.query(`insert into audit_log(actor_id,action,target,details) values (null,'accounts.provisioned',$1,$2)`,
    ['provision-accounts', JSON.stringify({ created: done, failed: failed.length })]);
  await db.end();
  console.log(`created ${done}, failed ${failed.length}`);
  if (failed.length) failed.forEach(f => console.log(`  ${f.uid}: ${f.error}`));
  console.log(`initial passwords written to ${slips} (mode 600). Distribute them, then delete the file.`);
  process.exit(failed.length ? 2 : 0);
}
main().catch(e => { console.error(e.message); process.exit(1); });
