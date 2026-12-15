"""Prepare a public draft. Never write the canonical source, request or live lesson."""
import copy
import random
import re
import unicodedata
from meter import require, packed, digest
import prompts

GUIDE='https://sydney.jpf.go.jp/jpf/jpfmedia/JLPT_December_2025_Australia_Test_Guide.pdf#page=19'

def canon(s):
    return re.sub(r'[\s、。,.「」・]', '', unicodedata.normalize('NFKC',s))

def identity(day,kind,data):
    return day+'-'+kind+'-'+digest(packed(data).encode())[:16]

def valid_question(q):
    require(isinstance(q['prompt'],str) and q['prompt'].strip() and
            type(q['answer']) is int and 0<=q['answer']<4 and
            len(q['options'])==4 and all(isinstance(o,str) and o.strip() for o in q['options']) and
            len({canon(o) for o in q['options']})==4,'Malformed question or duplicate options')

def good(seq):
    # Reject consecutive triples, period 2/3/4, and any four-answer ascending/descending cycle.
    if not seq:return True
    counts=[seq.count(i) for i in range(4)]
    if max(counts)-min(counts)>1:return False
    if any(len(set(seq[i:i+3]))==1 for i in range(len(seq)-2)):return False
    if any(seq[i:i+3]==seq[i+4:i+7] for i in range(len(seq)-6)):return False
    for n in (2,3,4):
        if any(seq[i:i+n]==seq[i+n:i+2*n] for i in range(len(seq)-2*n+1)):return False
    return not any(len({(b-a)%4 for a,b in zip(seq[i:i+3],seq[i+1:i+4])})==1
                   for i in range(len(seq)-3))

def arrangement(date,counts):
    rng=random.Random('N1/cycle2/'+date)
    for _ in range(20000):
        chunks=[]
        for size in counts:
            a=list(range(4))*(size//4)+rng.sample(range(4),size%4)
            rng.shuffle(a)
            chunks.append(a)
        whole=sum(chunks,[])
        if all(map(good,[whole,*chunks])):return whole
    raise ValueError('No balanced assignment')

def review_grammar(rows,count):
    require(len(rows)==count,'Missing grammar reviews')
    stars=0
    for r in rows:
        q=r['question']
        valid_question(q)
        require(r['natural'] is True and r['unique'] is True and len(r['reason'].strip())>=8,
                'Unresolved naturalness or competing answer')
        sentence=canon(r['completedSentence'])
        require(len(sentence)>6 and canon(q['options'][q['answer']]) in sentence,'Check completed sentence')
        if '★' in q['prompt']:
            stars+=1
            order=r['order']
            require(sorted(order)==list(range(4)) and q['answer']==order[2],
                    'Incorrect ordering or star answer')
            require(re.search(r'[_＿]{2,}\s*[_＿]{2,}\s*★\s*[_＿]{2,}',q['prompt']) and
                    canon(''.join(q['options'][i] for i in order)) in sentence,
                    'Ordering fragments do not form reviewed sentence')
        else:
            require(not r['order'],'Unexpected permutation')
    require(stars==1,'Expected one word-order practice')
    return [r['question'] for r in rows]

def position(q,target):
    valid_question(q)
    old=q['answer']
    opts=q['options']
    opts[target],opts[old]=opts[old],opts[target]
    q['answer']=target

def questions(groups):
    return [q for g in groups for q in g['questions']]

def blind(groups,immersion,main):
    result=[]
    for group in [*groups,dict(paragraphs=immersion['paragraphs'],questions=[main])]:
        for q in group['questions']:
            result.append(dict(n=len(result)+1,prompt=q['prompt'],options=q['options'],
                paragraphs=group['paragraphs'],instructions=group.get('instructions',''),
                table=group.get('table')))
    return result

def explain(qs,solutions):
    require(len(qs)==len(solutions),'Wrong solution count')
    for n,(q,sol) in enumerate(zip(qs,solutions),1):
        require(sol['n']==n and sol['ambiguous'] is False and sol['answer']==q['answer'],
                f'Blind review disagreed or found ambiguity at Q{n}')
        notes=sol['optionNotes']
        require(len(notes)==4 and all(isinstance(v,str) and v.strip() for v in notes)
                and sol['explanation'].strip(),'Incomplete option notes')
        require(not re.search(r'ゼロ始|ゼロから|0始ま|0番目|0→|→0|zero.based|0から数え|下标|下標',
                              packed([notes,sol['explanation']]),re.I),'Technical index leaked into explanation')
        q.update(explanation=sol['explanation'],optionNotes=notes)

def assign_groups(a,b,ctx,rev):
    if ctx['light']:
        require(not a['vocabulary'] and not a['grammar'] and not b['groups'],'Final day is light')
        return []
    policy=ctx['practice']
    g=review_grammar(rev,policy['grammarQuestions'])
    require(len(a['vocabulary'])==policy['vocabularyQuestions'],'Wrong word count')
    sub=policy['readingQuestions']
    kinds=sum(([key]*sub[key if key!='long' else 'longMinimum'] for key in ('short','medium','long','comparison','information')),[])
    require([x['kind'] for x in b['groups']]==kinds and all(len(x['questions'])==1 and x['paragraphs']
            for x in b['groups']) and b['groups'][-1].get('table'),'Reading coverage')
    groups=[dict(kind='vocabulary',title='語彙｜読み・文脈・言い換え・用法',instructions='最も適切なものを一つ選びなさい。',paragraphs=[],questions=a['vocabulary']),
            dict(kind='grammar',title='文法｜文型・組み立て・文章の文法',instructions='最も適切なものを一つ選びなさい。★の問題では四つの語句をすべて使います。',paragraphs=[],questions=g),*b['groups']]
    for i,group in enumerate(groups):
        group['category']=group['kind'] if i<2 else 'reading'
    return groups

EDIT_VOCABULARY = """An independent solver rejected these vocabulary questions. Edit ONLY their
Japanese prompts. Keep the given four options in order, the same skill, context, register and
intended answer. Make the correct option sound fully idiomatic in the completed sentence.
If necessary use a short description with a blank for a noun, rather than forcing a verb
ending after a noun. Avoid grammatical giveaways. Plausible alternatives must fail on meaning.
Do not reveal the answer in the stem or mention review. Return JSON {edits:[{n,prompt}]}
in the given order using the supplied item numbers. No explanations or other fields."""

def resolve_vocabulary(qs, vocabulary_count, original, solved, ask):
    """Only once, edit rejected vocabulary stems and solve those new stems blind."""
    answers=copy.deepcopy(solved['solutions'])
    require(len(answers)==len(qs)==len(original),'Wrong solution count')
    rejected=[]
    for n,(q,sol) in enumerate(zip(qs,answers,strict=True),1):
        require(sol['n']==n and type(sol['ambiguous']) is bool and
                type(sol['answer']) is int and 0<=sol['answer']<4,'Malformed blind solution')
        if sol['ambiguous'] or sol['answer']!=q['answer']:
            require(n<=vocabulary_count,f'Blind review requires specialist revision at Q{n}')
            rejected.append(dict(n=n,question=q,concern=sol['explanation']))
    if not rejected:
        return answers
    edits=ask('edit-vocabulary',packed(rejected),EDIT_VOCABULARY)['edits']
    require(len(edits)==len(rejected),'Wrong edit count')
    subset=[]
    for i,(item,edit) in enumerate(zip(rejected,edits,strict=True),1):
        n=item['n']
        require(set(edit)=={'n','prompt'} and edit['n']==n and isinstance(edit['prompt'],str)
                and canon(edit['prompt'])!=canon(qs[n-1]['prompt']),'Missing or invalid vocabulary edit')
        qs[n-1]['prompt']=edit['prompt']
        valid_question(qs[n-1])
        # No key, hints, issue history, or first solution goes to the recheck.
        subset.append(dict(original[n-1],n=i,prompt=edit['prompt']))
    fresh=ask('blind-vocabulary',packed(subset),prompts.last)['solutions']
    require(len(fresh)==len(subset),'Missing blind vocabulary recheck')
    for i,(item,sol) in enumerate(zip(rejected,fresh,strict=True),1):
        require(sol['n']==i and type(sol['answer']) is int,'Invalid blind vocabulary numbering')
        answers[item['n']-1]=dict(sol,n=item['n'])
    # The same explain() gate still requires unambiguous answers for every item.
    return answers

def author(ctx,ask):
    date=ctx['date']
    light=ctx['light']
    brief=packed(ctx)
    # Work on copies so that no reordering mutates a persisted, paid response.
    a=copy.deepcopy(ask('plan-language',brief,prompts.light_plan if light else prompts.first))
    b=copy.deepcopy(ask('immersion-reading',brief,prompts.light_text if light else prompts.second))
    require([t['minutes'] for t in a['plan']['blocks']]==([2,3,3,2,2,3] if light else [30,45,25,30,100,20]),'Wrong time allocation')
    rev=[] if light else copy.deepcopy(ask('grammar-review',packed(a['grammar']),prompts.review)['reviews'])
    groups=assign_groups(a,b,ctx,rev)
    q=questions(groups)
    sizes=[len(a['vocabulary']),len(a['grammar']),sum(len(x['questions']) for x in b['groups'])]
    for row in rev:
        if row["order"]:row["unshuffled"]=row["question"]["options"].copy()
    positions=arrangement(date,sizes)
    for x,target in zip(q,positions,strict=True):position(x,target)
    main=b['mainQuestion']
    valid_question(main)
    immersion=b['immersion']
    require(len(immersion['paragraphs'])==len(immersion['analysis'])==len(immersion['translations'])>0,
            'Immersion alignment')
    blind_input=blind(groups,immersion,main)
    # Convert the review permutation to the final learner-visible order.
    for row,question in zip(rev,q[sizes[0]:sizes[0]+sizes[1]],strict=True):
        old_order=row["order"]
        if old_order:
            # review_grammar produced a copy of Sol's possibly repaired options.
            original_options=row.pop("unshuffled")
            row["order"]=[question["options"].index(original_options[i]) for i in old_order]
            require(row["order"][2]==question["answer"],"Star position mismatch")
    solve=ask('blind-check',packed(blind_input),prompts.last)
    answers=resolve_vocabulary(q+[main],sizes[0],blind_input,solve,ask)
    blind_input=blind(groups,immersion,main)
    explain(q+[main],answers)
    for row in rev:
        if row["order"]:
            order='→'.join("①②③④"[index] for index in row["order"])
            x=row["question"]
            shown=''.join(re.findall('[①②③④]',x['explanation']))
            if len(shown)>=4:
                require(shown[:4]==order.replace('→',''),'Incorrect displayed permutation')
            if len(shown)<4:x['explanation']=order+'。'+x['explanation']
    for item in q+[main]:
        item['id']=identity(date,'question',[item['prompt'],item['options'],item['answer']])
    for group in groups:
        group['id']=identity(date,'group',[group['title'],group['paragraphs'],[x['id'] for x in group['questions']]])
    require(len({item['id'] for item in q+[main]})==len(q)+1,'Duplicate question')
    lesson=dict(date=date,day=ctx['day'],title=b['title'],subtitle=b['subtitle'],
                estimatedMinutes=15 if light else 250,immersion=dict(immersion,title=b['title']),
                reading=dict(title=b['title'],paragraphs=immersion['paragraphs'],question=main))
    if groups:
        lesson['practice']=dict(schemaVersion=1,date=date,day=ctx['day'],title='言語知識・読解の分類練習',
           estimatedMinutes=55,sourcePath='n1-source/'+date+'.md',
           sourceNote='本教材は試験の出題形式に沿ったオリジナル練習であり、公式の過去問題ではありません。',
           formatSources=[GUIDE],groups=groups)
    result=dict(lesson=lesson,reviewFocus=b['reviewFocus'],merged=False)
    require(len(result['reviewFocus'])==3,'Review focus count')
    return dict(date=date,cycle=2,day=ctx['day'],plan=a['plan'],daily=result,
                review=dict(positions=[x+1 for x in positions],grammar=rev,
                blindCount=len(blind_input),blindSHA256=digest(packed(blind_input).encode())))

def markdown(draft,ctx):
    l=draft['daily']['lesson']
    plan=draft['plan']
    s=[f"# 第2期 Day {l['day']} / 99｜{l['date']}｜{l['title']}",l['subtitle'],
       f"残りの学習日 {ctx['remainingStudyDays']} 日。",'## 学习前の確認',plan['review'],
       f"## 学習計画（{l['estimatedMinutes']}分）"]
    for block in plan['blocks']:
        s.extend(['### '+block['title']+' · '+str(block['minutes'])+'分',block['task']])
    s+=['同日 IT/AI 日报通过核验后再展示对应的学习卡片。未就绪时先完成其余练习，不沿用前一天的内容。',
        '### 最低完成线与负荷调整',plan['minimum'],plan['fatigue'],'### 振り返りと調整',plan['next'],'## 没入読解']
    for triple in zip(*(l['immersion'][k] for k in ('paragraphs','translations','analysis')),strict=True):
        s.extend(triple)
    def question(q):
        s.extend([q['prompt']]+[str(i+1)+'. '+v for i,v in enumerate(q['options'])])
    s.append('## 本文の主旨確認')
    question(l['reading']['question'])
    if 'practice' in l:
        p=l['practice']
        s+=['## 分類練習 · 55 分',p['sourceNote'],*p['formatSources']]
        for g in p['groups']:
            s.extend(['### '+g['title'],g['instructions'],*g['paragraphs']])
            if 'table' in g:
                t=g['table']
                s.extend([t['caption'],' | '.join(t['headers']),*[' | '.join(r) for r in t['rows']]])
            for q in g['questions']:question(q)
    s+=['## 復習の観点']+[x['type']+'　'+x['title']+'　'+x['detail'] for x in draft['daily']['reviewFocus']]
    s+=['## 错题复习','仅复习本人实际提交且确认答错的题目。没有可核实的记录时跳过，不把未作答计为错误。']
    return '\n\n'.join(s)+'\n'
