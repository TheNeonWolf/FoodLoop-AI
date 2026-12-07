"""ForecastProvider interface and fixture-based mock provider for Person 2 integration."""

from typing import Protocol

from app.schemas.forecast import ForecastBatchInput, ForecastPredictionOutput

# Static sample fixtures for demo/template records (never a demand-forecasting formula).
_DEFAULT_SAMPLE_FIXTURES: dict[tuple[str, str, str], tuple[int, float]] = {
    ("STORE-001", "PROD-101", "BATCH-2026-101A"): (18, 0.82),
    ("STORE-001", "PROD-102", "BATCH-2026-102A"): (10, 0.79),
    ("STORE-001", "PROD-103", "BATCH-2026-103A"): (15, 0.85),
    ("STORE-002", "PROD-105", "BATCH-2026-105A"): (8, 0.76),
}


class ForecastProviderError(Exception):
    """Raised when a ForecastProvider fails to generate predictions."""


class ForecastProvider(Protocol):
    """Contract that Person 2's ML forecasting module must implement."""

    @property
    def model_version(self) -> str:
        """Identifier of the forecasting model or mock fixture."""
        ...

    def predict(self, batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]:
        """Return one surplus prediction per input batch."""
        ...


class MockForecastProvider:
    """Fixture-based mock provider used until Person 2 connects the real ML model.

    This class intentionally performs NO demand forecasting, statistical calculations,
    or feature engineering; it returns only predetermined/configured fixture outputs.
    """

    model_version: str = "mock-fixture-v1"

    def __init__(
        self,
        fixtures: dict[tuple[str, str, str], tuple[int, float]] | None = None,
        default_surplus_qty: int = 5,
        default_confidence_score: float = 0.75,
    ) -> None:
        self._fixtures = fixtures if fixtures is not None else dict(_DEFAULT_SAMPLE_FIXTURES)
        self._default_surplus_qty = default_surplus_qty
        self._default_confidence_score = default_confidence_score

    def predict(self, batches: list[ForecastBatchInput]) -> list[ForecastPredictionOutput]:
        """Return predetermined fixture predictions keyed by (store_id, product_id, batch_id)."""
        predictions: list[ForecastPredictionOutput] = []
        for batch in batches:
            key = (batch.store_id, batch.product_id, batch.batch_id)
            if key in self._fixtures:
                surplus_qty, confidence = self._fixtures[key]
            else:
                surplus_qty = min(self._default_surplus_qty, batch.stock_quantity)
                confidence = self._default_confidence_score

            predictions.append(
                ForecastPredictionOutput(
                    store_id=batch.store_id,
                    product_id=batch.product_id,
                    batch_id=batch.batch_id,
                    predicted_surplus_qty=min(surplus_qty, batch.stock_quantity),
                    confidence_score=confidence,
                    model_version=self.model_version,
                )
            )
        return predictions


def get_forecast_provider() -> ForecastProvider:
    """Return the active ForecastProvider instance (mock fixture by default)."""
    return MockForecastProvider()
