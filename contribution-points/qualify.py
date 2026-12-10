"""Fresh-workspace, exact SQL + scorer self-test, fictional only."""
import argparse, json, os, sys
from pathlib import Path
from portable import run_calibrated_lab

p=argparse.ArgumentParser()
p.add_argument('--pg-bin',type=Path,required=True,help='installed PostgreSQL 16.16 bin directory')
a=p.parse_args()
try:
    result=run_calibrated_lab(a.pg_bin)
    assert result['posting'] is False
    assert result['officialPoints'] is None
    assert result['allSeparateFictionalRoles'] is True
    assert result['completeRead'] is True
    assert result['projectionLagWithheld'] is True
    assert result['bareWriterRefused'] is True
    assert result['sameEffectRefused'] is True
    assert result['exactRetryNoNewMovement'] is True
    assert result['restartExact'] is True
    assert result['factualRolePreservedDuringOwnership'] is True
    assert result['valuation']['exact']=={'n':'2','d':'1'}
    assert result['installedOverlays']==['overlay.sql','roles_history.sql']
    assert result['extendedChecks']==[
        'late-unpriced-effect-preserves-other-scope',
        'role-correction-no-economic-movement','complete-keyset-movement-pages']
except (ValueError,RuntimeError,AssertionError) as e:
    print("qualified fictional run not complete: "+type(e).__name__+": "+str(e),file=sys.stderr)
    raise SystemExit(1)
print(json.dumps(result,sort_keys=True,indent=2))
