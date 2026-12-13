"""Single date, single author. Reuse the branch-side ledger even if dispatch is repeated."""
import datetime as dt
from pathlib import Path
import os,sys,json,base64
from cloud import Remote,BRANCH,REPO,node,run,JST,packed,require,verify_input,public,digest
from handoff import check
from tempfile import TemporaryDirectory

# Rotating topics are directions for original lessons, never reused passages.
subjects='交通政策 科学報道 消費者の視点 職場の対話 文化の継承 情報公開 技術と倫理 住環境 生態系 学び方 医療記事の読解 価格と価値 地方自治 表現の自由 災害の記録 調査方法 世代間の対話 仕事と時間 研究評価'.split()
skills='筆者の留保と結論を区別する 前提の違いを読み取る 二つの主張を同じ条件で比較する 比喩と反論の働きを説明する 数値と因果関係の飛躍を見抜く 提案の対象と例外を特定する'.split()
def brief(info):
    d=info['day']-6
    return dict(date=info['date'],topic=subjects[d%len(subjects)],goal=skills[d%len(skills)]) if info['daysRemaining'] else dict(date=info['date'],topic='学びの振り返り',goal='既習の表現を無理なく思い出す')
def create(remote,path,value):
    require(path in [remote.prefix+'hybrid/start.json',remote.prefix+'source.json'],'Restricted write')
    inventory=remote.inventory(BRANCH)
    if path in inventory:
        require(remote.read(inventory[path])==value,'Never overwrite canonical data')
        return
    require(remote.prefix+'request.json' not in inventory and
            'n1-source/'+remote.date+'.md' not in remote.inventory('main'),'Existing lesson or request')
    raw=(json.dumps(value,ensure_ascii=False,indent=2)+'\n').encode()
    public(value)
    obj=remote.api('contents/'+path,dict(branch=BRANCH,message='N1 author '+remote.date+' '+path.split('/')[-1],
        content=base64.b64encode(raw).decode()))
    require(remote.inventory(BRANCH).get(path)==obj['content']['sha'] and
            remote.read(obj['content']['sha'])==value,'Readback mismatch')
def checked_source(remote,contract):
    inventory=remote.inventory(BRANCH)
    with TemporaryDirectory() as temp:
        p=Path(temp)
        for key in ('usage','state','candidate'):
            (p/(key+'.json')).write_text(packed(remote.read(inventory[remote.prefix+'hybrid/'+key+'.json'])))
        result=check(p)
        obj=json.loads((p/'candidate.json').read_bytes())
        require(obj['date']==remote.date and obj['cycle']==2,'Candidate mismatch')
        print('Settled usage',packed(result))
        src=p/'draft.md';src.write_bytes(obj['markdown'].encode())
        import subprocess
        subprocess.run(['node','scripts/n1-automation.mjs','stage',remote.date,dt.datetime.now(JST).isoformat(),src,p/'source.json'],
            cwd=contract,env={'PATH':os.environ['PATH']},check=True)
        out=json.loads((p/'source.json').read_bytes())
        require(out['sha256']==obj['checks']['sourceSha256'] and out['markdown']==obj['markdown'],'Stage mismatch')
        create(remote,remote.prefix+'source.json',out)
def main():
    require(os.environ['GITHUB_REF']=='refs/heads/'+BRANCH and os.environ['GITHUB_REPOSITORY']==REPO,'Author branch only')
    contract=Path('contract').resolve()
    at=dt.datetime.now(JST)
    date=os.environ['DAY']
    require(date==str(dt.date.fromisoformat(date)) and date<=str(at.date()),'Invalid dispatch date')
    cal=node(contract,'scripts/n1-automation.mjs','calendar')
    live=os.environ['MODE']=='live'
    remote=Remote(date)
    files=remote.inventory(BRANCH);main=remote.inventory('main')
    if not live:
        require(os.environ['MODE']=='preview' and len(cal)>0 and files and main,'Preview failed')
        print('Read-only preview. No generation, staging, promotion or paid calls.');return
    require(os.environ.get('OWNER')=='standalone-v1' and at.hour>=9 and date==str(at.date()),'Inactive or early')
    dates=sorted(k for k,x in cal.items() if x.get('cycle')==2 and x['day']>=6 and k<=date)
    if date not in dates:return
    # Revisit unresolved days in order. A stopped earlier date retains its own reservations.
    missing=[d for d in dates if 'runs/'+d+'/source.json' not in files and 'n1-source/'+d+'.md' not in main]
    for target in missing[:3]:
        r=Remote(target); info=node(contract,'scripts/n1-automation.mjs','date',target)
        paths=r.inventory(BRANCH)
        intent=r.prefix+'hybrid/start.json'
        if intent not in paths:
            require(not any(k.startswith(r.prefix) for k in paths),'Reconcile existing author state')
            start=brief(info)
            verify_input(contract,start,date)
            create(r,intent,start)
        run(target,contract,intent,scheduled=True)
        checked_source(r,contract)

if __name__=='__main__':main()
