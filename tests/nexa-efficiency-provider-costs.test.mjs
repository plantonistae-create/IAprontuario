import test from 'node:test';
import assert from 'node:assert/strict';
import {readProviderCosts} from '../supabase/functions/_shared/nexa-efficiency-provider-costs.mjs';

const start=Date.UTC(2026,11,1)/1000, day=86400, end=start+3*day;
const project='proj_synthetic';
const args={project,start,end,credential:'synthetic-test-only'};
const row=(n,value,id=project)=>({start_time:start+n*day,end_time:start+(n+1)*day,
  results:value===null?[]:[{project_id:id,amount:{value,currency:'usd'}}]});
const response=(data,more=false,cursor)=>Response.json({data,has_more:more,next_page:cursor});

test('provider reconciliation uses fixed official endpoint and immutable project-scope UTC receipts',async()=>{
  let calls=0;
  const result=await readProviderCosts({...args,fetcher:async(url,options)=>{
    assert.equal(url.origin,'https://api.openai.com');
    assert.equal(url.pathname,'/v1/organization/costs');
    assert.equal(url.searchParams.get('project_ids'),project);
    assert.equal(options.redirect,'error');
    return ++calls===1?response([row(0,'0.0100000095'),row(1,null)],true,'cursor'):response([row(2,1e-9)]);
  }});
  assert.equal(calls,2);
  assert.deepEqual(result.receipts.map(r=>r.billed_nusd),[10000010,null,1]);
  assert.ok(result.receipts.every(r=>/^[a-f0-9]{64}$/.test(r.receipt_sha256)));
  assert.equal(result.import_ready,false);
  assert.equal(result.attribution,'project_only');
  assert.equal(result.receipts[0].start_epoch,start);
  assert.doesNotMatch(JSON.stringify(result),/synthetic-test-only|doctor|encounter/);
});

test('provider collector fails closed on duplicate buckets, wrong project and repeated cursor',async()=>{
  for(const [data,expected] of [
    [[row(0,1),row(0,1)],/COST_BUCKET_INVALID/],
    [[row(0,1,'proj_foreign')],/COST_SCOPE_MISMATCH/],
    [[row(0,-1)],/COST_AMOUNT_INVALID/],
  ]) await assert.rejects(readProviderCosts({...args,fetcher:async()=>response(data)}),expected);
  await assert.rejects(readProviderCosts({...args,fetcher:async()=>response([],true,'same')}),/COST_PAGE_INVALID/);
});
