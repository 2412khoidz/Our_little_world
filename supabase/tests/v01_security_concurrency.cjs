// Uses node-postgres from the local verifier. Run only against a disposable local DB.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const process = require('node:process');
const { setTimeout: delay } = require('node:timers/promises');
const { Client } = require('pg');

const url = new URL(process.env.OLW_SQL_TEST_DATABASE_URL);
assert(['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname), 'Use a disposable loopback PostgreSQL database');

async function run() {
  const clients = [];
  const actors = Array.from({ length: 5 }, () => randomUUID());
  const [owner, partner, secondOwner, candidateA, candidateB] = actors;
  const connect = async (actor) => {
    const client = new Client({ connectionString: url.href, statement_timeout: 8000 });
    await client.connect();
    clients.push(client);
    if (actor) {
      await client.query('SET ROLE authenticated');
      await client.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [actor]);
    }
    return client;
  };

  const createWorld = async (session) => (
    await session.query("SELECT public.create_couple_world('Race fixture', 'Owner', '{}'::jsonb) AS id")
  ).rows[0].id;

  const createInvite = async (session, world) => (
    await session.query('SELECT invite_code FROM public.create_world_invite($1, 24)', [world])
  ).rows[0].invite_code;

  const redeem = (session, code) => session.query(
    "SELECT public.redeem_world_invite($1, 'Partner', '{}'::jsonb) AS world", [code],
  );

  const backendPid = async (session) => (await session.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;

  const waitForBlock = async (observer, blockerPid, blockedPid) => {
    for (let attempt = 0; attempt < 80; attempt++) {
      const status = await observer.query('SELECT $1 = ANY(pg_blocking_pids($2)) AS waiting', [blockerPid, blockedPid]);
      if (status.rows[0].waiting) return true;
      await delay(25);
    }
    return false;
  };

  let admin;
  try {
    admin = await connect();
    await admin.query('INSERT INTO auth.users(id) SELECT unnest($1::uuid[])', [actors]);
    const ownerSession = await connect(owner);
    const partnerSession = await connect(partner);
    const ownerOtherSession = await connect(owner);
    const world = await createWorld(ownerSession);
    const code = await createInvite(ownerSession, world);

    // Hold the world row, then wait until redeem is blocked on it before rotating.
    // Redeem must not hold the invite row while waiting for the world.
    const rotation = await connect();
    const rotationPid = await backendPid(rotation);
    const redeemPid = await backendPid(partnerSession);
    await rotation.query('BEGIN');
    await rotation.query('SELECT id FROM public.worlds WHERE id = $1 FOR UPDATE', [world]);
    await rotation.query('SET LOCAL ROLE authenticated');
    await rotation.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [owner]);
    const redeemResult = redeem(partnerSession, code).then(
      () => 'success',
      (error) => error.message,
    );
    assert(await waitForBlock(admin, rotationPid, redeemPid), 'Redeem did not wait for the world lock');
    const newCode = await createInvite(rotation, world);
    assert.notEqual(newCode, code);
    await rotation.query('COMMIT');
    assert.equal(await redeemResult, 'INVITE_INVALID');
    assert.equal((await redeem(partnerSession, newCode)).rows[0].world, world);
    console.log('Invite rotation wins against a concurrent redeem without deadlock');

    // Both clients try to claim a single remaining slot.
    const otherOwner = await connect(secondOwner);
    const secondWorld = await createWorld(otherOwner);
    const secondCode = await createInvite(otherOwner, secondWorld);
    const [firstCandidate, secondCandidate] = await Promise.all([connect(candidateA), connect(candidateB)]);
    const outcomes = await Promise.allSettled([redeem(firstCandidate, secondCode), redeem(secondCandidate, secondCode)]);
    const successes = outcomes.filter((result) => result.status === 'fulfilled');
    const failures = outcomes.filter((result) => result.status === 'rejected');
    assert.equal(successes.length, 1);
    assert.equal(failures.length, 1);
    assert.equal(failures[0].reason.message, 'INVITE_USED');
    const members = await admin.query('SELECT role FROM public.world_members WHERE world_id = $1 ORDER BY role', [secondWorld]);
    assert.deepEqual(members.rows.map(({ role }) => role), ['owner', 'partner']);
    console.log('Parallel invite redemption creates exactly one partner');

    // Concurrent retries by two sessions of the same actor receive one receipt.
    const placement = (session) => session.query(
      "SELECT public.place_furniture($1, 'home', 'lamp_floor', 8, 5, 1, $2) AS result",
      [world, 'concurrent-place'],
    );
    const [ownerPid, retryPid] = await Promise.all([backendPid(ownerSession), backendPid(ownerOtherSession)]);
    await ownerSession.query('BEGIN');
    const first = await placement(ownerSession);
    const retryResult = placement(ownerOtherSession).then(
      (result) => ({ result }),
      (error) => ({ error }),
    );
    assert(await waitForBlock(admin, ownerPid, retryPid), 'Retry did not wait for the first mutation');
    await ownerSession.query('COMMIT');
    const { result: retry, error } = await retryResult;
    if (error) throw error;
    assert.deepEqual(first.rows[0].result, retry.rows[0].result);
    const final = await admin.query('SELECT layout_version FROM public.worlds WHERE id = $1', [world]);
    assert.equal(final.rows[0].layout_version, 2);
    console.log('Parallel idempotent retries mutate layout once');


    await ownerSession.query("SELECT public.inventory_claim_free_kibble($1, 'bowl-kibble')", [world]);
    const adoption = await ownerSession.query(
      "SELECT public.pet_adopt_or_rename($1, 'Cat', NULL, 'bowl-adopt') AS pet", [world],
    );
    const petId = adoption.rows[0].pet.id;
    const fill = (session, key) => session.query(
      "SELECT public.pet_care_apply($1, $2, 'fill_food', 1, 'shared', 'pet_kibble_basic', 'normal', $3) AS result",
      [world, petId, key],
    );
    const fills = await Promise.allSettled([fill(ownerSession, 'bowl-fill-owner'), fill(partnerSession, 'bowl-fill-partner')]);
    assert.equal(fills.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(fills.find((result) => result.status === 'rejected').reason.message, 'VERSION_CONFLICT');
    const bowlState = await admin.query(
      "SELECT b.food_portions, i.qty FROM public.pet_care_bowls b JOIN public.inventory_items i ON i.world_id=b.world_id WHERE b.world_id=$1 AND i.item_sku='pet_kibble_basic' AND i.owner_scope='shared' AND i.quality='normal'",
      [world],
    );
    assert.deepEqual(bowlState.rows[0], { food_portions: 1, qty: 2 });
    console.log('Concurrent physical bowl fills consume one item for one version');
    const farm = (session, index, action, seed, version, key) => session.query(
      'SELECT public.farm_apply($1, $2, $3, $4, $5, $6) AS result',
      [world, index, action, seed, version, key],
    );
    await farm(ownerSession, 0, 'till', null, null, 'race-farm-till');
    const planted = await farm(ownerSession, 0, 'plant', 'seed_wheat', null, 'race-farm-plant');
    const farmVersion = planted.rows[0].result.snapshot.version;
    await admin.query(
      "UPDATE public.world_farm_worlds SET farm_json = jsonb_set(farm_json, '{plots,0,crop,growth,progress}', '1') WHERE world_id = $1",
      [world],
    );
    const harvests = await Promise.allSettled([
      farm(ownerSession, 0, 'harvest', null, farmVersion, 'race-harvest-owner'),
      farm(partnerSession, 0, 'harvest', null, farmVersion, 'race-harvest-partner'),
    ]);
    const winningIndex = harvests.findIndex((outcome) => outcome.status === 'fulfilled');
    assert.notEqual(winningIndex, -1);
    const loser = harvests[1 - winningIndex];
    assert.equal(loser.status, 'rejected');
    assert.equal(loser.reason.message, 'VERSION_CONFLICT');
    const award = harvests[winningIndex].value.rows[0].result;
    assert.equal(award.snapshot.version, farmVersion + 1);
    const winner = winningIndex === 0 ? ownerSession : partnerSession;
    const key = winningIndex === 0 ? 'race-harvest-owner' : 'race-harvest-partner';
    assert.deepEqual((await farm(winner, 0, 'harvest', null, farmVersion, key)).rows[0].result, award);
    const crops = await admin.query(
      "SELECT sum(qty)::int AS qty FROM public.inventory_items WHERE world_id = $1 AND item_sku = 'wheat'", [world],
    );
    assert.equal(crops.rows[0].qty, award.harvested[0].qty);
    console.log('Concurrent farm harvests commit one crop award and one receipt');
  } finally {
    await Promise.all(clients.filter((client) => client !== admin).map((client) => client.end()));
    if (admin) {
      try {
        await admin.query('DELETE FROM public.worlds WHERE created_by = ANY($1::uuid[])', [actors]);
        await admin.query('DELETE FROM auth.users WHERE id = ANY($1::uuid[])', [actors]);
      } finally {
        await admin.end();
      }
    }
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
