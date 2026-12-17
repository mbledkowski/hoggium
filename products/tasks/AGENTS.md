# Tasks product: model catalog

`backend/model_catalog.py` holds the model rows that the web composer and the desktop app read, plus default models, slider rungs and effort labels. The backend reads none of the rows.
The backend takes a model's adapter, name, reasoning efforts and cost from the AI gateway listing (`backend/logic/services/model_catalogue.py`).
It takes the models a product may call from the product's model families (`backend/logic/services/gateway_model_pin.py`).
A model the gateway does not list has no adapter and cannot run on a product that names families.

- After you change the catalog, run `hogli build:projections` and commit both regenerated files. It needs no dev stack.
- Never hand-edit `frontend/modelCatalog.generated.ts` or `packages/agent/packages/agent-contracts/src/model-catalog.generated.ts`. CI re-renders both with `hogli build:projections --check` and compares bytes.
- A new version of an allowed family needs no backend change. Add a row to `MODELS` so the web composer and the desktop app list it.
- A rollout flag lives in two places: `MODEL_FAMILY_ACCESS_FLAGS` in `gateway_model_pin.py` (server entitlement, keyed by gateway family) and the row's `access_flag` (pickers). Clear both when the rollout ends. Each gate fails closed, so a leftover flag hides the model.
- The backend picks the harness from the gateway row's `api_shapes`, never from `owned_by`. `owned_by` is `posthog` for models Hoggium hosts, so routing by owner picks the wrong adapter.
