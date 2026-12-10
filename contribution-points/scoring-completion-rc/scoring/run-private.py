"""Supervise two Node trust checks around actual frozen V4 support execution.

Only locally installed fictional fixture data enters CLI. Anonymous pipes are
trusted within one read-only, socket-denied disposable run; transport is not a
portable authenticated observation or authority. No rate or state changes.
"""
from pathlib import Path
import json
import re
import subprocess
import sys
from time import perf_counter_ns
sys.path.insert(0,str(Path(__file__).resolve().parent))
from support_runner import evaluate_frozen_support,Refusal

BASE=Path(__file__).resolve().parent
PROFILE_CASES={"A06-profile":"A06", "A06-new-origin-pair-profile":"A06-new-origin-pair",
               "A06-full-enrolled-range-profile":"A06-full-enrolled-range"}

def unique_object(items):
    o={}
    for k,v in items:
        if k in o: raise ValueError("duplicate-property-in-closed-scoring-wire")
        o[k]=v
    return o

def get_json(data):
    if len(data)>6_000_000: raise ValueError("closed-scoring-output-budget")
    return json.loads(data,object_pairs_hook=unique_object,parse_constant=lambda k: (_ for _ in ()).throw(ValueError("nonfinite-json-number")))
def js(name,*args,cargo=None):
    raw=(json.dumps(cargo,separators=(",",":"),ensure_ascii=True).encode() if cargo is not None else b"")
    if len(raw)>6_000_000: raise ValueError("closed-scoring-input-budget")
    p=subprocess.run(["/usr/bin/node",str(BASE/name),*args],input=raw,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=12,check=False)
    if p.returncode!=0 or p.stderr:
        raise ValueError("offline-node-boundary:"+str(p.returncode)+":"+p.stderr[:1200].decode("utf-8","replace"))
    return get_json(p.stdout)
def execute(config,mode,selector=None,metrics=None):
    arg={"config":config,"mode":mode}
    if selector is not None: arg["selector"]=selector
    started=perf_counter_ns() if metrics is not None else None
    a=js("main.mjs","prepare",cargo=arg)
    if metrics is not None:
        metrics["admission_and_comparator_ns"]=perf_counter_ns()-started
        metrics["support_requests"]=len(a.get("nativeRequests",[]))
    if "nativeRequests" not in a: return a
    started=perf_counter_ns() if metrics is not None else None
    try:
        measured=evaluate_frozen_support(a["nativeRequests"])
    except (Refusal,ValueError,TypeError,KeyError) as e:
        measured={"hold":str(e)}
    if metrics is not None:
        metrics["frozen_support_ns"]=perf_counter_ns()-started
    started=perf_counter_ns() if metrics is not None else None
    result=js("main.mjs","finish",cargo={**arg,"measuredByFrozenSupport":measured})
    if metrics is not None:
        metrics["support_reconciliation_and_valuation_ns"]=perf_counter_ns()-started
    return result

def category_results(selector,metrics=None):
    plan=js("category-acceptance.mjs","prepare",selector)
    if not 1<=len(plan)<=80:
        raise ValueError("unbounded-category-case-count")
    return [{"case":case["case"],"result":execute(case["config"],case["mode"],case.get("selector"),metrics)} for case in plan]

def main():
    mode=sys.argv[1]
    if mode=="test":
        plan=js("test.mjs","prepare")
        assert 1<=len(plan)<=80
        observed=[{"case":z["case"],"result":execute(z["config"],z["mode"],z.get("selector"))} for z in plan]
        return js("test.mjs","verify",cargo=observed)
    if mode=="category-case":
        requested=sys.argv[2]
        profiled=requested in PROFILE_CASES
        started=perf_counter_ns() if profiled else None
        metrics={} if profiled else None
        observed=category_results(PROFILE_CASES.get(requested,requested),metrics)
        if len(observed)!=1:
            raise ValueError("exactly-one-category-case-required")
        result=observed[0]["result"]
        if profiled:
            quotes=result.get("quotes",[])
            metrics.update(profile="lts.fictional-guarded-performance/1",case=observed[0]["case"],
                           status=result.get("status"),scoring_supervisor_ns=perf_counter_ns()-started,
                           quote_count=len(quotes),max_supported_atoms=max((len(q["supported_atoms"]) for q in quotes),default=0))
            print(json.dumps(metrics,separators=(",",":")),file=sys.stderr)
        return result
    if mode=="category-test":
        families=sys.argv[2:] or "ABCDEF"
        checks=[js("category-acceptance.mjs","verify",family,cargo=category_results(family)) for family in families]
        if len(checks)==1:
            return checks[0]
        return {"profile":"lts.fictional-category-qualification/2","status":"PASS","posting":False,
                "families":checks}
    if mode.startswith("operator-"):
        authority=get_json((BASE/"installed-public-trust.json").read_bytes())
        expected={"profile","public","current","expected_installation"}
        if type(authority) is not dict or set(authority)!=expected or authority["profile"]!="lts.operator-enrolled-fictional-source/1":
            raise ValueError("separate-operator-verified-installation-required")
        candidate=get_json((BASE/"candidate-evidence.json").read_bytes())
        config={**authority,"signed":candidate}
        selector=sys.argv[2] if len(sys.argv)>2 else None
        if selector is not None and not re.fullmatch(r"[a-z0-9-]{1,60}",selector):
            raise ValueError("invalid-proposed-policy-name")
        return execute(config,mode.removeprefix("operator-"),selector)
    config=get_json((BASE/"local-fixture.json").read_bytes())
    return execute(config,mode)

if __name__=="__main__":
    r=main()
    print(json.dumps(r,separators=(",",":"),ensure_ascii=True))
    raise SystemExit(2 if r.get("status")=="HOLD" else 0)
