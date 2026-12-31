"""The pictures of the Clockwork Court's story (places_kit.py). What happens there: apps/web/src/themes/clockwork/tale.ts."""
import kit
from kit import ramp
from clockwork_scenes import *
from places_kit import gallery
PLACE, place = gallery()

# Until they are drawn: a plain evening.
from places_kit import IDS
def plain(id):
    @place(id, stand=(68, 96) if IDS.index(id) in range(5, 22) else None)
    def _(s, f): s.sky(0, 1, 2, 3); s.hills(70, 'green', 0); s.f(re(0, 84, 136, 96), 'brown', 0)
for id in IDS: plain(id)
