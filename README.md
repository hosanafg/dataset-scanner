# Dataset scanner

Plataforma web **Local-First** para auditoria de qualidade, saneamento interativo e particionamento **Holdout** de datasets de Visão Computacional no padrão **YOLO** — dimensionada para processar até **35.000 imagens** diretamente no navegador, sem envio de dados para servidores externos.

---

## Principais Funcionalidades

- **Ingestão Local sem Estouro de RAM (RF01 / RF02):**
  - Leitura via *File System Access API* (`showDirectoryPicker`) mantendo apenas ponteiros para os arquivos em disco.
  - Fallback automático via `webkitdirectory` para Firefox e Safari.
  - Suporte a estrutura padrão (`images/` + `labels/`) e estrutura organizada por pastas de classes (`<classe>/images/` + `<classe>/labels/`).
  - Reconhecimento automático ou manual de `classes.txt` e `data.yaml` (sem listar `classes.txt` como label órfã).
- **Motor de Diagnóstico Paralelo em Rust/WebAssembly (RF07 – RF10):**
  - Execução em pool de *Web Workers* (`Comlink`) escalonado pelos núcleos disponíveis (`navigator.hardwareConcurrency`) com barra de progresso em tempo real.
  - **Validação de cabeçalhos binários (magic bytes) e dimensões** para detecção de imagens ilegíveis/corrompidas ou com 0 bytes.
  - **Integridade cruzada 1:1:** detecção de imagens órfãs, labels órfãs e imagens sem anotação (`.txt` vazio).
  - **Duplicidade perceptual e multi-classe:** cálculo de `dHash` 64-bit com agrupamento via *BK-Tree* em Rust e detecção de arquivos `.txt` com múltiplas classes.
  - **Análise de balanceamento:** contagem de imagens e instâncias (*bounding boxes*) por classe, cálculo de **Razão máx/mín** e alerta para classes minoritárias.
- **Galeria Virtualizada & Saneamento Interativo (RF11 / RF12 / RNF04):**
  - Renderização virtualizada com `@tanstack/react-virtual` e miniaturas sob demanda via `createImageBitmap` (`resizeWidth: 256`) com descarte imediato (`bitmap.close()`).
  - **Edição de classe:** altera a classe de qualquer imagem atualizando automaticamente o ID no `.txt` YOLO (e movendo o par imagem + label quando organizado por pastas de classes).
  - **Exclusão sincronizada:** remove a imagem e o arquivo `.txt` correspondente com confirmação e feedback visual.
- **Particionamento e Exportação Holdout em Stream (RF03 – RF06 / RF13 – RF16):**
  - Split **estratificado por classe** (alocação exata pelo método do maior resto) ou **aleatório pela raiz**.
  - Proporções pré-definidas (`70/15/15`, `80/10/10`) ou configuração manual validada para soma exata de `100%`.
  - Prévia da distribuição por classe em **Cards** ou **Tabela**.
  - Exportação direta para diretório local, híbrida (local + `.zip`) ou fallback apenas `holdout.zip` via `fflate` com compressão nível `0` (*STORE*), com **botão para interromper a exportação a qualquer momento**.
- **Interface Acessível (WCAG 2.x):**
  - Tema claro e tema escuro alternáveis via *sliding switch*, tipografia `Bricolage Grotesque` (títulos) + `Atkinson Hyperlegible` (texto) e controles em glassmorphism.

---

## Stack Tecnológica

| Camada | Tecnologias |
| :--- | :--- |
| **Interface & Estado** | React 19, Vite 6, TypeScript, Tailwind CSS v3, Lucide React |
| **Virtualização & Miniaturas** | `@tanstack/react-virtual`, `createImageBitmap` (`Canvas 2D`) |
| **Motor de Auditoria & Split** | Rust + WebAssembly (`wasm-pack` / `wasm-bindgen`), crate `image` (`jpeg`, `png`, `bmp`, `webp`), `dHash` 64-bit, `BK-Tree`, Web Workers + `Comlink` |
| **I/O Local & Empacotamento** | File System Access API (`showDirectoryPicker`), fallback `webkitdirectory`, `fflate` (streaming nível 0) |

---

## Estrutura de Diretórios

### Entrada suportada (YOLO)

```text
meu-dataset/
├── classes.txt        # opcional (ou data.yaml; também detectado em labels/classes.txt)
├── images/
│   ├── img_001.jpg
│   └── ...
└── labels/
    ├── img_001.txt
    └── ...
```

*(Também suporta subpastas por classe: `<classe>/images/` e `<classe>/labels/`.)*

### Saída gerada (`holdout/`)

```text
holdout/
├── classes.txt        # ou data.yaml, copiado automaticamente se existir
├── images/
│   ├── train/
│   ├── val/
│   └── test/
└── labels/
    ├── train/
    ├── val/
    └── test/
```

---

## Pré-requisitos

- **Node.js** `>= 20` e **npm**
- **Rust** (com target `wasm32-unknown-unknown`) e **`wasm-pack`** (necessários apenas caso deseje recompilar o módulo `/wasm-core`)

---

## Como Executar Localmente

### 1. Instalar dependências do frontend

```bash
npm install
```

### 2. (Opcional) Compilar e testar o motor Rust/WebAssembly

O pacote compilado em `wasm-core/pkg/` já pode ser gerado/atualizado com:

```bash
# Testes unitários do motor Rust
cd wasm-core && cargo test && cd ..

# Compilação WebAssembly otimizada
npm run wasm:build
```

### 3. Iniciar o servidor de desenvolvimento

```bash
npm run dev
```

Acesse o endereço exibido no terminal (ex.: `http://localhost:5173`).

### 4. Build de produção

```bash
npm run build
npm run preview
```

---

## Compatibilidade de Navegadores

- **Chrome / Edge / Brave (Chromium):** suporte completo — leitura direta por ponteiros, edição/exclusão em disco e exportação direta para diretório local e/ou `holdout.zip`.
- **Firefox / Safari:** modo de compatibilidade automático — leitura via seleção de pasta (`webkitdirectory`), edições/exclusões mantidas em memória durante a sessão e exportação via download de `holdout.zip`.

---

## Estrutura do Projeto

```text
dataset-scanner/
├── wasm-core/               # Crate Rust compilado para WebAssembly
│   ├── src/
│   │   ├── image_audit.rs   # Validação de cabeçalhos (RF08) e dHash 64-bit (RF10)
│   │   ├── bktree.rs        # BK-Tree + Union-Find para duplicidade perceptual
│   │   ├── yolo.rs          # Parser e reescrita de IDs YOLO (RF02 / RF12)
│   │   ├── holdout.rs       # Split estratificado e aleatório exato (RF04 / RF05)
│   │   └── lib.rs           # Exports wasm-bindgen
│   └── pkg/                 # Artefatos .wasm e bindings TS gerados pelo wasm-pack
├── src/
│   ├── io/                  # Scanner local, parser classes.txt/data.yaml, mutações e exportador
│   ├── workers/             # Web Worker Wasm e pool paralelo Comlink
│   ├── components/          # UI (Holdout, Diagnóstico, Galeria Virtualizada, Modais)
│   ├── wasm/bridge.ts       # Ponte tipada TypeScript <-> Rust/Wasm
│   └── App.tsx
└── REQUISITOS.md            # Documento de Requisitos de Software (SRS)
```
