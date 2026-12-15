PY=.venv/bin/python
.PHONY: setup test demo smoke benchmark dev report experiment train
setup:
	python3 -m venv .venv
	$(PY) -m pip install -r requirements.lock
	$(PY) -m lab.device
test:
	$(PY) -m pytest -q
demo:
	$(PY) -m lab.archive valuation
smoke:
	$(PY) -m lab.archive smoke
benchmark:
	$(PY) -m lab.archive benchmark
dev:
	$(PY) -m uvicorn lab.api:app --host 127.0.0.1 --port 8765
report:
	$(PY) -m scripts.report_index
experiment:
	$(PY) -m lab.archive experiment $(ARGS)
train:
	$(PY) -m lab.archive train $(ARGS)
