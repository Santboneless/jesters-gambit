"""Rows of letters as short strings, for the generated files: a character per colour, a run's length in front of it."""
import collections, json
from kit import PAL
CHARS = [chr(c) for c in range(33, 127) if chr(c) not in '0123456789"\\`$\'<']+[chr(c) for c in range(0xA1, 0x180) if c != 0xAD]
J = lambda v: json.dumps(v, ensure_ascii=False)
num = lambda v: f'{v:g}'
def packer(pictures):
    """(codes, colours, rle) for these pictures: the first code is nothing."""
    count = collections.Counter(c for g in pictures for r in g for c in r); count['.'] += 0
    letters = sorted(count, key=lambda c: (c != '.', -count[c])); assert len(letters) <= len(CHARS), 'too many colours'; code = dict(zip(letters, CHARS))
    def rle(rows):
        g, out, i = ''.join(rows), [], 0
        while i < len(g):
            j = i
            while j < len(g) and g[j] == g[i]: j += 1
            out.append((str(j-i) if j-i > 1 else '')+code[g[i]]); i = j
        return ''.join(out)
    return ''.join(code[c] for c in letters), [PAL[c] for c in letters[1:]], rle
