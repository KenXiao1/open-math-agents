#!/usr/bin/env node
// Read-only collection of the site's two distinct public ledgers.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { gzipSync, gunzipSync } from 'node:zlib';

const site = 'https://lefttosolve.com';
const hex64 = /^[0-9a-f]{64}$/;
const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const genesis = { seq: 0, hash: '0'.repeat(64), receivedAt: null };
const pathShape = /^(proofs|reductions|statements)\/[A-Za-z0-9_.'-]+\.lean$/;
const digest = value => createHash('sha256').update(value).digest('hex');
const jsonl = rows => rows.map(row => JSON.stringify(row) + '\n').join('');
const pinSet = new Set([
  '91980af93b29d57acb31085b8c061338b1263c40ccde28551745913066b2d868',
  '52a0c0cb3277a0683345e46a3cb67eb53fbc15f90a5a3214b0eabbe142dae605',
]);
let upstreamVerifier;
let upstreamSha;

async function submitcore() {
  if (upstreamVerifier) return upstreamVerifier;
  const path = process.env.LTS_PUBLIC_SUBMITCORE;
  if (!path) fail('Set LTS_PUBLIC_SUBMITCORE to the pinned public upstream lib/submitcore.ts');
  const upstreamUrl = pathToFileURL(resolve(path));
  upstreamSha = digest(await readFile(upstreamUrl));
  if (!pinSet.has(upstreamSha)) fail('public submitcore.ts bytes differ from the supported public pins');
  upstreamVerifier = await import(upstreamUrl.href);
  return upstreamVerifier;
}

async function load(path) {
  try { return await readFile(path); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

async function save(path, data) {
  const tmp = path + '.tmp-' + process.pid;
  await writeFile(tmp, data);
  await rename(tmp, path);
}

const saveJson = (path, data) => save(path, JSON.stringify(data, null, 2) + '\n');
const parseTime = time => typeof time === 'string' && iso.test(time) && Number.isFinite(Date.parse(time));
const fail = message => { throw new Error(message); };

// Same UTF-8 bytes, hash and predecessor checks as upstream lib/submitcore.ts receiptLine/verifyChain.
export function verifyReceipt(row, prior) {
  if (typeof row?.line !== 'string') fail('receipt line missing');
  const [version, number, receivedAt, handle, path, gitBlob, sha256, submission, sigDigest, prevHash, ...extra] = row.line.split(' ');
  const { seq, entryHash } = row;
  if (version !== 'r1' || extra.length || !Number.isSafeInteger(seq) || String(seq) !== number ||
      !parseTime(receivedAt) || !/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(handle) || !pathShape.test(path) ||
      !/^[0-9a-f]{40}$/.test(gitBlob) || !hex64.test(sha256) || !/^[0-9a-f]{24}$/.test(submission) ||
      !hex64.test(sigDigest) || !hex64.test(prevHash) || !hex64.test(entryHash)) fail(`malformed receipt at ${seq}`);
  if (seq !== prior.seq + 1 || prevHash !== prior.hash || digest(row.line) !== entryHash) {
    fail(`invalid sequence, predecessor, or hash at ${seq} after ${prior.seq}`);
  }
  return { seq, receivedAt, handle, path, gitBlob, sha256, submission, sigDigest, prevHash, entryHash, line: row.line };
}

const cursorOf = row => ({ seq: row.seq, hash: row.entryHash, receivedAt: row.receivedAt });
const sameCursor = (a, b) => a.seq === b.seq && a.hash === b.hash && a.receivedAt === b.receivedAt;
const agrees = (a, b) => Object.keys(a).every(field => a[field] === b[field]);

function knownFields(data, names) {
  return Object.fromEntries(names.filter(name => Object.hasOwn(data, name)).map(name => [name, data[name]]));
}

function readHead(head) {
  if (!Number.isSafeInteger(head?.seq) || head.seq < 0 || !hex64.test(head.hash) ||
      (head.seq ? !parseTime(head.receivedAt) : head.hash !== genesis.hash || head.receivedAt !== null)) fail('invalid advertised head');
  return { seq: head.seq, hash: head.hash, receivedAt: head.receivedAt };
}

async function request(path, state) {
  const now = Date.now();
  await pause(Math.max(0, state.nextRequest - now));
  state.nextRequest = Date.now() + 1_000;
  const url = site + path;
  const requested_at = new Date().toISOString();
  let response;
  try {
    response = await fetch(url, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(25_000) });
  } catch (error) {
    const observed_at = new Date().toISOString();
    return { meta: { url, requested_at, observed_at, status: null, error: error.cause?.code || error.name } };
  }
  let bytes;
  try { bytes = Buffer.from(await response.arrayBuffer()); }
  catch (error) {
    return { meta: { url, requested_at, observed_at: new Date().toISOString(), status: response.status, error: error.name } };
  }
  const meta = {
    url, requested_at, observed_at: new Date().toISOString(), status: response.status,
    http_date: response.headers.get('date'), age: response.headers.get('age'),
    cache_control: response.headers.get('cache-control'), retry_after: response.headers.get('retry-after'),
    bytes: bytes.length, sha256: digest(bytes),
  };
  if (response.status === 429) state.suspended = true;
  if (!response.ok) return { meta };
  try { return { bytes, response: JSON.parse(bytes), meta }; }
  catch { return { meta: { ...meta, error: 'invalid_json' } }; }
}

function checkPage(body, limit) {
  const head = readHead(body?.head);
  if (!Array.isArray(body.receipts) || body.receipts.length > limit ||
      Object.keys(body).some(key => key !== 'head' && key !== 'receipts') ||
      Object.keys(body.head).some(key => key !== 'seq' && key !== 'hash' && key !== 'receivedAt') ||
      body.receipts.some(row => Object.keys(row).some(key => key !== 'seq' && key !== 'line' && key !== 'entryHash'))) {
    fail('invalid or unrecognized public receipt page shape');
  }
  return { head, receipts: body.receipts };
}

async function receiptPage(directory, after, limit, state, gapLogs, offline = false) {
  const path = `/api/receipts?after=${after}&limit=${limit}`;
  const file = `ledger-pages/${after}-${limit}.json.gz`;
  const metaPath = join(directory, file + '.provenance.json');
  const cachedMeta = await load(metaPath);
  if (cachedMeta) {
    const meta = JSON.parse(cachedMeta);
    const bytes = gunzipSync(await readFile(join(directory, file)));
    if (meta.url !== site + path || meta.sha256 !== digest(bytes) || meta.bytes !== bytes.length || meta.status !== 200) {
      fail(`cached receipt page bytes or provenance changed at ${after}`);
    }
    return { ...checkPage(JSON.parse(bytes), limit), ...meta, file };
  }
  if (offline) fail(`retained receipt page provenance missing at ${after}`);
  const { bytes, response, meta } = await request(path, state);
  if (!response) {
    gapLogs.push({ kind: 'receipt_page_unavailable', after, limit, ...meta });
    fail(`receipt page unavailable after ${after} (${meta.status ?? meta.error})`);
  }
  const page = checkPage(response, limit);
  await save(join(directory, file), gzipSync(bytes));
  await saveJson(metaPath, meta);
  return { ...page, ...meta, file };
}

async function readVerifiedPrefix(directory, previousDirectory) {
  const checkpointBytes = await readFile(join(directory, 'ledger-checkpoint.json'));
  const checkpoint = JSON.parse(checkpointBytes);
  let previous = null;
  if (checkpoint.parent) {
    const parentDirectory = previousDirectory ?? (checkpoint.parent.relative_path ? resolve(directory, checkpoint.parent.relative_path) : null);
    if (!parentDirectory) fail('incremental verification requires --previous EVIDENCE_DIR');
    const parentBytes = await readFile(join(parentDirectory, 'ledger-checkpoint.json'));
    if (checkpoint.parent.checkpoint_sha256 !== digest(parentBytes)) fail('parent checkpoint bytes differ');
    previous = await readVerifiedPrefix(parentDirectory);
    if (!sameCursor(checkpoint.parent.verified_through, previous.cursor) ||
        checkpoint.parent.receipts_sha256 !== previous.checkpoint.receipts_sha256) fail('inherited chain prefix differs');
  }
  const bytes = await readFile(join(directory, previous ? 'ledger-receipts-delta.jsonl' : 'ledger-receipts.jsonl'));
  const fullBytes = previous ? Buffer.concat([previous.fullBytes, bytes]) : bytes;
  if (checkpoint.receipts_sha256 !== digest(fullBytes) || (previous && checkpoint.receipt_delta_sha256 !== digest(bytes))) {
    fail('stored receipt bytes do not match checkpoint');
  }
  const delta = bytes.toString().split('\n').filter(Boolean).map(line => JSON.parse(line));
  if (previous && delta.length !== checkpoint.receipt_delta_count) fail('stored delta count differs from checkpoint');
  let cursor = previous?.cursor ?? genesis;
  for (const raw of delta) {
    const row = verifyReceipt(raw, cursor);
    if (!agrees(row, raw) || !parseTime(raw.observed_at) || !hex64.test(raw.source_sha256) ||
        !/^https:\/\/lefttosolve\.com\/api\/receipts\?after=\d+&limit=\d+$/.test(raw.source_url)) {
      fail(`receipt projection disagrees with validated record at ${row.seq}`);
    }
    cursor = cursorOf(row);
  }
  const rows = previous ? previous.rows.concat(delta) : delta;
  if (checkpoint.status !== 'verified' || !sameCursor(cursor, checkpoint.verified_through) ||
      checkpoint.receipt_count !== rows.length || !sameCursor(cursor, checkpoint.advertised_target)) fail('stored checkpoint differs from verified chain');
  return { rows, cursor, checkpoint, checkpointBytes, fullBytes };
}

export async function capture(directory, previousDirectory) {
  if (directory === previousDirectory) fail('use a new directory for incremental intake');
  if (await load(join(directory, 'ledger-checkpoint.json'))) fail('verified checkpoint already exists; use a new directory and --previous');
  await mkdir(join(directory, 'ledger-pages'), { recursive: true });
  const previous = previousDirectory ? await readVerifiedPrefix(previousDirectory) : null;
  let cursor = previous?.cursor ?? genesis;
  const rows = previous?.rows ?? [];
  const pages = [];
  const gapLogs = [];
  const state = { nextRequest: 0, suspended: false };
  let target;
  try {
    do {
      const after = cursor.seq;
      const page = await receiptPage(directory, after, 1_000, state, gapLogs);
      const { receipts, head, ...meta } = page;
      pages.push({ ...meta, head, row_count: receipts.length });
      target ??= head;
      if (target.seq < cursor.seq || (target.seq === cursor.seq && !sameCursor(target, cursor))) fail('advertised chain is behind or diverged from verified prefix');
      if (head.seq === target.seq && !sameCursor(head, target)) fail('advertised head diverged during capture');
      let pageCursor = cursor;
      const batch = [];
      for (const raw of receipts) {
        if (raw.seq > target.seq) break;
        const row = verifyReceipt(raw, pageCursor);
        pageCursor = cursorOf(row);
        batch.push({ ...row, observed_at: page.observed_at, source_url: page.url, source_sha256: page.sha256 });
      }
      if (pageCursor.seq === cursor.seq && cursor.seq < target.seq) fail(`receipt gap at ${cursor.seq + 1}`);
      if (after < target.seq && pageCursor.seq < Math.min(after + 1_000, target.seq)) fail(`short receipt page before pinned head at ${pageCursor.seq}`);
      cursor = pageCursor;
      for (const row of batch) rows.push(row);
      if (pages.length % 10 === 0) console.error(`Receipts verified through ${cursor.seq}/${target.seq}`);
    } while (cursor.seq < target.seq);
    if (!sameCursor(cursor, target)) fail('verified last receipt differs from the first advertised head');
    for (const { head } of pages) {
      if (head.seq <= cursor.seq && !sameCursor(head, head.seq ? cursorOf(rows[head.seq - 1]) : genesis)) {
        fail(`advertised head disagrees with verified receipt ${head.seq}`);
      }
    }
  } catch (error) {
    gapLogs.push({ kind: 'receipt_prefix_unclosed', observed_at: new Date().toISOString(), error: error.message, verified_through: cursor, advertised_target: target ?? null });
    const gapFile = `ledger-gaps-${new Date().toISOString().replaceAll(':', '')}.jsonl`;
    await save(join(directory, gapFile), jsonl(gapLogs));
    throw error;
  }
  const material = jsonl(rows.slice(previous?.cursor.seq ?? 0));
  const allBytes = previous ? Buffer.concat([previous.fullBytes, Buffer.from(material)]) : Buffer.from(material);
  const checkpoint = {
    version: 1, status: 'verified', source: site, first_observed_at: pages[0].observed_at,
    verified_at: new Date().toISOString(), parent: previous ? {
      relative_path: relative(directory, previousDirectory),
      checkpoint_sha256: digest(previous.checkpointBytes),
      receipts_sha256: previous.checkpoint.receipts_sha256, verified_through: previous.cursor,
    } : null,
    verified_through: cursor, advertised_target: target, latest_advertised_head: pages.at(-1).head,
    receipt_count: rows.length, receipts_sha256: digest(allBytes),
    ...(previous ? { receipt_delta_count: rows.length - previous.cursor.seq, receipt_delta_sha256: digest(material) } : {}), pages,
  };
  await save(join(directory, previous ? 'ledger-receipts-delta.jsonl' : 'ledger-receipts.jsonl'), material);
  await saveJson(join(directory, 'ledger-checkpoint.json'), checkpoint);
  return checkpoint;
}

async function verifyPages(directory, snapshot) {
  const { checkpoint, rows } = snapshot;
  const native = await submitcore();
  if (!checkpoint.pages.length || !sameCursor(checkpoint.pages[0].head, checkpoint.advertised_target) ||
      checkpoint.pages[0].observed_at !== checkpoint.first_observed_at ||
      !sameCursor(checkpoint.pages.at(-1).head, checkpoint.latest_advertised_head)) fail('receipt page boundary metadata disagrees with checkpoint');
  let cursor = checkpoint.parent?.verified_through ?? genesis;
  for (const item of checkpoint.pages) {
    const cached = await receiptPage(directory, cursor.seq, 1_000, {
      nextRequest: 0, suspended: true,
    }, [], true);
    const { receipts, head, ...meta } = cached;
    if (!sameCursor(item.head, head) || item.row_count !== receipts.length || !agrees(meta, item)) {
      fail(`raw receipt page disagrees with checkpoint after ${cursor.seq}`);
    }
    if (head.seq <= rows.length && !sameCursor(head, head.seq ? cursorOf(rows[head.seq - 1]) : genesis)) {
      fail(`raw page advertised a different head at ${head.seq}`);
    }
    const nativeRows = [];
    for (const raw of receipts) {
      if (raw.seq > checkpoint.verified_through.seq) break;
      const row = rows[raw.seq - 1];
      if (row.line !== raw.line || row.entryHash !== raw.entryHash || native.receiptLine(row) !== raw.line ||
          row.observed_at !== meta.observed_at || row.source_url !== meta.url || row.source_sha256 !== meta.sha256) {
        fail(`receipt projection differs from retained API bytes at ${raw.seq}`);
      }
      nativeRows.push(row);
    }
    if (!await native.verifyChain(nativeRows, cursor)) fail(`upstream chain verifier rejected the page after ${cursor.seq}`);
    if (nativeRows.length) cursor = cursorOf(nativeRows.at(-1));
  }
  if (!sameCursor(cursor, checkpoint.verified_through)) fail('raw pages do not reach the checkpoint');
  return { upstream_sha256: upstreamSha, verified_pages: checkpoint.pages.length };
}

function groupSubmissions(rows) {
  const groups = new Map();
  for (const row of rows) {
    let group = groups.get(row.submission);
    if (!group) {
      group = { submission: row.submission, handle: row.handle, receivedAt: row.receivedAt, sigDigest: row.sigDigest,
        receipt_seqs: [], observed_at: row.observed_at, source_url: row.source_url };
      groups.set(row.submission, group);
    }
    if (!agrees({ handle: row.handle, receivedAt: row.receivedAt, sigDigest: row.sigDigest }, group)) {
      fail(`inconsistent chain members at submission ${row.submission}`);
    }
    group.receipt_seqs.push(row.seq);
  }
  return groups;
}

async function publicObservation(directory, name, path, state, project) {
  const file = join(directory, 'ledger-public', name + '.json');
  const cached = await load(file);
  if (cached) {
    const result = JSON.parse(cached);
    if (result.meta.url !== site + path || !parseTime(result.meta.observed_at)) fail(`cached endpoint identity disagrees at ${name}`);
    return result;
  }
  if (state.suspended || state.remaining <= 0) return null;
  state.remaining--;
  const { response, meta } = await request(path, state);
  let data;
  let status = meta.status === 404 ? 'not_found' : meta.status === 429 ? 'rate_limited' : 'unavailable';
  let error;
  if (response) {
    try { data = await project(response); status = 'observed'; }
    catch (e) { error = e.message; status = 'invalid_or_unverified'; }
  }
  const result = { status, meta, ...(error ? { error } : {}), ...(data ? {
    data, projection_sha256: digest(JSON.stringify(data)),
  } : {}) };
  await saveJson(file, result);
  return result;
}

async function verifySignature(group, manifestText, signatureText, keyType) {
  const native = await submitcore();
  const { submission: id, handle, sigDigest } = group;
  const manifest = native.parseManifest(manifestText);
  const signature = native.parseSshSig(signatureText);
  if (manifest.handle !== handle || digest(`${handle} ${manifest.nonce}`).slice(0, 24) !== id ||
      digest(signature.raw) !== sigDigest || native.keyType(signature.publicKey) !== keyType ||
      !await native.verifySshSig(signature, new TextEncoder().encode(manifestText))) fail('signed manifest verification failed');
  return { manifest, embedded_key_sha256: digest(signature.publicKey) };
}

async function projectSubmission(response, group, receiptRows) {
  const { submission: id, handle, receivedAt, sigDigest, receipt_seqs } = group;
  if (!agrees({ id, handle, received_at: receivedAt }, response) || !Array.isArray(response.receipts) ||
      !Array.isArray(response.rejected) || typeof response.manifest !== 'string' || typeof response.signature !== 'string') {
    fail('submission endpoint identity or shape differs from chain');
  }
  const { manifest, embedded_key_sha256 } = await verifySignature(group, response.manifest, response.signature, response.key_type);
  if (response.receipts.length !== receipt_seqs.length || response.accepted !== receipt_seqs.length ||
      response.files !== manifest.files.length || !['shadow', 'live'].includes(response.state)) fail('submission manifest and receipt counts differ');
  const byPath = new Map();
  for (const [index, raw] of response.receipts.entries()) {
    const rec = receiptRows[receipt_seqs[index] - 1];
    if (!agrees(knownFields(rec, ['seq','receivedAt','handle','path','gitBlob','sha256','submission','sigDigest','prevHash','entryHash']), raw)) {
      fail(`published submission receipt differs from verified chain at ${rec.seq}`);
    }
    byPath.set(rec.path, knownFields(raw, ['seq','entryHash','state','landed','reason']));
  }
  const omitted = new Map();
  for (const raw of response.rejected) {
    if (!pathShape.test(raw?.path) || typeof raw.reason !== 'string' || omitted.has(raw.path)) fail('malformed public omission');
    omitted.set(raw.path, knownFields(raw, ['reason','receipt']));
  }
  const files = manifest.files.map(file => {
    const published = byPath.get(file.path);
    const rec = published ? receiptRows[published.seq - 1] : null;
    if (rec && !agrees(file, rec)) fail(`manifest file differs from chain at ${rec.seq}`);
    return {
      ...file, receipt_seq: rec?.seq ?? null, entryHash: rec?.entryHash ?? null,
      ...(published ? knownFields(published, ['state','landed','reason']) : {}),
      ...(omitted.has(file.path) ? { published_omission: omitted.get(file.path) } : {}),
    };
  });
  if (files.filter(file => file.receipt_seq !== null).length !== receipt_seqs.length ||
      files.filter(file => file.published_omission).length !== omitted.size) fail('published receipt or omission outside signed manifest');
  return {
    id, handle, receivedAt, sigDigest, mode: response.state, signed_at: manifest.time,
    agent: manifest.agent, model: manifest.model, key_type: response.key_type,
    signed_manifest: response.manifest, signature: response.signature,
    embedded_key_sha256, signature_verified: true,
    signer_binding: 'site_reported_github_key_at_intake', files,
  };
}

function projectReceiptDetail(response, receipt) {
  if (!agrees(knownFields(receipt, ['seq','line','entryHash','handle','path','receivedAt']), response) ||
      response.submission !== `/api/submissions/${receipt.submission}`) fail('individual receipt differs from verified chain');
  return knownFields(response, ['seq','line','entryHash','handle','path','receivedAt','submission','state','landed','reason']);
}

function projectLedger(response, pr) {
  if (pr === null) {
    if (!Number.isSafeInteger(response.count) || response.count < 0 || !response.kinds) fail('invalid public credit summary');
    return knownFields(response, ['count','kinds','latest_merge','live_updated']);
  }
  if (response.pr !== pr || response.entry?.pr !== pr || !pathShape.test(response.entry.path) ||
      !parseTime(response.entry.merged_at)) fail('invalid public credit entry');
  return { pr, entry: knownFields(response.entry, ['pr','path','kind','id','handle','agent','model','merged_at','polarity','hyps']) };
}

function projectSubmitStatus(response, rows) {
  const result = knownFields(response, ['enabled','mode','namespace']);
  if (!response.receipts) return result;
  const { checkpoint, head } = response.receipts;
  result.receipts = knownFields(response.receipts, ['open','closed','refused','mark']);
  result.receipts.head = head ? readHead(head) : null;
  result.receipts.checkpoint = checkpoint ? knownFields(checkpoint, ['seq','hash','state']) : null;
  if (checkpoint) {
    const row = rows[checkpoint.seq - 1];
    result.receipts.local_checkpoint_match = !row ? 'outside_verified_prefix'
      : row.entryHash === checkpoint.hash ? 'matches' : 'diverges';
  }
  return result;
}

async function enrich(directory, options) {
  const { rows, checkpoint } = await readVerifiedPrefix(directory);
  if (!rows.length) fail('receipt enrichment requires a nonempty verified chain');
  const groups = groupSubmissions(rows);
  await mkdir(join(directory, 'ledger-public'), { recursive: true });
  for (const filename of await readdir(join(directory, 'ledger-public'))) {
    const priorQuery = /^(credit|r)-(\d+)\.json$/.exec(filename);
    if (priorQuery) (priorQuery[1] === 'credit' ? options.prs : options.seqs).add(Number(priorQuery[2]));
  }
  const state = { nextRequest: 0, suspended: false, remaining: options.limit };
  const pub = (name, path, project) => publicObservation(directory, name, path, state, project);
  const ledger = await pub('credit-summary', '/api/ledger', response => projectLedger(response, null));
  const protocol = await pub('submit-status', '/api/submit', response => projectSubmitStatus(response, rows));
  const creditEntries = [];
  for (const pr of options.prs) {
    creditEntries.push({ pr, observation: await pub(`credit-${pr}`, `/api/ledger?pr=${pr}`, response => projectLedger(response, pr)) });
  }
  const directDetails = [];
  for (const seq of options.seqs) {
    const receipt = rows[seq - 1];
    directDetails.push({
      seq, observation: receipt ? await pub(`r-${seq}`, `/r/${seq}`, response => projectReceiptDetail(response, receipt)) : null,
      ...(receipt ? {} : { reason: 'outside_verified_prefix' }),
    });
  }
  const groupList = [...groups.values()];
  const selected = new Set([...options.seqs].map(seq => rows[seq - 1]?.submission).filter(Boolean));
  for (const group of groupList) {
    if (options.paths.size && group.receipt_seqs.some(seq => options.paths.has(rows[seq - 1].path))) selected.add(group.submission);
  }
  if (options.all) for (const group of groupList) selected.add(group.submission);
  if (!selected.size) {
    for (const position of [0, 0.25, 0.5, 0.75, 1]) selected.add(groupList[Math.floor((groupList.length - 1) * position)].submission);
  }
  const members = [];
  let verified = 0;
  let endpointAttempts = 0;
  let omittedMembers = 0;
  const errors = {};
  for (const group of groupList) {
    const canFetch = selected.has(group.submission);
    const onlyCached = { ...state, remaining: 0 };
    const observation = await publicObservation(directory, `submission-${group.submission}`, `/api/submissions/${group.submission}`,
      canFetch ? state : onlyCached, response => projectSubmission(response, group, rows));
    const manifest = observation?.data ?? null;
    if (observation) endpointAttempts++;
    if (manifest) {
      verified++;
      omittedMembers += manifest.files.filter(row => row.receipt_seq === null).length;
    }
    const manifestStatus = observation?.status ?? (canFetch ? 'deferred_request_budget' : 'chain_membership_only');
    errors[manifestStatus] = (errors[manifestStatus] ?? 0) + 1;
    members.push({
      ...group, manifest_status: manifestStatus, manifest_observed_at: observation?.meta.observed_at ?? null,
      manifest_source_url: observation?.meta.url ?? null, manifest_source_sha256: observation?.meta.sha256 ?? null,
      manifest, ...(observation?.error ? { manifest_error: observation.error } : {}),
    });
  }
  const items = jsonl(members);
  await save(join(directory, 'ledger-members.jsonl'), items);
  const result = {
    version: 1, produced_at: new Date().toISOString(), receipt_prefix: checkpoint.verified_through,
    distinct_submissions: members.length, verified_signed_manifests: verified, manifest_endpoint_observations: endpointAttempts,
    observed_manifest_members_without_receipt: omittedMembers, manifest_coverage: errors,
    first_unhydrated_receipt_seq: members.find(member => member.manifest_status !== 'observed')?.receipt_seqs[0] ?? null,
    members_sha256: digest(items), upstream_verifier: { file: 'lib/submitcore.ts', sha256: upstreamSha },
    request_budget: options.limit, requests_used: options.limit - state.remaining, stopped_on_rate_limit: state.suspended,
    credit_summary: ledger, credit_entries: creditEntries, protocol, individual_receipts: directDetails,
    note: 'Credit rows and mutable queue states are endpoint reports as observed. Signature verification uses the embedded public key; the site reports its intake-time GitHub attribution. Receipt and client signing timestamps are separate.',
  };
  await saveJson(join(directory, 'ledger-enrichment.json'), result);
  return result;
}

async function verifyEnrichment(directory, snapshot) {
  const manifestBytes = await load(join(directory, 'ledger-enrichment.json'));
  if (!manifestBytes) return {};
  const index = JSON.parse(manifestBytes);
  const bytes = await readFile(join(directory, 'ledger-members.jsonl'));
  if (index.members_sha256 !== digest(bytes) || !sameCursor(index.receipt_prefix, snapshot.cursor) ||
      !pinSet.has(index.upstream_verifier?.sha256)) fail('membership projection differs from enrichment index');
  const { rows } = snapshot;
  const expected = [...groupSubmissions(rows).values()];
  const members = bytes.toString().trimEnd().split('\n').map(line => JSON.parse(line));
  if (members.length !== expected.length || members.length !== index.distinct_submissions) fail('membership count differs from verified chain');
  let verified = 0;
  let omittedMembers = 0;
  const coverage = {};
  for (const [i, member] of members.entries()) {
    const group = expected[i];
    if (!agrees(knownFields(group, ['submission','handle','receivedAt','sigDigest','observed_at','source_url']), member) ||
        JSON.stringify(member.receipt_seqs) !== JSON.stringify(group.receipt_seqs)) fail(`membership differs at submission ${group.submission}`);
    coverage[member.manifest_status] = (coverage[member.manifest_status] ?? 0) + 1;
    if (member.manifest_observed_at) {
      const capture = JSON.parse(await readFile(join(directory, 'ledger-public', `submission-${group.submission}.json`)));
      if (capture.status !== member.manifest_status || capture.meta.observed_at !== member.manifest_observed_at ||
          capture.meta.sha256 !== member.manifest_source_sha256 || capture.meta.url !== member.manifest_source_url ||
          JSON.stringify(capture.data ?? null) !== JSON.stringify(member.manifest) ||
          (capture.projection_sha256 && capture.projection_sha256 !== digest(JSON.stringify(capture.data)))) {
        fail(`membership projection differs from captured submission ${group.submission}`);
      }
    } else if (member.manifest) fail(`membership has manifest without capture provenance at ${group.submission}`);
    if (!member.manifest) continue;
    const item = member.manifest;
    const { manifest, embedded_key_sha256 } = await verifySignature(group, item.signed_manifest, item.signature, item.key_type);
    if (!agrees({ receivedAt: group.receivedAt, sigDigest: group.sigDigest, signed_at: manifest.time, handle: manifest.handle,
      agent: manifest.agent, model: manifest.model, signature_verified: true, embedded_key_sha256 }, item) ||
      item.files.length !== manifest.files.length) fail(`manifest projection differs from signed fields at ${group.submission}`);
    const matched = new Set();
    for (const [n, file] of item.files.entries()) {
      if (!agrees(manifest.files[n], file)) fail(`manifest path and digest differ at ${group.submission}`);
      if (file.receipt_seq === null) { omittedMembers++; continue; }
      const row = rows[file.receipt_seq - 1];
      if (!row || row.submission !== group.submission || !agrees(manifest.files[n], row) || row.entryHash !== file.entryHash || matched.has(row.seq)) {
        fail(`signed file does not match receipt ${file.receipt_seq}`);
      }
      matched.add(row.seq);
    }
    if (matched.size !== group.receipt_seqs.length) fail(`signed manifest omits chain membership at ${group.submission}`);
    verified++;
  }
  if (verified !== index.verified_signed_manifests || omittedMembers !== index.observed_manifest_members_without_receipt ||
      JSON.stringify(coverage) !== JSON.stringify(index.manifest_coverage)) fail('enrichment totals differ from verification');
  return { verified_submission_groups: members.length, verified_signed_manifests: verified };
}

function enrichOptions(args) {
  const options = { prs: new Set(), seqs: new Set(), paths: new Set(), all: false, limit: 30 };
  for (let i = 0; i < args.length; i++) {
    const key = args[i];
    if (key === '--all') { options.all = true; continue; }
    const value = args[++i];
    if (key === '--path' && pathShape.test(value)) { options.paths.add(value); continue; }
    if (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value))) fail(`invalid argument for ${key}`);
    if (key === '--pr') options.prs.add(Number(value));
    else if (key === '--seq') options.seqs.add(Number(value));
    else if (key === '--limit' && Number(value) <= 100) options.limit = Number(value);
    else fail(`invalid argument for ${key}`);
  }
  return options;
}

async function main() {
  const [command, out, ...args] = process.argv.slice(2);
  if (command === 'enrich' && out) {
    const result = await enrich(resolve(out), enrichOptions(args));
    console.log(JSON.stringify(knownFields(result, ['distinct_submissions','verified_signed_manifests','manifest_coverage','requests_used','stopped_on_rate_limit'])));
    return;
  }
  const [option, parent, ...other] = args;
  if (other.length) fail('unexpected arguments');
  if (!out || (option && (option !== '--previous' || !parent))) fail('usage: node ledger.mjs capture|verify EVIDENCE_DIR [--previous EVIDENCE_DIR]');
  const directory = resolve(out);
  if (command === 'capture') {
    const result = await capture(directory, parent ? resolve(parent) : undefined);
    console.log(JSON.stringify({ receipt_count: result.receipt_count, verified_through: result.verified_through, pages: result.pages.length }));
  } else if (command === 'verify') {
    const snapshot = await readVerifiedPrefix(directory, parent ? resolve(parent) : undefined);
    const checked = await verifyPages(directory, snapshot);
    const memberships = await verifyEnrichment(directory, snapshot);
    console.log(JSON.stringify({ receipt_count: snapshot.rows.length, verified_through: snapshot.cursor, ...checked, ...memberships }));
  } else fail('expected capture or verify');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
