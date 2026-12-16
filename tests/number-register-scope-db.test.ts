import { afterAll, beforeAll, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';

const db = new PGlite();
const actor = (suffix: number) => `a0000000-0000-0000-0000-00000000000${suffix}`;

beforeAll(async () => {
  for (const stub of ['00_stub_supabase.sql', '00_stub_storage.sql']) {
    await db.exec(readFileSync('supabase/tests/' + stub, 'utf8'));
  }
  for (const migration of readdirSync('supabase/migrations').sort().filter(name => name.endsWith('.sql'))) {
    await db.exec(readFileSync('supabase/migrations/' + migration, 'utf8'));
  }
  await db.exec(readFileSync('supabase/seed.sql', 'utf8'));
  await db.exec('grant usage on schema public,app,auth to authenticated; grant select on profiles to authenticated;');
}, 30000);

afterAll(() => db.close());

it('scopes register metadata by active role without widening source-table RLS', async () => {
  const result = await db.query<{id: string}>(`select id from take_official_number(
    $1,'IN','Uji cakupan register',$1,$2,null,'PEMBERITAHUAN',
    (now() at time zone 'Asia/Jakarta')::date,$3)`, [actor(6), actor(3), crypto.randomUUID()]);
  const id = result.rows[0]?.id;
  expect(id).toBeTruthy();

  for (const [suffix, expected] of [[1,true],[2,true],[3,true],[4,true],[5,false],[6,true]] as const) {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor(suffix)]);
    await db.exec('set role authenticated');
    try {
      const visible = await db.query("select issuance_id from read_number_register('Uji cakupan register')");
      expect(visible.rows, `role fixture ${suffix}`).toEqual(expected ? [{issuance_id:id}] : []);
      if (suffix === 4) {
        const source = await db.query('select id from manual_number_reservations where id=$1', [id]);
        expect(source.rows).toEqual([]);
      }
    } finally {
      await db.exec('reset role');
    }
  }

  await db.exec(`update profiles set is_active=false where id='${actor(4)}'`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [actor(4)]);
  await db.exec('set role authenticated');
  expect((await db.query("select issuance_id from read_number_register('Uji cakupan register')")).rows).toEqual([]);
}, 15000);
