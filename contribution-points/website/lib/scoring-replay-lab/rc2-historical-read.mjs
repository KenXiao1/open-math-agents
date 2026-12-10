import {broker, localReviewCookie, parseReview, reviewEnabled} from './review-transport.mjs';
import {privateHeaders, unavailable} from './transport.mjs';

export async function GET(req) {
  if (!reviewEnabled(req) || process.env.LTS_PRIVATE_RC_UI !== '1') return unavailable();
  const visitor = localReviewCookie(req.headers);
  if (!visitor) return unavailable();
  try {
    const scope = parseReview(new URLSearchParams({scope:'fixture:partial-x-y-scope',limit:'1'}));
    const confirmation = await broker(scope, visitor);
    if (confirmation.denied) return unavailable();
    const origin = process.env.LTS_HISTORICAL_READ_ORIGIN;
    const key = process.env.LTS_HISTORICAL_READ_CAPABILITY;
    if (confirmation.body?.status !== 'current' ||
        !/^http:\/\/127\.0\.0\.1:[1-9][0-9]{3,4}$/.test(origin ?? '') ||
        !/^[a-f0-9]{64}$/.test(key ?? '')) return unavailable();
    const selector = new URL(req.url).search;
    if (selector.length > 200) return unavailable();
    const response = await fetch(origin + '/v1/timeline' + selector, {
      headers:{authorization:'Bearer ' + key}, cache:'no-store', redirect:'error', signal:AbortSignal.timeout(6000),
    });
    if (![200,400].includes(response.status)) return unavailable();
    const input = await response.text();
    if (input.length > 500000) return unavailable();
    return Response.json(JSON.parse(input), {status:response.status,headers:privateHeaders});
  } catch {
    return unavailable();
  }
}
