// Administrative reconciliation only. This is never invoked by a clinical route.
const endpoint = 'https://api.openai.com/v1/organization/costs';
const utcDaySeconds = 86400;
const maxPages = 32;

function USD(value) {
  const match = String(value).match(/^(\d{1,14})(?:\.(\d{1,30}))?(?:e([+-]?\d{1,2}))?$/i);
  if (!match || !['number','string'].includes(typeof value)) throw Error('COST_AMOUNT_INVALID');
  const [,whole,fraction='',exponent='0'] = match;
  const power=9+Number(exponent)-fraction.length;
  const digits=BigInt(whole+fraction);
  if (power>=0) return digits*10n**BigInt(power);
  const divisor=10n**BigInt(-power);
  return (digits+divisor/2n)/divisor;
}

const safeMoney = n => {
  if (n>BigInt(Number.MAX_SAFE_INTEGER)) throw Error('COST_RANGE');
  return Number(n);
};
const dayBoundary = value => Number.isSafeInteger(value) && value>0 && value%utcDaySeconds===0;
const digest = async text => [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))]
  .map(n=>n.toString(16).padStart(2,'0')).join('');

/**
 * Build independently reviewable provider receipts for a single configured
 * project, never derived from client-side identifiers or a doctor's records.
 */
export async function readProviderCosts({ fetcher=fetch, credential, project, start, end }) {
  if (typeof credential!=='string' || !credential || !/^proj_[A-Za-z0-9_-]{1,96}$/.test(project) ||
      !dayBoundary(start) || !dayBoundary(end) || end<=start || end-start>90*utcDaySeconds) throw Error('COST_SCOPE_INVALID');
  const buckets=new Map(), cursors=new Set();
  let cursor;
  for (let page=0;page<maxPages;page++) {
    const url=new URL(endpoint);
    for(const [key,value] of Object.entries({start_time:start,end_time:end,bucket_width:'1d',limit:31})) url.searchParams.set(key,String(value));
    url.searchParams.append('project_ids',project);
    url.searchParams.append('group_by','project_id');
    if(cursor) url.searchParams.set('page',cursor);
    const response=await fetcher(url,{headers:{Authorization:'Bearer '+credential},redirect:'error',cache:'no-store',
      signal:AbortSignal.timeout(15000)});
    if(!response.ok) throw Error('COST_PROVIDER_UNAVAILABLE');
    const envelope=await response.json();
    if(!Array.isArray(envelope?.data) || envelope.data.length>31 || typeof envelope.has_more!=='boolean') throw Error('COST_PROVIDER_PAYLOAD');
    for(const bucket of envelope.data){
      const from=bucket.start_time,to=bucket.end_time;
      if(!dayBoundary(from)||!dayBoundary(to)||from<start||to>end||to-from!==utcDaySeconds||
          !Array.isArray(bucket.results)||bucket.results.length>1||buckets.has(from)) throw Error('COST_BUCKET_INVALID');
      const [row]=bucket.results;
      if(row && (row.project_id!==project||row.amount?.currency?.toLowerCase()!=='usd')) throw Error('COST_SCOPE_MISMATCH');
      const billed_nusd=row?safeMoney(USD(row.amount.value)):null;
      const receipt_sha256=await digest(JSON.stringify(['openai.costs.day.v1',project,from,to,row?.amount?.value??null]));
      buckets.set(from,{start_epoch:from,end_epoch_exclusive:to,billed_nusd,receipt_sha256});
    }
    if(!envelope.has_more) return {schema:'nexa.provider-costs.utc.v1',provider:'openai',
      attribution:'project_only',time_basis:'UTC',import_ready:false,receipts:[...buckets.values()].sort((a,b)=>a.start_epoch-b.start_epoch)};
    cursor=envelope.next_page;
    if(typeof cursor!=='string'||cursor.length<1||cursor.length>512||cursors.has(cursor)) throw Error('COST_PAGE_INVALID');
    cursors.add(cursor);
  }
  throw Error('COST_PAGE_LIMIT');
}
