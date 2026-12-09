# Dataset Scanner

Plataforma web **Local-First** para auditoria, saneamento interativo e particionamento **Holdout** de datasets de Visão Computacional no padrão **YOLO** — processa até **35.000 imagens** diretamente no navegador, sem envio de dados para servidores externos.

## Funcionalidades

- **Ingestão local sem estouro de RAM:** leitura via *File System Access API* (`showDirectoryPicker`) com fallback `webkitdirectory`, suportando `images/` + `labels/` ou subpastas por classe (`<classe>/images/` + `<classe>/labels/`), além de `classes.txt` e `data.yaml`.
- **Diagnóstico paralelo em Rust/Wasm:** pool de *Web Workers* (`Comlink`) para detectar imagens corrompidas (magic bytes), órfãs, sem anotação, duplicatas perceptuais (`dHash` 64-bit + *BK-Tree*), múltiplas classes e desbalanceamento.
- **Galeria virtualizada e saneamento:** renderização com `@tanstack/react-virtual`, miniaturas sob demanda (`createImageBitmap`), edição de classe e exclusão sincronizada de imagem + `.txt`.
- **Particionamento e exportação Holdout:** split estratificado por classe ou aleatório (`70/15/15`, `80/10/10` ou customizado), prévia por classe e exportação em stream para pasta local e/ou `holdout.zip` (`fflate`), com opção de cancelamento.

## Stack

- **Frontend:** React 19, Vite 6, TypeScript, Tailwind CSS v3, Lucide React, `@tanstack/react-virtual`
- **Motor:** Rust + WebAssembly (`wasm-pack` / `wasm-bindgen`), Web Workers + `Comlink`, `fflate`
- **Container:** Docker multi-stage (Rust/Wasm + Node/Vite + Nginx)

---

## Como Rodar com Docker

Não é necessário instalar Node.js ou Rust localmente.

### Docker Compose (recomendado)

```bash
docker compose up --build -d
```

Acesse `http://localhost:8080` (recomendado Chrome, Edge ou Brave para a *File System Access API*).

Para usar outra porta ou encerrar:

```powershell
# PowerShell (alterar porta)
$env:PORT=3000; docker compose up --build -d
```

```bash
# Bash (alterar porta)
PORT=3000 docker compose up --build -d

# Encerrar
docker compose down
```

### Docker CLI

```bash
docker build -t dataset-scanner:latest .
docker run -d --name dataset-scanner -p 8080:80 dataset-scanner:latest
```

---

## Como Rodar Localmente

**Pré-requisitos:** Node.js `>= 20`, Rust (target `wasm32-unknown-unknown`) e `wasm-pack`.

```bash
npm install
npm run wasm:build   # compila o motor Rust/Wasm em wasm-core/pkg/
npm run dev          # servidor de desenvolvimento
```

Para build de produção:

```bash
npm run build
npm run preview
```

---

## Estrutura do Dataset (YOLO)

```text
Entrada:                         Saída (holdout/):
meu-dataset/                     holdout/
├── classes.txt (ou data.yaml)   ├── classes.txt (ou data.yaml)
├── images/                      ├── images/{train,val,test}/
└── labels/                      └── labels/{train,val,test}/
```

*(Na entrada, também são aceitas subpastas por classe: `<classe>/images/` e `<classe>/labels/`.)*

## Compatibilidade de Navegadores

- **Chrome / Edge / Brave:** suporte completo (leitura por ponteiros, edição/exclusão em disco e exportação local ou `.zip`).
- **Firefox / Safari:** modo de compatibilidade automático (leitura via `webkitdirectory`, edições em memória e exportação em `holdout.zip`).

## Estrutura do Projeto

```text
dataset-scanner/
├── config/                  # Configurações TypeScript (tsconfig.app.json, tsconfig.node.json)
├── src/                     # Frontend React/TS (components, io, workers, wasm/bridge.ts)
├── wasm-core/               # Crate Rust compilado para WebAssembly
├── Dockerfile               # Build multi-stage (Wasm + Vite + Nginx)
├── docker-compose.yml       # Orquestração local
└── nginx.conf               # Configuração SPA e MIME .wasm
```
