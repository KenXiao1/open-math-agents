"""Private fictional exact support closure, not recognition or economic authority."""
from __future__ import annotations

from collections import defaultdict, deque
from hashlib import sha256
import json
import re

PROFILE = "lts.fictional.partial-support/1"
LIMITS = {"claims": 12000, "edges": 96000, "work": 3000, "rows": 12000,
          "dirty": 12000, "dirty_edges": 96000}
HOLD = "unresolved"

class Refusal(ValueError):
    """No transition accepted. Checked history is not changed."""


def wire(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=True,
                      separators=(",", ":"), allow_nan=False).encode("ascii")


def digest(value):
    return sha256(wire(value)).hexdigest()


def require(condition, reason):
    if not condition:
        raise Refusal(reason)


def sha(s):
    return isinstance(s,str) and re.fullmatch(r"[a-f0-9]{64}", s) is not None


def ident(s):
    return isinstance(s,str) and re.fullmatch(r"fixture:[a-z0-9][a-z0-9:-]{0,95}", s) is not None


def shape(obj, fields, label):
    require(type(obj) is dict and obj.keys()==set(fields.split()), "invalid "+label)


def array(items, limit, label):
    require(type(items) is list and len(items)<=limit, "invalid "+label)
    return items


def vals(value, allowed, label):
    require(type(value) is str and value in allowed, "invalid "+label)


def distinct_rows(rows, field, limit):
    index={}
    for row in array(rows, limit, field+" roster"):
        require(type(row) is dict and field in row and type(row[field]) is str, "bad roster identity")
        require(row[field] not in index, "duplicate "+field)
        index[row[field]]=row
    return index


def route_commitment(route):
    # Exclude recursively named dependency route digests. The exact checker
    # manifest independently commits to them in each output clause and the
    # exact population digest binds every full row. An artifact identity alone
    # never authenticates the relation between outputs and dependencies.
    return digest({k:route[k] for k in ("route","occurrence","original_receipt",
        "member","artifact","checker_attempt","consumed_input","context","guard",
        "capture","terminal")})


def claim_key(route, atom):
    return (route,atom)


def valid_terminal(t):
    shape(t, "guard axioms verdict", "terminal dispositions")
    require(t=={"guard":"accepted","axioms":"accepted","verdict":"verified"},
            "route lacks exact trusted positive terminal dispositions")


def validate_route(row, effects, budget):
    shape(row,"route occurrence original_receipt member artifact checker_attempt consumed_input context guard capture terminal outputs","route")
    for field in ("route","occurrence","original_receipt","member","checker_attempt"):
        require(ident(row[field]),"invalid "+field)
    for field in ("artifact","consumed_input","context","guard","capture"):
        require(sha(row[field]),"invalid "+field)
    valid_terminal(row["terminal"])
    outputs = distinct_rows(row["outputs"], "effect", budget)
    require(outputs, "empty route outputs")
    for atom,out in outputs.items():
        shape(out,"effect proposition dependencies dependencies_complete","output")
        require(atom in effects and out["proposition"]==effects[atom]["proposition"],
                "output proposition not the exact registered effect")
        require(out["dependencies_complete"] is True or out["dependencies_complete"] is False,
                "missing dependency completeness verdict")
        seen=set()
        for d in array(out["dependencies"],budget,"required dependencies"):
            shape(d,"route effect proposition route_commitment","dependency")
            require(ident(d["route"]) and sha(d["effect"]) and sha(d["proposition"])
                    and sha(d["route_commitment"]),"invalid exact dependency reference")
            key=claim_key(d["route"],d["effect"])
            require(key not in seen,"duplicate required dependency")
            seen.add(key)
    return outputs


class SupportIndex:
    """In-memory monotonic cut state with exact pinned fixture authority.

    Configured pins are from independently reviewed test vectors. Pins are not
    taken from candidate input. That mechanism establishes exact file identity
    for this fictional exercise, not source completeness by itself. That fact
    is separately stipulated in the fixture corpus, not inferred from hashes.
    """
    def __init__(self, *, source_pins, decision_pins, limits=None, full_recompute=False):
        self._source_pins=frozenset(source_pins)
        self._decision_pins=frozenset(decision_pins)
        require(self._source_pins.isdisjoint(self._decision_pins), "role trust sets overlap")
        self.limits={**LIMITS,**(limits or {})}
        require(self.limits.keys()==LIMITS.keys() and all(type(v) is int and 0<v<=LIMITS[k]
                for k,v in self.limits.items()), "invalid fixture budget")
        self.full_recompute=full_recompute
        self.effects={}
        self.work={}
        self.routes={}
        self.commitments={}
        self.attempt_index={}
        self.capture_index={}
        self.invalidated=set()
        self.claims={}
        self.census={}
        self.dispositions={}
        self.reverse=defaultdict(set)
        self.by_effect=defaultdict(set)
        self.result={}
        self.structural_complete={}
        self.revision=0
        self.cut=None
        self.history=[]
        self.edges=0
        self.fenced=False

    def _parse(self, source, decisions):
        shape(source,"profile revision predecessor effects works routes census","source")
        shape(decisions,"profile revision predecessor source dispositions","disposition authority")
        require(source["profile"]==PROFILE and decisions["profile"]==PROFILE,
                "realm outside private fictional fixture")
        sh,dh=digest(source),digest(decisions)
        require(sh in self._source_pins,"source not independently pinned")
        require(dh in self._decision_pins,"review decision not independently pinned")
        require(decisions["source"]==sh,"independent decision source mismatch")
        require(type(source["revision"]) is int and type(decisions["revision"]) is int
                and source["revision"]==decisions["revision"]==self.revision+1
                and source["predecessor"]==decisions["predecessor"]==self.cut,
                "stale or wrong predecessor")
        return sh,dh

    def apply_cut(self, source, decisions):
        sh,dh=self._parse(source,decisions)
        l=self.limits
        effect_rows=distinct_rows(source["effects"],"effect",l["rows"])
        all_effect={**self.effects,**effect_rows} if effect_rows else self.effects
        for atom,row in effect_rows.items():
            shape(row,"effect proposition family scope label","effect")
            require(atom not in self.effects and sha(atom) and sha(row["proposition"])
                    and ident(row["family"]) and ident(row["scope"]) and
                    type(row["label"]) is str and 0<len(row["label"])<=80,
                    "invalid or rewritten effect identity")
        require(len(all_effect)<=l["claims"],"effect population limit")
        work_rows=distinct_rows(source["works"],"work",l["rows"])
        require(len(self.work)+len(work_rows)<=l["work"], "work population limit")
        for wid,row in work_rows.items():
            shape(row,"work effects","original work effect frame")
            require(ident(wid) and wid not in self.work, "invalid or rewritten original work")
            atomset=array(row["effects"],l["rows"],"work effect set")
            require(atomset and all(sha(a) and a in all_effect for a in atomset)
                    and atomset==sorted(set(atomset)), "invalid immutable atom roster")
        route_rows=distinct_rows(source["routes"],"route",l["rows"])
        require(len(self.routes)+len(route_rows)<=l["rows"],"route population limit")
        new={}
        added_edges=0
        attempt_index={}
        capture_index={}
        commitments={}
        for rid,row in route_rows.items():
            require(rid not in self.routes,"rewritten route identity")
            outputs=validate_route(row,all_effect,l["rows"])
            attempt=(row["occurrence"],row["member"],row["checker_attempt"])
            cap=row["capture"]
            require(attempt not in self.attempt_index and attempt not in attempt_index,
                    "same checked occurrence/member/attempt cannot enter as a new route")
            require(cap not in self.capture_index and cap not in capture_index,
                    "same capture cannot enter as a new route")
            attempt_index[attempt]=rid
            capture_index[cap]=rid
            commitments[rid]=route_commitment(row)
            require(len(self.claims)+len(new)+len(outputs)<=l["claims"], "claim population limit")
            for atom,out in outputs.items():
                added_edges+=len(out["dependencies"])
                require(self.edges+added_edges<=l["edges"],"dependency edge limit")
                new[claim_key(rid,atom)]=out
        dr=distinct_rows(decisions["dispositions"],"route",l["rows"])
        for rid,row in dr.items():
            shape(row,"route commitment verification reliance display decision_evidence","disposition")
            target=commitments.get(rid,self.commitments.get(rid))
            require(target is not None and row["commitment"]==target
                    and sha(row["decision_evidence"]),"disposition lacks exact occurrence or evidence")
            vals(row["verification"],("verified","invalidated",HOLD),"verification")
            vals(row["reliance"],("authorized","withdrawn",HOLD),"reliance")
            vals(row["display"],("allowed","withdrawn",HOLD),"display")
            require(rid not in self.invalidated or row["verification"]!="verified",
                    "invalidated attempt requires a new exact checked route")
        require(route_rows.keys()<=dr.keys(),"missing disposition for a new route")
        census=distinct_rows(source["census"],"effect",l["rows"])
        for atom,row in census.items():
            shape(row,"effect completeness population_evidence","census")
            require(atom in all_effect and sha(row["population_evidence"]),"invalid population evidence")
            vals(row["completeness"],("complete","incomplete",HOLD),"population census")
        # No delta can quietly reuse an earlier completeness assertion where
        # this docket adds an output; the affected effect needs a fresh census.
        require(({a for _,a in new}|effect_rows.keys())<=census.keys(),
                "changed effect population lacks fresh census")

        # Snapshot mutable caller data before retention. Inputs are exact JSON.
        source,decisions=json.loads(wire(source)),json.loads(wire(decisions))
        effect_rows={r["effect"]:r for r in source["effects"]}
        work_rows={r["work"]:r for r in source["works"]}
        route_rows={r["route"]:r for r in source["routes"]}
        dr={r["route"]:r for r in decisions["dispositions"]}
        census={r["effect"]:r for r in source["census"]}
        new={(r["route"],out["effect"]):out for r in source["routes"] for out in r["outputs"]}
        # Immutable source material has now passed all rejection conditions.
        self.effects.update(effect_rows)
        self.work.update(work_rows)
        self.routes.update(route_rows)
        self.commitments.update(commitments)
        self.attempt_index.update(attempt_index)
        self.capture_index.update(capture_index)
        self.invalidated.update(rid for rid,row in dr.items() if row["verification"]=="invalidated")
        self.claims.update(new)
        self.dispositions.update(dr)
        self.census.update(census)
        self.edges+=added_edges
        for cid,out in new.items():
            self.by_effect[cid[1]].add(cid)
            for d in out["dependencies"]:
                self.reverse[claim_key(d["route"],d["effect"])].add(cid)

        seeds=set(new)
        for rid in dr: # All changed route outputs, not all work.
            seeds.update(claim_key(rid,o["effect"]) for o in self.routes[rid]["outputs"])
        if self.full_recompute or self.fenced:
            seeds=set(self.claims)
        affected,edge_steps=self._affected(seeds)
        if affected is None:
            self.result={}
            self.structural_complete={}
        else:
            fresh=self._evaluate(affected)
            self.result.update(fresh)
            self.structural_complete.update({cid:self.claims[cid]["dependencies_complete"] and
                all(self._exact(dep) is not None for dep in self.claims[cid]["dependencies"])
                for cid in affected})
        self.fenced=affected is None
        self.revision+=1
        self.cut=digest({"profile":PROFILE,"source":sh,"decisions":dh})
        self.history.append({"revision":self.revision,"cut":self.cut,
                             "predecessor":source["predecessor"],"source":sh,"decisions":dh,
                             "bounded_hold":self.fenced})
        return self.snapshot(visited=0 if affected is None else len(affected),edges=edge_steps)

    def _affected(self,seeds):
        limit=self.limits["dirty"]
        affected=set(seeds)
        if len(affected)>limit:
            return None,0
        queue=deque(sorted(seeds))
        edges=0
        while queue:
            cid=queue.popleft()
            for dep in sorted(self.reverse.get(cid, ())):
                edges+=1
                if edges>self.limits["dirty_edges"]:
                    return None,edges
                if dep not in affected:
                    affected.add(dep)
                    if len(affected)>limit:
                        return None,edges
                    queue.append(dep)
        return affected,edges

    def _exact(self,dep):
        k=claim_key(dep["route"],dep["effect"])
        row=self.claims.get(k)
        if row is None or row["proposition"]!=dep["proposition"] or \
                self.commitments[k[0]]!=dep["route_commitment"]:
            return None
        return k

    def _evaluate(self, affected):
        expected={}
        back=defaultdict(set)
        states={}
        unresolved_dependency=set()
        remaining={}
        contradictions=set()
        queue=deque()

        for cid in affected:
            r=self.dispositions[cid[0]]
            out=self.claims[cid]
            if r["verification"]=="invalidated" or r["reliance"]=="withdrawn":
                states[cid]="unsupported"
                queue.append(cid)
                continue
            if r["verification"]!= "verified" or r["reliance"]!="authorized":
                states[cid]=HOLD
                continue
            if not out["dependencies_complete"]:
                unresolved_dependency.add(cid)
            deps=tuple(map(self._exact,out["dependencies"]))
            if any(d is None for d in deps):
                unresolved_dependency.add(cid)
            for d in deps:
                if d in affected:
                    back[d].add(cid)
                else:
                    status=self.result.get(d,HOLD)
                    if status=="unsupported":
                        contradictions.add(cid)
                    elif status!= "supported":
                        unresolved_dependency.add(cid)
            remaining[cid]=sum(d in affected for d in deps)
            expected[cid]=deps
        for cid in expected:
            if cid in contradictions:
                states[cid]="unsupported"
                queue.append(cid)
            elif not remaining[cid] and cid not in unresolved_dependency:
                states[cid]="supported"
                queue.append(cid)
        # Least fixed point over exact route × effect dependencies. Unseeded
        # cycles never self-certify; decisive invalid dependencies can still
        # propagate negative facts around otherwise unresolved routes.
        while queue:
            cid=queue.popleft()
            s=states[cid]
            for c in back.get(cid,()):
                if c in states:
                    continue
                if s=="unsupported":
                    states[c]="unsupported"
                    queue.append(c)
                elif s=="supported":
                    remaining[c]-=1
                    if not remaining[c] and c not in unresolved_dependency:
                        states[c]="supported"
                        queue.append(c)
        return {k:states.get(k,HOLD) for k in affected}

    def snapshot(self, *, visited=0, edges=0):
        es={}
        sr={}
        for atom in sorted(self.effects):
            supported=sorted(r for r,a in self.by_effect.get(atom,())
                             if not self.fenced and self.result.get((r,a))=="supported")
            sr[atom]=supported
            if supported:
                es[atom]="supported"
            elif self.fenced or self.census[atom]["completeness"]!="complete" or any(
                    self.result.get(k,HOLD)==HOLD for k in self.by_effect.get(atom,())):
                es[atom]=HOLD
            else:
                es[atom]="unsupported"
        rs={}
        for rid,row in sorted(self.routes.items()):
            d=self.dispositions[rid]
            rs[rid]={"commitment":self.commitments[rid],
                     "occurrence":row["occurrence"],"original_receipt":row["original_receipt"],
                     "member":row["member"],"artifact":row["artifact"],
                     "checker_attempt":row["checker_attempt"],"consumed_input":row["consumed_input"],
                     "context":row["context"],"guard":row["guard"],"capture":row["capture"],
                     "terminal":dict(row["terminal"]),
                     "verification":d["verification"],"reliance":d["reliance"],"display":d["display"],
                     "decision_evidence":d["decision_evidence"],
                     "was_invalidated":rid in self.invalidated,
                     "outputs":{o["effect"]:{"status":HOLD if self.fenced else self.result[(rid,o["effect"])],
                                            "proposition":o["proposition"],
                                            "dependencies_complete":o["dependencies_complete"],
                                            "exact_dependencies_present":self.structural_complete.get((rid,o["effect"]),False),
                                            "dependencies":[dict(dep) for dep in o["dependencies"]]}
                                for o in row["outputs"]}}
        work={}
        for w,row in sorted(self.work.items()):
            reserve=list(row["effects"])
            status={s:[a for a in reserve if es[a]==s] for s in ("supported","unsupported",HOLD)}
            data={"reserved":reserve,**status}
            work[w]={**data,"coverage_digest":digest({"profile":PROFILE,"cut":self.cut,"work":w,**data})}
        return {"profile":PROFILE,"realm":"fictional-only","posting":False,
                "publication_authority":None,"economic_authority":None,
                "cut":self.cut,"predecessor":self.history[-1]["predecessor"],
                "coverage_by_work":work,"effect_status":es,"route_status":rs,"supporting_routes":sr,
                "effect_definitions":{k:dict(v) for k,v in sorted(self.effects.items())},
                "population_census":{k:dict(v) for k,v in sorted(self.census.items())},
                "dependency_complete":not self.fenced and all(self.structural_complete.values()),
                "all_route_dispositions_resolved":not self.fenced and all(s!=HOLD for s in self.result.values()),
                "source_population_complete":all(c["completeness"]=="complete" for c in self.census.values()),
                "bounded_hold":self.fenced,"evaluated_claims":visited,"reverse_edges_walked":edges}
