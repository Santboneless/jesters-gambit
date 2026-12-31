"""The seventeen bosses of the Clockwork Court as they are (figures.py). Names: apps/web/src/themes/clockwork/bosses.ts and roadbosses.ts."""
import kit, clockwork
from kit import *
from clockwork import goggle, rivets
from figures import cast
FIGURE, boss = cast(clockwork.FN)

@boss('goblin', like=2)
def _(a): pass

@boss('golem', like=15)
def _(a): pass

@boss('giant', like=22)
def _(a): pass

@boss('queen', like=11)
def _(a): pass

@boss('witch', like=6)
def _(a): pass

@boss('hydra', like=17)
def _(a): pass

@boss('dragon', like=13)
def _(a): pass

@boss('kraken', like=19)
def _(a): pass

@boss('crusader', like=8)
def _(a): pass

@boss('basilisk', like=18)
def _(a): pass

@boss('sphinx', like=25)
def _(a): pass

@boss('demon', like=29)
def _(a): pass

@boss('king', like=12)
def _(a): pass

@boss('siren', like=26)
def _(a): pass

@boss('lich', like=21)
def _(a): pass

@boss('jester', like='jester')
def _(a): pass

@boss('wizard', like='wizard')
def _(a): pass
