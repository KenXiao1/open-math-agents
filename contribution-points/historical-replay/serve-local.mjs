import {timingSafeEqual} from 'node:crypto';
import {createServer} from 'node:http';
import {loadRetainedCohort, serveHistoricalRead} from './read.mjs';

const source = process.argv[2];
const secret = process.env.LTS_HISTORICAL_CAPABILITY;
if (!source || !/^[a-f0-9]{64}$/.test(secret ?? '')) throw new Error('Local source and capability required');
const cohort = loadRetainedCohort(source);
const expected = Buffer.from('Bearer ' + secret);

const server = createServer(async (req,res) => {
  const credentials = Buffer.from(req.headers.authorization ?? '');
  if (credentials.length !== expected.length || !timingSafeEqual(credentials,expected)) {
    res.writeHead(403, {'Cache-Control':'private, no-store'}).end();
    return;
  }
  try {
    const url = new URL(req.url ?? '', 'http://127.0.0.1');
    if (url.pathname !== '/v1/timeline' || (req.url?.length ?? 0) > 1024) {
      res.writeHead(404, {'Cache-Control':'private, no-store'}).end();
      return;
    }
    const answer = serveHistoricalRead(new Request(url, {method:req.method}), cohort);
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    res.end(await answer.text());
  } catch {
    res.writeHead(503, {'Cache-Control':'private, no-store'}).end();
  }
});
server.listen(0, '127.0.0.1', () => console.log('http://127.0.0.1:' + server.address().port));
