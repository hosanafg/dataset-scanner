# Guia Penumbra

## Índice
1. Paleta e papéis
2. Tipografia
3. Botões: variantes, estados e affordance
4. Foco e teclado
5. Campos, cartões, selos
6. Assinatura visual (esfera e ondas)
7. Checklist final

## 1. Paleta e papéis

| Token | Claro | Escuro | Papel |
|---|---|---|---|
| `--bg` | #EFEFEC | #0B0B0B | Fundo da página |
| `--surface` | #F7F7F5 | #151514 | Cartões, campos |
| `--surface-2` | #E2E2DE | #222220 | Hover, áreas rebaixadas |
| `--fg` | #151514 | #F7F7F5 | Texto principal |
| `--fg-muted` | #5C5C58 | #B4B4AF | Texto secundário (≥ 4.5:1) |
| `--border-ui` | #7A7A76 | #8C8C87 | Contorno de controles (≥ 3:1) |
| `--hairline` | #CFCFCA | #2E2E2C | Divisores decorativos |
| `--primary` / `--on-primary` | #151514 / #F7F7F5 | #F7F7F5 / #151514 | Botão primário (inverte entre temas) |
| `--danger`, `--success` | #A8180F, #1F6B3A | #FF9C93, #7FD99A | Só estados, com ícone ou texto |

Relações medidas em `scripts/verificar_contraste.py` (todas AA nos dois temas).

## 2. Tipografia

Manrope. Títulos grandes em **300** com `letter-spacing` levemente negativo; corpo em **400**; rótulos e botões em **600**. Não use peso 300 abaixo de `--fs-3` (1.5rem): perde contraste percebido. Linhas de texto com no máximo ~65 caracteres (`max-width: 34ch` em parágrafos curtos de hero). Frases em caixa de sentença, sem caixa alta.

## 3. Botões

| Variante | Classe | Aparência | Quando usar |
|---|---|---|---|
| Primário | `.btn .btn--primary` | Pílula preenchida (invertida no tema escuro) + sombra elevada | A ação principal da tela. Um por região |
| Secundário | `.btn` | Pílula com contorno 1.5px | Ações alternativas ("Cancelar", "Ver estados") |
| Terciário | `.btn .btn--ghost` | Sem caixa, texto sublinhado | Navegação leve, "Saiba mais" |
| Destrutivo | `.btn .btn--danger` | Contorno e texto em `--danger` | Excluir, remover. Texto deve dizer o que será excluído |

Estados (todos já implementados):
- **Hover:** sobe 1px; secundário ganha fundo `--surface-2` e borda `--fg`; primário clareia/escurece um degrau.
- **Active:** volta à posição, perde a sombra (parece "apertado").
- **Focus-visible:** anel de 2px, deslocamento 3px, cor `--focus`.
- **Disabled:** `disabled` ou `aria-disabled="true"`; contorno **tracejado**, sem sombra, `cursor: not-allowed`. Prefira `aria-disabled` quando o usuário precisa descobrir por que está bloqueado (adicione texto explicativo).
- **Loading:** `aria-busy="true"` mostra spinner e bloqueia cliques; mantenha o rótulo ("Salvando").

Affordance, em ordem de força: forma de pílula, preenchimento/contorno, sombra elevada, sublinhado, mudança no hover, cursor. Nunca dependa de só um sinal, e nunca de cor sozinha.

Ícones em botão: ícone sozinho exige `aria-label` e `.btn--icon` (44×44). Evite setas decorativas no rótulo.

Elemento certo: `<button type="button">` para ação, `<a class="btn" href>` para navegação.

## 4. Foco e teclado

O anel usa `:focus-visible` (aparece no teclado, não no clique do mouse). Nunca use `outline: none` sem substituto. Ordem do Tab segue a ordem visual. Alternador de tema usa `<button aria-pressed>`.

## 5. Campos, cartões, selos

- Campo: `label` sempre visível (não só placeholder), dica em `.hint` ligada por `aria-describedby`, erro com `aria-invalid="true"` + mensagem `.error` em texto (borda vermelha sozinha não basta).
- Cartão: `--r-lg` (28px), borda `--hairline`, sombra `--shadow-card`. Não repita o mesmo cartão para tudo: varie tamanho e densidade conforme a hierarquia.
- Selo: sempre símbolo + palavra ("✓ Publicado", "! Falhou").

## 6. Assinatura visual

- `.esfera`: gradiente radial com luz a 36%/30%; dimensione por `width`, centralize por posição.
- `.ondas`: SVG de linhas finas. Regenere com `python scripts/gerar_ondas.py --seed 7 > assets/ondas.svg` para variações. A cor vem de `color` no CSS.
- Use esfera e ondas **uma vez** (hero ou tela de abertura). No restante, só superfícies e tipografia.
- Texto por cima das ondas: aplique `.veu` no contêiner do texto.

## 7. Checklist final

- [ ] `verificar_contraste.py` sai com 0
- [ ] Tab percorre tudo com foco visível, nos dois temas
- [ ] Nenhuma informação depende só de cor
- [ ] Alvos de toque ≥ 44px
- [ ] Tema alternado não deixa texto ilegível durante a transição (`color` está na transição do `.btn`)
- [ ] Mobile 390px sem rolagem horizontal