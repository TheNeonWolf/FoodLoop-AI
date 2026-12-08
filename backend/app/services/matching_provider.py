"""CharityMatcherProvider interface and fixture-based mock for Person 2 integration."""

from typing import Protocol

from app.schemas.matching import (
    CharityMatchOutput,
    CharityMatchRecommendation,
    MatchRequestInput,
)

# Static predetermined fixtures used exclusively for backend MVP testing (zero ML or scoring math).
_DEFAULT_CHARITY_FIXTURES: dict[str, tuple[float, list[str]]] = {
    "CHARITY-001": (0.90, ["Static mock fixture recommendation for CHARITY-001"]),
    "CHARITY-002": (0.75, ["Static mock fixture recommendation for CHARITY-002"]),
}


class MatchingProviderError(Exception):
    """Raised when a CharityMatcherProvider fails to generate recommendations."""


class CharityMatcherProvider(Protocol):
    """Contract that Person 2's charity matching module must implement."""

    @property
    def model_version(self) -> str:
        """Identifier of the matching model or mock fixture."""
        ...

    @property
    def is_mock(self) -> bool:
        """True only for the backend test/demo mock provider."""
        ...

    def match(self, request: MatchRequestInput) -> CharityMatchOutput:
        """Return ranked charity recommendations for the given donation and charities."""
        ...


class MockCharityMatcherProvider:
    """Fixture-based mock matcher used until Person 2 connects the real matching algorithm.

    This class intentionally performs NO distance calculation, suitability scoring,
    or allocation optimization; it returns predetermined/configured fixtures only.
    """

    model_version: str = "mock-fixture-v1"
    is_mock: bool = True

    def __init__(
        self,
        fixtures: dict[str, tuple[float, list[str]]] | None = None,
        default_score: float = 0.50,
    ) -> None:
        self._fixtures = fixtures if fixtures is not None else dict(_DEFAULT_CHARITY_FIXTURES)
        self._default_score = default_score

    def match(self, request: MatchRequestInput) -> CharityMatchOutput:
        """Return predetermined fixture recommendations for charities in the request."""
        recommendations: list[CharityMatchRecommendation] = []
        for charity in request.charities:
            if charity.charity_id in self._fixtures:
                score, reasons = self._fixtures[charity.charity_id]
            else:
                score = self._default_score
                reasons = ["Static mock fixture fallback recommendation"]
            recommendations.append(
                CharityMatchRecommendation(
                    charity_id=charity.charity_id,
                    match_score=score,
                    match_reasons=list(reasons),
                )
            )
        recommendations.sort(key=lambda item: (-item.match_score, item.charity_id))
        return CharityMatchOutput(model_version=self.model_version, matches=recommendations)


def get_charity_matcher_provider() -> CharityMatcherProvider:
    """Return the active CharityMatcherProvider instance (mock fixture by default)."""
    return MockCharityMatcherProvider()
