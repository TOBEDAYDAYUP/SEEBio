# SEE BIO local investment lab

A standalone, loopback-only FastAPI application with an offline browser client. Run all commands at the repository root with Python 3.14 on Apple Silicon. The lock file captures the tested installation. No Node build or accounts are required.

    make setup
    make test
    make demo
    make smoke
    make benchmark
    .venv/bin/python -m lab.run standard --n 1000
    .venv/bin/python -m lab.run sensitivity --n 100 --cases half cost delay shock extended
    .venv/bin/python -m lab.run timed --n 10 --ms 3
    .venv/bin/python -m lab.run depth128 --n 3 --budget 128
    make report
    make dev

Open http://127.0.0.1:8765/ or reports/report.html. See /docs on the local server for API schemas.
The demo writes 100,000 outcomes. The pilot is 100 paths. Standard uses 1,000 paired paths and seven policies including the supplementary Milestone rule. To start a separate longer run use:

    .venv/bin/python -m lab.run long32 --n 2000 --budget 32 > reports/long32.log 2>&1

Rerun with the same arguments to resume. Each completed case/path file is committed atomically and reused. Use one writer per ID. The run config includes an engine digest. Do not reuse an ID after changing inputs or engine code. Plan for about 250 seconds and 300 MB of disk for 2,000 base paths on the measured M3. Timing limits are approximate. Check progress.json and the log. Use --device cpu, auto or mps for training. Metal availability is tested at setup and runtime. Flat and UCT roll to the horizon unless interrupted by a time cap. The neural variant uses at most the same simulation and transition ceilings, often fewer transitions. Search is CPU based. See [Chinese guide](GUIDE.md).
