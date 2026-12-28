"""Per-issue reservations and receipts. USD, standard Responses, text only."""
import datetime as dt

import hashlib
import http.client
import json

from decimal import Decimal as D

LIMIT = D("3")
SOL, ASTRA = "gpt-6.2-sol", "gpt-6.3-astra"
# Ordinary, cache read, 30m write, 12h write, output per million.
RATES = {SOL: ["2","0.1","2.5","5","10"], ASTRA: ["8","0.4","10","20","40"]}
STAGES = {"plan-language":(SOL,7200),"immersion-reading":(ASTRA,12500),"grammar-review":(ASTRA,5800),"blind-check":(ASTRA,11800),
          "edit-vocabulary":(SOL,2800),"blind-vocabulary":(ASTRA,4400),
          "edit-star-v1":(ASTRA,4800),"blind-star-v1":(ASTRA,4800)}

def require(condition, message):
    if not condition:
        raise ValueError(message)

def now():
    return dt.datetime.now(dt.timezone.utc).isoformat()

def packed(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",",":"))

def digest(b):
    return hashlib.sha256(b).hexdigest()

def meter(usage,rates):
    i,o=usage["input_tokens"],usage["output_tokens"]
    details=usage["input_tokens_details"]
    c,w=details["cached_tokens"],details["cache_write_tokens"]
    split=details["cache_write_tokens_details"]
    short,long=split["ttl_30m_tokens"],split["ttl_12h_tokens"]
    r=usage["output_tokens_details"]["reasoning_tokens"]
    require(all(type(x) is int and x>=0 for x in [i,o,c,w,short,long,r]) and
            c+w<=i<272000 and short+long==w and i+o==usage["total_tokens"] and r<=o,
            "Unexpected usage. Reconcile before continuing.")
    return sum(D(price)*n for price,n in zip(rates,[i-c-w,c,short,long,o],strict=True))/1000000

def ceiling(req):
    # Entire JSON, UTF-8 byte bound plus framing allowance. No tools, previous responses or conversation.
    n=len(packed(req).encode())+4096
    require(n<272000, "Input too large for the short-context budget rule")
    rates=RATES[req["model"]]
    return n,(D(rates[2])*n+D(rates[-1])*req["max_output_tokens"])/1000000

def request(stage,dev,sources,task):
    model,cap=STAGES[stage]
    return dict(model=model,instructions=dev,input=[dict(role="user",content=[
        dict(type="input_text",text=sources,prompt_cache_breakpoint={"mode":"explicit"}),
        dict(type="input_text",text=task)])],text={"format":{"type":"json_object"}},
        reasoning={"effort":"low"},max_output_tokens=cap,service_tier="default",
        prompt_cache_options={"mode":"explicit","ttl":"30m"},store=False,tools=[])

def send(payload,key):
    conn=http.client.HTTPSConnection("api.openai.com",timeout=480)
    try:
        conn.request("POST","/v1/responses",body=payload,headers={
            "Content-Type":"application/json","Authorization":"Bearer "+key})
        res=conn.getresponse()
        return res.status,res.getheader("x-request-id"),json.loads(res.read())
    finally:
        conn.close()

def totals(rows):
    charged=D(0)
    held=D(0)
    counts={k:0 for k in ["input","cacheRead","write30m","write12h","output","reasoningIncluded","total"]}
    for a in rows:
        if "costUSD" not in a:
            held+=D(a["reservedUSD"])
            continue
        u=a["usage"]
        cost=meter(u,a["rates"])
        require(cost==D(a["costUSD"])<=D(a["reservedUSD"]), "Inconsistent charge")
        charged+=cost
        d=u["input_tokens_details"]
        counts["input"]+=u["input_tokens"]
        counts["cacheRead"]+=d["cached_tokens"]
        counts["write30m"]+=d["cache_write_tokens_details"]["ttl_30m_tokens"]
        counts["write12h"]+=d["cache_write_tokens_details"]["ttl_12h_tokens"]
        counts["output"]+=u["output_tokens"]
        counts["reasoningIncluded"]+=u["output_tokens_details"]["reasoning_tokens"]
        counts["total"]+=u["total_tokens"]
    require(charged+held<=LIMIT,"Budget exceeded or ledger corrupted")
    return dict(tokens=counts,costUSD=str(charged),heldUSD=str(held),remainingUSD=str(LIMIT-charged-held))
