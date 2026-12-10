"""Anonymous pipe from the isolated scoring verifiers. No network, writes or authority."""
from pathlib import Path
import json
import sys
sys.path.insert(0,str(Path(__file__).resolve().with_name("frozen")))
from support import SupportIndex, Refusal, digest

def evaluate_frozen_support(cuts):
    if type(cuts) is not list or not 1<=len(cuts)<=20:
        raise ValueError("bounded-support-cut-count")
    idx=SupportIndex(
        source_pins={digest(c["source"]) for c in cuts},
        decision_pins={digest(c["decisions"]) for c in cuts},
        limits={"claims":512,"edges":2048,"work":120,"rows":120,
                "dirty":512,"dirty_edges":2048})
    return {"ok":[idx.apply_cut(c["source"],c["decisions"]) for c in cuts]}
