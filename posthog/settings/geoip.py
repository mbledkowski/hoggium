import os

from posthog.settings.base_variables import BASE_DIR
from posthog.settings.utils import get_from_env

GEOIP_PATH = os.path.join(BASE_DIR, "share")

# Operator-hosted Protomaps PMTiles + glyph URLs. Empty means maps stay unavailable.
MAP_TILES_URL: str = get_from_env("MAP_TILES_URL", "")
MAP_GLYPHS_URL: str = get_from_env("MAP_GLYPHS_URL", "")
