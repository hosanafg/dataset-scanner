#!/usr/bin/env python3
"""Verifica pares de contraste WCAG 2.2 dos tokens (claro e escuro).
Uso: python verificar_contraste.py [caminho/tokens.css]   -> sai com código 1 se algo reprovar."""
import re, sys

css = open(sys.argv[1] if len(sys.argv) > 1 else "assets/tokens.css", encoding="utf-8").read()

def bloco(seletor):
    m = re.search(re.escape(seletor) + r"\s*\{(.*?)\n\}", css, re.S)
    return dict(re.findall(r"(--[\w-]+)\s*:\s*([^;]+);", m.group(1))) if m else {}

prim = bloco(":root")
def tema(seletor):
    t = {**prim, **bloco(seletor)}
    def res(v, d=0):
        m = re.fullmatch(r"var\((--[\w-]+)\)", v.strip())
        return res(t[m.group(1)], d + 1) if m and d < 8 else v.strip()
    return {k: res(v) for k, v in t.items()}

def lum(h):
    h = h.lstrip("#"); r, g, b = (int(h[i:i+2], 16) / 255 for i in (0, 2, 4))
    f = lambda c: c / 12.92 if c <= .03928 else ((c + .055) / 1.055) ** 2.4
    return .2126 * f(r) + .7152 * f(g) + .0722 * f(b)
def razao(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True); return (la + .05) / (lb + .05)

PARES = [  # (texto/elemento, fundo, mínimo, descrição)
    ("--fg", "--bg", 4.5, "texto / fundo"), ("--fg", "--surface", 4.5, "texto / cartão"),
    ("--fg-muted", "--bg", 4.5, "texto secundário / fundo"), ("--fg-muted", "--surface", 4.5, "texto secundário / cartão"),
    ("--fg-muted", "--surface-2", 4.5, "texto secundário / hover"),
    ("--border-ui", "--bg", 3, "borda de controle / fundo"), ("--border-ui", "--surface", 3, "borda de controle / cartão"),
    ("--border-ui", "--surface-2", 3, "borda de controle / hover"),
    ("--on-primary", "--primary", 4.5, "botão primário"), ("--on-primary", "--primary-hover", 4.5, "primário :hover"),
    ("--on-primary", "--primary-active", 4.5, "primário :active"),
    ("--focus", "--bg", 3, "anel de foco / fundo"), ("--focus", "--surface", 3, "anel de foco / cartão"),
    ("--danger", "--bg", 4.5, "perigo / fundo"), ("--danger", "--surface", 4.5, "perigo / cartão"),
    ("--success", "--bg", 4.5, "sucesso / fundo"), ("--success", "--surface", 4.5, "sucesso / cartão"),
    ("--bg", "--danger", 4.5, "texto do botão perigo :hover"),
]
falhou = False
for nome, sel in (("CLARO", ':root, [data-theme="light"]'), ("ESCURO", '[data-theme="dark"]')):
    t = tema(sel); print(f"\n== {nome} ==")
    for fg, bg, minimo, desc in PARES:
        r = razao(t[fg], t[bg]); ok = r >= minimo; falhou |= not ok
        print(f"{'OK ' if ok else 'FALHA'} {r:5.2f}:1 (mín {minimo}) {desc}")
sys.exit(1 if falhou else 0)