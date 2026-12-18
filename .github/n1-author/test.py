import copy, unittest, tempfile, sys, json
from pathlib import Path
from datetime import date,timedelta
from meter import *
from lesson import good, arrangement, position,review_grammar,explain
from cloud import Budget,fresh,verify_input,public
class Tests(unittest.TestCase):
    def setUp(self):
        self.ctx=dict(date='2026-12-14',day=6)
        self.book=fresh(self.ctx)
        self.calls=0
        self.checkpoints=[]
        self.b=Budget(self.ctx,self.book,lambda s:self.checkpoints.append(copy.deepcopy(s)),lambda:None,self.infer)
    def infer(self,data):
        self.calls+=1
        req=json.loads(data)
        self.assertEqual(req['tools'],[])
        self.assertFalse(req['store'])
        self.assertEqual(self.checkpoints[-1]['calls'][-1]['status'],'reserved')
        usage=dict(input_tokens=599,input_tokens_details=dict(cached_tokens=0,cache_write_tokens=0,
            cache_write_tokens_details=dict(ttl_30m_tokens=0,ttl_12h_tokens=0)),
            output_tokens=2419,output_tokens_details=dict(reasoning_tokens=0),total_tokens=3018)
        return 200,None,dict(model=req['model'],service_tier='default',usage=usage,status='completed',
            output=[dict(type='message',content=[dict(type='output_text',text='{"result":"ok"}')])])
    def ask(self):return self.b.call('plan-language','fixture','plan')
    def test_combined_day(self):
        import daily_cap as dc
        self.assertEqual(dc.cap("2028-02-01"),D("3.4482758"))
        self.assertEqual(dc.tokyo("2026-12-14T15:00:00Z"),"2026-12-15")
        self.b.day=dc.tokyo(now())
        self.b.earlier=dc.cap(self.b.day)-D("0.01")
        with self.assertRaisesRegex(ValueError,"Shared daily"):
            self.ask()
        self.assertEqual(self.calls,0)
        self.assertEqual(self.b.rows,[])
        self.b.earlier=D(0)
        self.ask()
        self.assertEqual(dc.n1_spend({self.ctx['date']:self.book},self.b.day,totals),(D("0.025388"),D(0)))
        self.b.earlier=dc.cap(self.b.day)
        self.ask()
        self.assertEqual(self.calls,1)

    def test_cost_and_reuse(self):
        self.assertEqual(self.ask(),self.ask())
        self.assertEqual(self.calls,1)
        self.assertEqual(D(self.book['summary']['costUSD']),D('0.025388'))
        self.assertEqual(self.book['summary']['tokens']['total'],3018)
        with self.assertRaises(ValueError):self.b.call('plan-language','changed','plan')
    def test_unresolved(self):
        def timeout(data):raise TimeoutError()
        self.b.infer=timeout
        with self.assertRaises(TimeoutError):self.ask()
        self.assertGreater(D(self.book['summary']['heldUSD']),0)
        with self.assertRaises(ValueError):self.ask()
    def test_full_budget(self):
        # Synthetic 2.6 USD spent; the next ceiling no longer fits.
        u=dict(input_tokens=250000,input_tokens_details=dict(cached_tokens=0,cache_write_tokens=0,
            cache_write_tokens_details=dict(ttl_30m_tokens=0,ttl_12h_tokens=0)),
            output_tokens=15000,output_tokens_details=dict(reasoning_tokens=0),total_tokens=265000)
        self.b.rows.append(dict(stage='other',status='complete',costUSD='2.6',rates=RATES[ASTRA],usage=u,reservedUSD='2.9'))
        with self.assertRaisesRegex(ValueError,'budget guard'):self.b.call('immersion-reading','a','b')
        self.assertEqual(self.calls,0)
    def test_cas(self):
        def lost(state):raise ValueError('lost')
        self.b.save=lost
        with self.assertRaises(ValueError):self.ask()
        self.assertEqual(self.calls,0)
    def test_balancing(self):
        self.assertFalse(good([1,2,3,0,1,2,3,0,1,2]))
        self.assertFalse(good([0,3,1,2,0,3,1]))
        self.assertFalse(good([1,1,1,2,3,0,2,3,0]))
        for n in range(131):
            key=str(date(2026,12,14)+timedelta(n))
            a=arrangement(key,[5,5,7])
            self.assertTrue(all(map(good,[a,a[:5],a[5:10],a[10:]])))
            self.assertEqual(a,arrangement(key,[5,5,7]))
            for target in a:
                q=dict(prompt='q',options=list('abcd'),answer=2)
                position(q,target)
                self.assertEqual(q['options'][target],'c')
    def test_naturalness(self):
        q=dict(prompt='＿＿ ＿＿ ★ ＿＿。',options=['甲','乙','丙','丁'],answer=2)
        v=dict(question=q,order=[0,1,2,3],unique=True,natural=True,reason='自然な語順と文脈を確認した',completedSentence='前後の条件は甲乙丙丁。')
        self.assertEqual(review_grammar([v],1),[q])
        for change in [dict(order=[0,1,3,2]),dict(natural=False),dict(unique=False),dict(completedSentence='語句を欠いた不自然な文')]:
            with self.assertRaises(ValueError):review_grammar([{**v,**change}],1)
    def test_solve(self):
        s=dict(n=1,answer=1,explanation='理由',optionNotes=['a','b','c','d'],ambiguous=False)
        for change in [dict(ambiguous=True),dict(answer=0),dict(explanation='ゼロ始まりで1→0→2→3')]:
            with self.assertRaises(ValueError):explain([dict(answer=1)],[{**s,**change}])
    def test_targeted_blind_review(self):
        from lesson import resolve_vocabulary
        q=dict(prompt='旧文',options=list('abcd'),answer=2)
        sol=dict(n=1,answer=2,ambiguous=True,explanation='不自然な文',optionNotes=list('abcd'))
        items=[dict(n=1,prompt=q['prompt'],options=q['options'])]
        seen=[]
        def ask(stage,src,task):
            seen.append(stage)
            if stage=='edit-vocabulary':
                return dict(edits=[dict(n=1,prompt='改めた文')])
            self.assertEqual(json.loads(src),[dict(items[0],prompt='改めた文')])
            return dict(solutions=[dict(sol,ambiguous=False)])
        fixed=resolve_vocabulary([q],1,items,dict(solutions=[sol]),ask)
        self.assertEqual(seen,['edit-vocabulary','blind-vocabulary'])
        self.assertEqual(q['prompt'],'改めた文')
        self.assertTrue(sol['ambiguous'])
        explain([q],fixed)
        with self.assertRaises(ValueError):explain([q],[sol])
        with self.assertRaises(ValueError):
            resolve_vocabulary([q],0,items,dict(solutions=[sol]),ask)
        with self.assertRaises(ValueError):
            resolve_vocabulary([q],1,items,dict(solutions=[sol]),ask)
        self.assertEqual(resolve_vocabulary([q],1,items,dict(solutions=fixed),None),fixed)

    def test_public(self):
        with self.assertRaises(ValueError):public({'bad':'test@example.org'})
    def test_calendar(self):
        def calendar(d):
            return verify_input(Path('contract').resolve(),dict(date=d,topic='試験',goal='動作確認'),'2027-04-22')
        self.assertEqual(calendar('2026-12-14')['day'],6)
        self.assertTrue(calendar('2027-04-22')['light'])
        for d in ['2026-12-11','2026-12-13','2026-12-19']:
            with self.assertRaises(ValueError):calendar(d)
class Confirm(unittest.TestCase):
    def call(self,heads,old='old',content=b'correct',other=None):
        import hashlib,base64
        from cloud import Remote, BRANCH
        from unittest.mock import patch
        remote=Remote('2026-12-18')
        raw=b'correct'
        sha=hashlib.sha1(b'blob 7\0'+raw).hexdigest()
        commit='a'*40
        path=remote.prefix+'hybrid/state.json'
        def get(url):
            if url.startswith('contents/'):
                self.assertNotIn('ref='+BRANCH,url)
                return dict(sha=sha,encoding='base64',content=base64.b64encode(content))
            if url.startswith('git/ref/'):
                return dict(ref='refs/heads/'+BRANCH,object=dict(type='commit',sha=heads.pop(0)))
            return dict(truncated=False,tree=[dict(path=path,type='blob',sha=sha if other=='same' else other or old)])
        remote.api=get
        with patch('time.sleep'):
            self.assertEqual(remote.confirm(path,raw,dict(commit=dict(sha=commit),content=dict(sha=sha)),old),sha)
    def test_stale_read(self):self.call(['b'*40,'a'*40])
    def test_same_bytes_on_new_head(self):self.call(['b'*40],other='same')
    def test_conflict(self):
        with self.assertRaisesRegex(ValueError,'Concurrent'):self.call(['b'*40],other='changed')
    def test_corruption(self):
        with self.assertRaisesRegex(ValueError,'bytes'):self.call([],content=b'corrupt')
    def test_bounded(self):
        with self.assertRaisesRegex(ValueError,'Unconfirmed'):self.call(['b'*40]*3)

if __name__=='__main__':unittest.main(verbosity=2)
