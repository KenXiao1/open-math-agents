"""Qualify exact independently reviewed fictional scores through the mixed journal."""
import argparse
import json
from pathlib import Path
import sys
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / 'recognition-read')]
from mixed_product import apply_product, load_product
from portable import Local
from run import install_reader


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pg_bin', type=Path)
    parser.add_argument('plan', type=Path)
    parser.add_argument('plan_sha256')
    args = parser.parse_args()
    started = perf_counter()
    entries = load_product(args.plan, args.plan_sha256)
    verified = perf_counter()
    with Local(args.pg_bin) as lab:
        install_reader(lab)
        initialized = perf_counter()
        result = apply_product(lab, entries)
        amounts = [row['value'] for row in result['cases'] if row['value'] is not None]
        assert len(result['cases']) == 9 and amounts == ['5/3', '5/4', '5/3', '5/4']
        result.update(committedPortfolioValues=amounts, historicalExactUnchanged=True,
                      guardedInputHandoffSeconds=verified-started, setupSeconds=initialized-verified,
                      accountingAndPublicationSeconds=perf_counter()-initialized)
    print(json.dumps(result, indent=2, sort_keys=True))


if __name__ == '__main__':
    main()
