#!/usr/bin/env python3
"""Gera o SVG de linhas onduladas (assinatura visual Penumbra).
Uso: python gerar_ondas.py [--linhas 46] [--seed 3] > ondas.svg
O traço usa currentColor: herda a cor do tema (.ondas { color: var(--fg) })."""
import argparse, math, random

p = argparse.ArgumentParser()
p.add_argument("--linhas", type=int, default=46)
p.add_argument("--seed", type=int, default=3)
p.add_argument("--w", type=int, default=1200)
p.add_argument("--h", type=int, default=520)
a = p.parse_args()
random.seed(a.seed)

paths = []
for i in range(a.linhas):
    t = i / (a.linhas - 1)
    base = a.h * (0.45 + 0.5 * t)
    amp = 20 + 90 * math.sin(math.pi * t) ** 1.4
    fase = t * 2.4 + random.uniform(-.05, .05)
    pts = []
    for x in range(0, a.w + 1, 12):
        u = x / a.w
        env = math.sin(math.pi * min(1, u * 1.15)) ** 1.2
        y = base - amp * env * math.sin(u * 5.2 + fase) - 60 * (1 - t) * math.exp(-((u - .62) ** 2) / .05)
        pts.append(f"{x},{y:.1f}")
    op = 0.12 + 0.5 * math.sin(math.pi * t)
    paths.append(f'<path d="M{" L".join(pts)}" fill="none" stroke="currentColor" stroke-width="1" opacity="{op:.2f}"/>')

print(f'<svg class="ondas" viewBox="0 0 {a.w} {a.h}" preserveAspectRatio="xMidYMax slice" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">')
print("\n".join(paths))
print("</svg>")