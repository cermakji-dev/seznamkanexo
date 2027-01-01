"""Vyčistí spojené styly při sestavení (volá build.py). Maže jen to, co se nemůže projevit:
1. pravidla pro třídy a id, která se nevyskytují v žádném skriptu ani HTML dané stránky (počítá i se
   skládanými názvy jako 'd-av-tone-' + n),
2. deklarace, které stejný selektor ve stejné podmínce později znovu nastavuje,
3. nepoužité @keyframes.
Když si není jistý, pravidlo nechá. Zdroje v css/ se nemění."""
import re

# Novější zápisy nemusí znát každý prohlížeč; dřívější hodnota pak slouží jako záloha.
MODERN = re.compile(r'color-mix|oklch|oklab|light-dark|\d[dsl]v[hwib]|cq[wh]|env\(|-webkit-|-moz-|image-set|clamp|min\(|max\(|fit-content|balance|pretty|color\(|linear\(')
RISKY = re.compile(r':has\(|::|:-|:host|:dir|:modal|:popover|:user-')

def split(text, sep):
    out, depth, quote, start, i = [], 0, '', 0, 0
    while i < len(text):
        c = text[i]
        if c == '\\': i += 2; continue
        if quote: quote = '' if c == quote else quote
        elif c in '"\'': quote = c
        elif c in '([': depth += 1
        elif c in ')]': depth -= 1
        elif c == sep and not depth: out.append(text[start:i]); start = i + 1
        i += 1
    out.append(text[start:])
    return [x for x in out if x.strip()]

def parse(css):
    """[('rule', selektor, [deklarace])] | [('block', hlavička, [...])] | [('raw', text)]"""
    out, i, n = [], 0, len(css)
    def end(j, stops):
        depth, quote = 0, ''
        while j < n:
            c = css[j]
            if c == '\\': j += 2; continue
            if quote: quote = '' if c == quote else quote
            elif c in '"\'': quote = c
            elif c == '(': depth += 1
            elif c == ')': depth -= 1
            elif c in stops and not depth: return j
            j += 1
        return n
    def block(j):
        depth = 0
        while True:
            j = end(j, '{}')
            if j >= n: raise ValueError('nespárovaná závorka ve stylech')
            depth += 1 if css[j] == '{' else -1
            j += 1
            if not depth: return j
    while i < n:
        if css[i].isspace(): i += 1; continue
        j = end(i, '{;')
        if j >= n or css[j] == ';': out.append(('raw', css[i:j + 1])); i = j + 1; continue
        k, head = block(j), css[i:j].strip()
        body = css[j + 1:k - 1]
        if re.match(r'@(media|supports|container|layer)', head): out.append(('block', head, parse(body)))
        elif head.startswith('@'): out.append(('raw', css[i:k]))
        elif '{' in body: out.append(('raw', css[i:k]))
        else: out.append(('rule', head, split(body, ';')))
        i = k
    return out

def write(nodes):
    out = []
    for n in nodes:
        if n[0] == 'raw': out.append(n[1])
        elif n[0] == 'rule' and n[2]: out.append(n[1] + '{' + ';'.join(n[2]) + '}')
        elif n[0] == 'block':
            inner = write(n[2])
            if inner: out.append(n[1] + '{' + inner + '}')
    return ''.join(out)

class Names:
    def __init__(self, text):
        self.words = set(re.findall(r'[A-Za-z_][\w-]*', text))
        # 'neco-' + x, `neco-${x}` a x + '-neco', `${x}-neco`
        self.starts = set(re.findall(r'''([A-Za-z_][\w-]*[-_])(?:\$\{|['"`]\s*\+|['"`]\.concat)''', text))
        self.ends = set(re.findall(r'''(?:\}|\+\s*['"`])([-_][\w-]+)''', text))
    def used(self, name):
        return (name in self.words or any(name.startswith(s) for s in self.starts)
                or any(name.endswith(e) for e in self.ends))

STRINGS = re.compile(r'"[^"]*"|\'[^\']*\'')
def dead(selector, names):
    s = STRINGS.sub('""', selector)
    # Obsah :not() nic nevyžaduje, :is()/:where()/:has() je mrtvé jen tehdy, když jsou mrtvé všechny možnosti.
    while True:
        m = re.search(r':(not|is|where|has|nth-child|nth-last-child|nth-of-type|lang|dir|host)\(', s)
        if not m: break
        depth, j = 1, m.end()
        while depth: depth += {'(': 1, ')': -1}.get(s[j], 0); j += 1
        inner = s[m.end():j - 1]
        if m.group(1) in ('is', 'where', 'has') and all(dead(x, names) for x in split(inner, ',')): return True
        s = s[:m.start()] + s[j:]
    return any(not names.used(x.replace('\\', '')) for x in re.findall(r'[.#]((?:[A-Za-z_-]|\\.)(?:[\w-]|\\.)*)', s))

def prune(css, text):
    names, tree = Names(text), parse(css)
    def drop(nodes):
        out = []
        for n in nodes:
            if n[0] == 'block': out.append(('block', n[1], drop(n[2])))
            elif n[0] == 'rule':
                live = [s for s in split(n[1], ',') if not dead(s, names)]
                if live: out.append(('rule', ','.join(live), n[2]))
            else: out.append(n)
        return out
    tree = drop(tree)
    last, order = {}, [0]
    def decl(d):
        p, v = d.split(':', 1)
        return p.strip(), v, v.rstrip().endswith('!important')
    def walk(nodes, ctx, visit):
        for n in nodes:
            if n[0] == 'block': walk(n[2], ctx + (n[1],), visit)
            elif n[0] == 'rule': order[0] += 1; visit(n, ctx, order[0])
    def note(n, ctx, at):
        # Neznámý selektor zneplatní celé pravidlo, takové proto nic spolehlivě nepřebíjí.
        if RISKY.search(n[1]): return
        for d in n[2]:
            p, v, imp = decl(d)
            if MODERN.search(v) or MODERN.search(p): continue
            for s in split(n[1], ','): last[(ctx, s, p, imp)] = at
    def thin(n, ctx, at):
        n[2][:] = [d for d in n[2] if not all(last.get((ctx, s) + (decl(d)[0], decl(d)[2]), 0) > at for s in split(n[1], ','))]
    walk(tree, (), note); order[0] = 0; walk(tree, (), thin)
    css = write(tree)
    frames = re.compile(r'@(?:-webkit-)?keyframes ([\w-]+)')
    rest = ' '.join(x for x in re.split(r'(@(?:-webkit-)?keyframes [\w-]+)', css))
    used = Names(re.sub(r'@(?:-webkit-)?keyframes [\w-]+', '', rest) + text)
    def frame(nodes):
        return [('block', n[1], frame(n[2])) if n[0] == 'block' else n for n in nodes
                if not (n[0] == 'raw' and (m := frames.match(n[1])) and not used.used(m.group(1)))]
    return write(frame(tree))
