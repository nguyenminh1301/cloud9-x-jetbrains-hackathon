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


def _serve(args: argparse.Namespace) -> int:
    import uvicorn

    from planner.api.app import create_app

    db_path = Path(args.db) if args.db else default_db_path()
    uvicorn.run(create_app(db_path), host=args.host, port=args.port)
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="planner")
    subparsers = parser.add_subparsers(dest="command", required=True)
    setup = subparsers.add_parser("setup", help="build the local DuckDB file from GRID data")
    setup.add_argument("--data", help="GRID data clone (default: STL_DATA_DIR or the sibling clone)")
    setup.add_argument("--db", help="database path (default: PLANNER_DB or .cache/planner.duckdb)")
    setup.add_argument("--workers", type=int, default=None, help="parallel feed readers (default: CPU count)")
    setup.set_defaults(handler=_setup)
    serve = subparsers.add_parser("serve", help="serve the read-only profile API")
    serve.add_argument("--db", help="database path (default: PLANNER_DB or .cache/planner.duckdb)")
    serve.add_argument("--host", default="127.0.0.1", help="address to listen on (default: 127.0.0.1)")
    serve.add_argument("--port", type=int, default=8000, help="port to listen on (default: 8000)")
    serve.set_defaults(handler=_serve)
    args = parser.parse_args(argv)
    return args.handler(args)


if __name__ == "__main__":
    sys.exit(main())
