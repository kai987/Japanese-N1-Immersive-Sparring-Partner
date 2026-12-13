"""Read-only preflight of the original and mapped daily object, before the existing sync request."""
from pathlib import Path
import json,sys
from meter import totals,require,digest,packed
from lesson import review_grammar,questions,good,arrangement,markdown,blind

def read(root,name):
    return json.loads((root/(name+'.json')).read_text())

def check(root,request=None):
    state=read(root,'state')
    usage=read(root,'usage')
    draft=read(root,'candidate')
    ctx=state['context']
    date=ctx['date']
    require(ctx['cycle']==2 and ctx['day']>=6 and usage['date']==draft['date']==date and
            draft['day']==ctx['day']==usage['day'],'Date or Day drift')
    require(usage['budgetUSD']==state['budgetUSD']=='3' and usage['calls']==state['calls']
            and totals(usage['calls'])==state['summary']==usage['summary'],'Invalid budget ledger')
    stages=['plan-language','immersion-reading']+([] if ctx['light'] else ['grammar-review'])+['blind-check']
    require([r['stage'] for r in usage['calls'] if r['status']=='complete']==stages and
            all(r['status']=='complete' and r['outputHash']==digest(packed(state['responses'][r['stage']]).encode())
                for r in usage['calls']),'Missing settled API stage')
    source=markdown(draft,ctx)
    require(source==draft['markdown'] and digest(source.encode())==usage['sourceSHA256']==draft['checks']['sourceSha256'],
            'Original draft differs from validation')
    daily=draft['daily']
    lesson=daily['lesson']
    groups=lesson.get('practice',{}).get('groups',[])
    require(bool(groups)!=ctx['light'],'Incorrect final-day exception')
    qs=questions(groups)
    review=draft['review']
    if groups:
        counts=[len(groups[0]['questions']),len(groups[1]['questions']),sum(len(g['questions']) for g in groups[2:])]
        key=[q['answer'] for q in qs]
        require(key==arrangement(date,counts) and good(key) and
                [i+1 for i in key]==review['positions'],'Answer-position check failed')
        require(review_grammar(review['grammar'],ctx['practice']['grammarQuestions'])==groups[1]['questions'],
                'Grammar differs from reviewed version')
    main=lesson['reading']['question']
    items=blind(groups,lesson['immersion'],main)
    require(digest(packed(items).encode())==review['blindSHA256'] and len(items)==review['blindCount'],'Blind input differs')
    for n,(answer,q) in enumerate(zip(state['responses']['blind-check']['solutions'],qs+[main],strict=True),1):
        require(answer['n']==n and answer['ambiguous'] is False and answer['answer']==q['answer']
                and q['optionNotes']==answer['optionNotes'],'Blind answer mismatch')
    if request is not None:
        source_record=read(root.parent,'source')
        require(source_record['targetDate']==date and source_record['markdown']==source and
                source_record['sha256']==digest(source.encode()) and source_record['bytes']==len(source.encode()),
                'Canonical source differs')
        require(request['targetDate']==date,'Wrong request date')
        mapped=request['daily']
        require(mapped['merged'] is False and mapped['reviewFocus']==daily['reviewFocus']
                and all(mapped['lesson'].get(k)==v for k,v in lesson.items()),'Mapping changed teaching material')
    return usage['summary']

if __name__=='__main__':
    print(packed(check(Path(sys.argv[1]),json.loads(Path(sys.argv[2]).read_bytes()) if len(sys.argv)>2 else None)))
