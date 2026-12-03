"""Command line entry point for the planner backend."""

import argparse
import sys
from dataclasses import asdict
from pathlib import Path

from planner.config import DataDirError, default_db_path, resolve_data_dir


def _setup(args: argparse.Namespace) -> int:
    from planner.ingest.build import build_database

    try:
        data_dir = resolve_data_dir(args.data)
    except DataDirError as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    db_path = Path(args.db) if args.db else default_db_path()
    print(f"building {db_path} from {data_dir} ...", flush=True)
    report = build_database(data_dir, db_path, workers=args.workers)
    values = asdict(report)
    width = max(len(key) for key in values)
    for key, value in values.items():
        print(f"{key + ':':<{width + 1}} {value}")
    return 0


def _not_implemented(_args: argparse.Namespace) -> int:
    print("not implemented yet", file=sys.stderr)
    return 2


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="planner")
    subparsers = parser.add_subparsers(dest="command", required=True)
    setup = subparsers.add_parser("setup", help="build the local DuckDB file from GRID data")
    setup.add_argument("--data", help="GRID data clone (default: STL_DATA_DIR or the sibling clone)")
    setup.add_argument("--db", help="database path (default: PLANNER_DB or .cache/planner.duckdb)")
    setup.add_argument("--workers", type=int, default=None, help="parallel feed readers (default: CPU count)")
    setup.set_defaults(handler=_setup)
    serve = subparsers.add_parser("serve", help="serve the read-only profile API")
    serve.set_defaults(handler=_not_implemented)
    args = parser.parse_args(argv)
    return args.handler(args)


if __name__ == "__main__":
    sys.exit(main())
