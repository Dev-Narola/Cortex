# Common commands for the backend (Cortex/) and the web app (frontend/).

.PHONY: help install backend frontend dev backend-test frontend-test \
        frontend-e2e lint format typecheck clean

help:  ## Show this help.
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-22s\033[0m %s\n", $$1, $$2}'

install:  ## Install the dependencies of both.
	cd Cortex && pip install -c constraints.txt -e ".[dev]"
	cd frontend && pnpm install

backend:  ## Run the API on :8000, with reload. Needs Postgres and Redis.
	cd Cortex && uvicorn src.main:app --reload --port 8000

frontend:  ## Run the web app on :3000.
	cd frontend && pnpm dev

dev:  ## Run the API and the web app together.
	$(MAKE) -j2 backend frontend

backend-test:  ## Run the backend tests.
	cd Cortex && pytest --no-cov

frontend-test:  ## Run the frontend unit tests (Vitest).
	cd frontend && pnpm test:unit

frontend-e2e:  ## Run the browser tests (Playwright). Needs a running API.
	cd frontend && pnpm test:e2e

lint:  ## Lint both, with the same rules as CI.
	cd Cortex && ruff check .
	cd frontend && pnpm lint

format:  ## Format both.
	cd Cortex && ruff format src tests
	cd frontend && pnpm format

typecheck:  ## Type-check both.
	cd frontend && pnpm typecheck
	cd Cortex && mypy src

clean:  ## Remove caches and build output.
	cd Cortex && rm -rf .pytest_cache .mypy_cache .ruff_cache htmlcov coverage.xml .coverage
	cd frontend && pnpm clean
