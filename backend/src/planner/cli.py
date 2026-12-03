"""Command line entry point for the planner backend."""

import argparse
import sys


def _not_implemented(_args: argparse.Namespace) -> int:
    print("not implemented yet", file=sys.stderr)
    return 2


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="planner")
    subparsers = parser.add_subparsers(dest="command", required=True)
    subparsers.add_parser("setup", help="build the local DuckDB file from GRID data")
    subparsers.add_parser("serve", help="serve the read-only profile API")
    args = parser.parse_args(argv)
    return _not_implemented(args)


if __name__ == "__main__":
    sys.exit(main())
