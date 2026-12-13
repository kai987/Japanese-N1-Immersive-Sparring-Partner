"""Push-triggered, date-bound draft production. All writes restricted to one progress subtree."""
from pathlib import Path
import os, re, subprocess, base64, datetime as dt, hashlib, json, http.client
from zoneinfo import ZoneInfo
from meter import D, LIMIT, RATES, require, now, digest, packed, request, ceiling, send, meter, totals
import lesson, prompts

ROOT=Path(__file__).resolve().parent
BRANCH='automation/n1-progress'
REPO='kai987/Japanese-N1-Immersive-Sparring-Partner'
JST=ZoneInfo('Asia/Tokyo')

def node(cwd,*args,payload=None):
    env={k:v for k,v in os.environ.items() if k in ('PATH','HOME','LANG','TMPDIR')}
    return json.loads(subprocess.check_output(['node',*map(str,args)],cwd=cwd,env=env,
        input=packed(payload).encode() if payload is not None else None,timeout=120))

def verify_input(contract,intent,today):
    require(set(intent)=={'date','topic','goal'} and all(isinstance(x,str) and x.strip() and
        len(x)<=160 and not re.search(r'https?://|@|sk-|[\n\r<>]',x) for x in intent.values()),'Public brief required')
    date=intent['date']
    require(dt.date.fromisoformat(date).isoformat()==date and date<=today,'Future date')
    cal=node(contract,'scripts/n1-automation.mjs','date',date)
    require(cal['inPlan'] and cal.get('cycle')==2 and cal['day']>=6,'Wrong cycle or date')
    future=dt.date.fromisoformat(date)+dt.timedelta(days=1)
    while future.weekday()>4:future+=dt.timedelta(days=1)
    policy=json.loads((contract/'docs/automation/policy.json').read_text())
    return {**intent,'cycle':2,'day':cal['day'],'remainingStudyDays':cal['daysRemaining'],
            'light':cal['daysRemaining']==0,'nextStudyDate':str(future) if cal['daysRemaining'] else None,
            'practice':policy['practice']}

def public(obj):
    data=packed(obj)
    require(len(data.encode())<800000 and not re.search(
        r'sk-[a-zA-Z0-9_-]{18,}|gh[pousr]_[a-zA-Z0-9_]{18,}|github_pat_|[\w.+-]+@[\w.-]+\.[a-z]{2,}|-----BEGIN |<script|javascript:|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}',data,re.I),
        'Private data, markup or oversize payload. Hold for review.')
    return data

class Remote:
    def __init__(self,date):
        self.prefix='runs/'+date+'/'
        self.date=date
    def api(self,url,body=None):
        conn=http.client.HTTPSConnection('api.github.com',timeout=35)
        try:
            conn.request('GET' if body is None else 'PUT','/repos/'+REPO+'/'+url,
               body=None if body is None else packed(body).encode(),headers={
               'Authorization':'Bearer '+os.environ['GH_TOKEN'],'User-Agent':'n1-local-author',
               'Content-Type':'application/json','Cache-Control':'no-cache'})
            res=conn.getresponse()
            require(res.status in (200,201),'GitHub error '+str(res.status))
            return json.loads(res.read())
        finally:conn.close()
    def inventory(self,ref):
        tree=self.api('git/trees/'+ref+'?recursive=1')
        require(tree['truncated'] is False and tree['tree'],'Incomplete tree')
        return {x['path']:x['sha'] for x in tree['tree'] if x['type']=='blob'}
    def read(self,sha):
        obj=self.api('git/blobs/'+sha)
        require(obj['encoding']=='base64' and obj['sha']==sha,'Bad blob')
        raw=base64.b64decode(obj['content'])
        require(hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()==sha,'Blob mismatch')
        return json.loads(raw)
    def guard(self):
        paths=self.inventory(BRANCH)
        require(all(self.prefix+p not in paths for p in ('source.json','request.json','sync-status.json'))
          and paths.get(self.prefix+'hybrid/start.json')==self.start,'Existing checkpoint or changed intent')
        main=self.inventory('main')
        require('n1-source/'+self.date+'.md' not in main and 'src/data/daily/'+self.date+'.json' not in main,
                'An original already exists')
        require(main.get('docs/automation/policy.json')==self.policy,'Policy changed')
        return paths
    def write(self,name,obj,previous):
        path=self.prefix+'hybrid/'+name+'.json'
        require(name in ('state','candidate','usage') and self.guard().get(path)==previous,'Lost draft ownership')
        raw=(public(obj)+'\n').encode()
        request_body=dict(message='N1 hybrid '+self.date+' '+name,branch=BRANCH,
                          content=base64.b64encode(raw).decode())
        if previous:request_body['sha']=previous
        result=self.api('contents/'+path,request_body)
        sha=result['content']['sha']
        current=self.api('contents/'+path+'?ref='+BRANCH)
        require(current['sha']==sha and base64.b64decode(current['content'])==raw,'CAS readback mismatch')
        return sha

class Budget:
    def __init__(self,ctx,state,save,guard,infer):
        self.ctx,self.state,self.save,self.guard,self.infer=ctx,state,save,guard,infer
        self.rows=state['calls']
        require(state['budgetUSD']=='3' and state['context']==ctx and totals(self.rows)==state['summary'],'Frozen budget or context changed')
    def checkpoint(self):
        self.state['summary']=totals(self.rows)
        self.save(self.state)
    def call(self,stage,source,task):
        req=request(stage,prompts.rules,source,task)
        req_hash=digest(packed(req).encode())
        require(all(r['status']=='complete' for r in self.rows),'Unresolved prior call; no paid retry')
        prior=[r for r in self.rows if r['stage']==stage]
        if prior:
            row,=prior
            value=self.state['responses'][stage]
            require(req_hash==row['inputHash'] and digest(packed(value).encode())==row['outputHash'],'Stage drift')
            return value
        n,cap=ceiling(req)
        require(cap<=D(totals(self.rows)['remainingUSD']),'USD 3 budget guard')
        self.guard()
        row=dict(stage=stage,started=now(),status='reserved',inputHash=req_hash,
                 model=req['model'],reservedUSD=str(cap),rates=RATES[req['model']])
        self.rows.append(row)
        self.checkpoint()
        self.guard()
        try:
            status,_,reply=self.infer(packed(req).encode())
            row['httpStatus']=status
            require(status==200,'API error '+str(status))
            require(reply['model']==req['model'] or reply['model'].startswith(req['model']+'-'),'Model mismatch')
            require(reply['service_tier']=='default','Price tier mismatch')
            u=reply['usage']
            cost=meter(u,row['rates'])
            require(cost<=cap and u['input_tokens']<=n and u['output_tokens']<=req['max_output_tokens'],'Bound mismatch')
            row.update(usage={k:u[k] for k in ('input_tokens','output_tokens','total_tokens','input_tokens_details','output_tokens_details')},costUSD=str(cost))
            require(reply['status']=='completed','Incomplete generation')
            text=''.join(b['text'] for item in reply['output'] if item['type']=='message'
                         for b in item['content'] if b['type']=='output_text')
            value=json.loads(text)
            public(value)
            row.update(status='complete',outputHash=digest(packed(value).encode()))
            self.state['responses'][stage]=value
        except BaseException as exc:
            row.update(status='unresolved',error=type(exc).__name__)
            raise
        finally:
            row['finished']=now()
            self.checkpoint()
        return value

def fresh(ctx):
    return dict(context=ctx,budgetUSD=str(LIMIT),calls=[],summary=totals([]),responses={})

def validate(contract,ctx,draft,temp):
    source=lesson.markdown(draft,ctx)
    public(draft)
    stamp=dt.datetime.now(JST).isoformat()
    path=temp/'n1-source'/(ctx['date']+'.md')
    path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(source)
    check=node(contract,ROOT/'validate.mjs',temp,payload=dict(draft=draft,source=source,stamp=stamp))
    require(check['sourceSha256']==digest(source.encode()),'Source bytes changed')
    return {**draft,'checks':check,'markdown':source}

def run(date,contract,event_path,scheduled=False):
    require(os.environ['GITHUB_REPOSITORY']==REPO and os.environ['GITHUB_REF']=='refs/heads/'+BRANCH,'Wrong branch')
    remote=Remote(date)
    files=remote.inventory(BRANCH)
    start=remote.prefix+'hybrid/start.json'
    require(start in files and ((scheduled and event_path==start and os.environ.get('OWNER')=='standalone-v1') or files[event_path]==subprocess.check_output(
        ['git','rev-parse','HEAD:'+event_path],text=True).strip()),'Trigger moved')
    remote.start=files[start]
    remote.policy=digest_policy= subprocess.check_output(['git','rev-parse','HEAD:docs/automation/policy.json'],cwd=contract,text=True).strip()
    intent=remote.read(remote.start)
    require(intent['date']==date,'Wrong date')
    at=dt.datetime.now(JST)
    require(date<str(at.date()) or at.hour>=9,'Wait for existing 09:00 window')
    ctx=verify_input(contract,intent,str(at.date()))
    if remote.prefix+'hybrid/candidate.json' in files:
        print('Already prepared. Read existing candidate.');return
    state_sha=files.get(remote.prefix+'hybrid/state.json')
    if not state_sha:
        require(event_path==start and not any(k.startswith(remote.prefix+'hybrid/') and k!=start for k in files),
                'Missing ledger: reconcile instead of restarting')
    state=remote.read(state_sha) if state_sha else fresh(ctx)
    require(re.fullmatch(r'sk-[A-Za-z0-9_-]{20,}',os.environ.get('N1_OPENAI_API_KEY','')),'Missing credential')
    def guard():
        current=remote.guard()
        require(current.get(remote.prefix+'hybrid/state.json')==state_sha and
                remote.prefix+'hybrid/candidate.json' not in current,'Lost CAS')
    def commit(state):
        nonlocal state_sha
        state_sha=remote.write('state',state,state_sha)
        print(packed(state['summary']),flush=True)
    def infer(payload):return send(payload,os.environ['N1_OPENAI_API_KEY'])
    guard()
    budget=Budget(ctx,state,commit,guard,infer)
    draft=lesson.author(ctx,budget.call)
    from tempfile import TemporaryDirectory
    with TemporaryDirectory() as tmp:
        result=validate(contract,ctx,draft,Path(tmp))
    guard()
    usage={k:state[k] for k in ('budgetUSD','calls','summary')}
    usage.update(date=date,day=ctx['day'],cycle=2,policyBlob=digest_policy,
                 pricing='https://developers.openai.com/api/docs/pricing',sourceSHA256=result['checks']['sourceSha256'])
    from handoff import check
    with TemporaryDirectory() as folder:
        for label,obj in [('state',state),('candidate',result),('usage',usage)]:
            Path(folder,label+'.json').write_text(public(obj))
        check(Path(folder))
    old=remote.guard().get(remote.prefix+'hybrid/usage.json')
    if old: require(remote.read(old)==usage,'Different accounting')
    else: remote.write('usage',usage,None)
    guard()
    remote.write('candidate',result,None)
    print('Candidate ready for original author review, not a publication.')

if __name__=='__main__':
    import sys
    path=sys.argv[1]
    m=re.fullmatch(r'runs/(\d{4}-\d\d-\d\d)/hybrid/(start|resume-[12])\.json',path)
    require(m,'Expected one dated trigger')
    run(m[1],Path('contract').resolve(),path)
