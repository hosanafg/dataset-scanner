---
name: design-system-penumbra
description: Design system monocromático "Penumbra" (preto, branco e cinzas, esfera e ondas de linhas, cantos arredondados, botões em pílula) com temas claro e escuro, botões minimalistas com contraste WCAG AA e affordance clara. Use SEMPRE que o usuário pedir design system, system design de interface, tokens de design, guia de estilo, biblioteca de componentes, UI kit, tema claro/escuro, botões acessíveis, ou quiser uma interface/landing page/dashboard/app com estética minimalista em tons de cinza, mesmo sem citar "Penumbra". Também use para auditar contraste WCAG ou affordance de botões em um projeto existente.
---

# Penumbra · design system monocromático

Estética: superfícies porcelana e preto profundo, tipografia leve e grande, uma **esfera** e **linhas onduladas** como assinatura visual, cantos generosos, botões em pílula. Sem cor de marca: a hierarquia vem de preenchimento, contorno, sublinhado, sombra e tamanho. Cor só aparece em estados (perigo, sucesso), sempre acompanhada de ícone ou texto.

Se o pedido for "system design" no sentido de arquitetura de software, esta skill não se aplica.

## Arquivos

| Arquivo | Para quê |
|---|---|
| `assets/tokens.css` | Variáveis: cores semânticas claro/escuro, tipografia, raios, espaço, movimento |
| `assets/componentes.css` | Botão (4 variantes + estados), campo, cartão, selo, link, esfera, ondas, foco |
| `assets/ondas.svg` | Linhas onduladas prontas (herdam `currentColor`) |
| `assets/exemplo.html` | Página completa e autocontida; ponto de partida e referência visual |
| `scripts/gerar_ondas.py` | Gera novas ondas (`--linhas`, `--seed`, `--w`, `--h`) |
| `scripts/verificar_contraste.py` | Valida os pares de contraste WCAG dos tokens nos dois temas |
| `references/guia.md` | Regras detalhadas de botões, affordance, acessibilidade e composição |

Leia `references/guia.md` antes de criar componentes novos ou fugir dos padrões.

## Fluxo

1. Copie `tokens.css` e `componentes.css` para o projeto (ou cole inline em HTML único). Carregue a fonte Manrope (300–700); o fallback já está no token `--font`.
2. Use **apenas tokens semânticos** (`--bg`, `--fg`, `--border-ui`, `--primary`…). Nunca use os primitivos `--n-*` nem hex solto nos componentes: é o que mantém os dois temas coerentes.
3. Tema: sem atributo, segue o sistema; `data-theme="light|dark"` em `<html>` força. Em qualquer elemento, `data-theme="dark"` cria uma ilha escura (o hero do exemplo faz isso). O alternador do `exemplo.html` mostra o padrão com `aria-pressed`.
4. Monte a interface com as classes: `.btn`, `.btn--primary`, `.btn--ghost`, `.btn--danger`, `.btn--sm`, `.input`, `.card`, `.badge`, `.link`, `.esfera`, `.ondas`.
5. Se alterar qualquer token de cor, rode `python scripts/verificar_contraste.py assets/tokens.css`. Só entregue com saída `exit=0`.
6. Antes de entregar, navegue só com Tab nos dois temas: todo controle precisa mostrar o anel de foco.

## Regras inegociáveis

- **Contraste:** texto ≥ 4.5:1; borda de controle, ícone e anel de foco ≥ 3:1 (WCAG 1.4.3 e 1.4.11). Bordas decorativas (`--hairline`) não carregam significado.
- **Affordance sem depender de cor:** primário = preenchido + sombra elevada; secundário = contorno visível de 1.5px; terciário = sempre sublinhado; desabilitado = contorno tracejado, nunca só opacidade.
- **Alvo de toque:** mínimo 44px de altura (`--tap`); versão `--sm` só em contextos densos com mouse.
- **Uma ação primária por tela.** Rótulos são verbos específicos ("Salvar alterações"), nunca "Enviar" ou "Clique aqui".
- **Texto sobre as ondas** exige o véu `.veu` (gradiente do fundo) para manter 4.5:1.
- **Movimento** só responde a ação do usuário; `prefers-reduced-motion` já é respeitado em `.btn`.
- **Fundo de página, cartões e botões** nunca em preto ou branco puro: use os tokens (porcelana `#EFEFEC` / grafite `#0B0B0B`).

## Ao aplicar em um pedido

- Landing page ou app: use o hero escuro com esfera e ondas como único momento ousado; o resto fica silencioso (cartões em `--surface`, títulos em peso 300, corpo em 400).
- Projeto existente (React, Tailwind, etc.): mapeie os tokens como variáveis CSS e mantenha os nomes semânticos; não recrie as cores.
- Auditoria: rode o verificador, liste pares reprovados com a razão obtida e proponha o token corrigido.

## Diretrizes do Projeto (Extensão Penumbra + Liquid Glass Mostarda)

- **Tipografia:** `Bricolage Grotesque` para títulos e `Roboto Mono` para o corpo de texto.
- **Botões Liquid Glass (sem drop shadow):** nenhum botão deve ter `drop-shadow` / sombra externa; manter apenas brilho especular interno e contorno translúcido com affordance clara (contorno tracejado no estado desabilitado, alvo mínimo `44px`, anel de foco `≥ 3:1`).
- **Hover em Mostarda:** o estado `:hover` dos botões e ações interativas deve usar **mostarda** (`#d4a017` / `#e0ab16`) com texto escuro `#151514` (contraste WCAG AAA).
- **Botões minimalistas só com ícone:** ícones minimalistas (`strokeWidth={1.5}`), exibindo **apenas o ícone** em repouso e revelando a legenda inline ao passar o mouse por cima (ou focar via teclado).
- **Hero interativo (Folder nas ondas):** substituir a esfera decorativa por um ícone **Folder** interativo de mesmo porte sobre as ondas SVG — com affordance clara, caminhando pelas ondas ao clicar e, ao ser arrastado, revelando a frase de valor com transição *slide out para a direita*.
- **Composição da Landing Page:** barra de progresso sutil em mostarda (`2px`) nos slides do carrossel, indicador discreto de scroll e micro-prova minimalista (`100% LOCAL · ATÉ 35.000 IMAGENS · ZERO UPLOAD`).