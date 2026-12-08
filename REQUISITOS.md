# Documento de Requisitos de Software (SRS)

**Projeto:** Plataforma Online de Análise e Preparação de Datasets para Visão Computacional

**Versão:** 1.2 (MVP — Foco em Holdout, Padrão YOLO, Escala 35k Imagens e Stack Híbrida TS + Rust/Wasm)

**Data:** Dezembro de 2026

## 1. Visão Geral do Produto

Plataforma web voltada para engenheiros de Machine Learning e cientistas de dados realizarem auditoria, saneamento e particionamento de datasets de Visão Computacional antes do treinamento de modelos.

Nesta versão (v1.2), o sistema foca exclusivamente no protocolo de validação **Holdout** e no padrão de anotação **YOLO** (arquivos `.txt` pareados com imagens), dimensionado para processar com fluidez datasets de até **35.000 imagens** diretamente no navegador do usuário, sem gargalos de rede ou estouro de memória RAM.

## 2. Fluxo Principal do Usuário

1. **Ingestão de Dados:** O usuário seleciona a pasta raiz local contendo as subpastas `images/` e `labels/` (ou estrutura organizada por pastas de classes).

2. **Seleção de Categoria de Análise:** O usuário seleciona a categoria **Holdout**.

3. **Configuração de Parâmetros e Saída:** O usuário define o critério de divisão (por classe ou raiz), as proporções do split e o destino da exportação (diretório local e/ou arquivo `.zip`).

4. **Execução e Diagnóstico:** O sistema processa o dataset em paralelo e exibe o relatório de auditoria e inconsistências.

5. **Saneamento Interativo:** O usuário resolve conflitos diretamente na interface (ex: movendo imagens entre pastas de classes com atualização automática das labels).

6. **Exportação:** O sistema grava a estrutura final padronizada diretamente no destino selecionado via *streams*.

## 3. Requisitos Funcionais (RF)

### Módulo 1: Upload e Reconhecimento YOLO

* **RF01 – Seleção de Diretório Local:** O sistema deve permitir a seleção de um diretório raiz local contendo obrigatoriamente os diretórios `images/` e `labels/`, obtendo referências aos arquivos sem carregá-los integralmente na memória RAM.

* **RF02 – Detecção de Formatos YOLO:** O sistema deve reconhecer extensões padrão de imagem (`.jpg`, `.jpeg`, `.png`, `.bmp`, `.webp`) e arquivos de anotação no padrão YOLO (`.txt`), além de arquivos opcionais de mapeamento de classes (`classes.txt` ou `data.yaml`).

### Módulo 2: Configuração da Categoria "Holdout"

* **RF03 – Seleção de Categoria:** O sistema deve exibir a categoria **Holdout** com seus respectivos controles de configuração.

* **RF04 – Campo 1: Modo de Particionamento (Checkbox / Radio):**

  * **Opção A:** *Split estratificado por classe* (mantém a mesma proporção de cada classe nas partições de treino, validação e teste).

  * **Opção B:** *Split aleatório pelo diretório raiz* (particiona os arquivos aleatoriamente sem considerar a distribuição de classes).

* **RF05 – Campo 2: Proporção do Split (Menu Dropdown):**

  * Opções pré-definidas: `70% / 15% / 15%` (Treino / Validação / Teste) e `80% / 10% / 10%`.

  * Opção dinâmica: `Outro (Configuração Manual)` — ao selecionar, exibe três campos numéricos editáveis cujos valores devem somar exatamente `100%`.

* **RF06 – Botão Executar:** Aciona a varredura de diagnóstico e o processamento do dataset. Deve permanecer desabilitado até que a pasta de entrada seja válida, as porcentagens somem `100%` e haja ao menos um destino de saída configurado (RF13 ou RF14).

### Módulo 3: Motor de Diagnóstico (Auditoria de Qualidade)

Ao acionar "Executar", o sistema deve avaliar e responder às seguintes questões:

* **RF07 – Análise de Balanceamento:** Contabilizar imagens e instâncias (bounding boxes) por classe, emitindo alertas visuais caso exista desbalanceamento severo entre as classes.

* **RF08 – Validação de Legibilidade:** Verificar se todas as imagens em `images/` possuem cabeçalhos válidos e são decodificáveis (identificando arquivos corrompidos ou com 0 bytes).

* **RF09 – Integridade Cruzada (Imagens vs. Labels):**

  * Identificar **imagens órfãs** (arquivo em `images/` sem `.txt` correspondente em `labels/`).

  * Identificar **labels órfãs** (arquivo `.txt` em `labels/` sem imagem correspondente em `images/`).

  * Identificar **imagens sem anotação** (par imagem + `.txt` existe, porém o `.txt` possui 0 linhas).

* **RF10 – Detecção de Duplicidade e Multi-classe:**

  * Detectar imagens idênticas ou visualmente duplicadas (via *perceptual hashing*).

  * Sinalizar arquivos `.txt` que contenham anotações de múltiplas classes distintas na mesma imagem.

### Módulo 4: Resolução Interativa de Conflitos

* **RF11 – Movimentação de Imagens entre Classes:** Na visualização de diagnóstico/conflitos, caso o dataset esteja organizado por pastas de classes, o usuário deve poder mover uma imagem de uma pasta de classe para outra.

* **RF12 – Acoplamento Automático Imagem-Label (YOLO):** Ao mover uma imagem para outra pasta de classe (RF11), o sistema deve mover automaticamente o arquivo `.txt` correspondente para a pasta `labels/` de destino e oferecer a atualização automática do ID da classe no início das linhas do `.txt` para corresponder à nova classe.

### Módulo 5: Configuração e Exportação de Saída

* **RF13 – Seleção de Diretório Local de Saída:** O sistema deve permitir que o usuário selecione uma pasta local em seu computador para gravação direta do resultado.

* **RF14 – Opção de Exportação Compactada (`.zip`):** O sistema deve disponibilizar um checkbox (*"Exportar também em .zip"*).

* **RF15 – Regra de Fallback para `.zip`:** Caso o checkbox de `.zip` (RF14) esteja marcado e nenhum diretório local tenha sido selecionado (RF13), o sistema deve permitir a execução e realizar apenas o download do arquivo `holdout.zip`.

* **RF16 – Estrutura de Diretórios YOLO de Saída:** O resultado exportado (tanto no diretório local quanto no `.zip`) deve seguir rigorosamente a hierarquia abaixo, copiando também `classes.txt` ou `data.yaml` para a raiz de `holdout/` caso existam:

  ```text
  holdout/
  ├── images/
  │   ├── train/
  │   ├── val/
  │   └── test/
  └── labels/
      ├── train/
      ├── val/
      └── test/
  ```

## 4. Requisitos Não Funcionais (RNF)

* **RNF01 – Capacidade e Desempenho:** O sistema deve suportar datasets de até **35.000 imagens** (aprox. 15 GB a 70 GB em disco), concluindo a auditoria de metadados, validação de cabeçalhos e cálculo de hashes em menos de 10 segundos em hardware moderno, utilizando processamento paralelo em múltiplas *threads* e barra de progresso em tempo real.

* **RNF02 – Compatibilidade de Navegador e Fallback de I/O:** A gravação direta em diretório local (RF13) deve utilizar a *File System Access API* (navegadores baseados em Chromium). Em navegadores sem suporte a escrita direta em diretório (ex: Firefox, Safari), o sistema deve realizar fallback automático para seleção via `webkitdirectory` na entrada e exportação obrigatória via *stream* `.zip` (RF15), exibindo aviso informativo ao usuário.

* **RNF03 – Privacidade e Processamento Local:** Todo o processamento de leitura, validação e particionamento deve ocorrer localmente no dispositivo do usuário (*Client-Side*), sem envio de imagens para servidores externos.

* **RNF04 – Virtualização e Gerenciamento de Memória na UI:** A galeria de inspeção de conflitos (RF11) deve utilizar renderização virtualizada (*windowing*), mantendo no DOM apenas os elementos visíveis na área de rolagem (*viewport*) mais uma margem mínima de buffer (máximo de 30 a 50 cards simultâneos). Miniaturas devem ser decodificadas em baixa resolução (largura máxima de `256px`) sob demanda e ter seus buffers de memória (`ImageBitmap` / `ObjectURL`) liberados imediatamente ao saírem da tela.

## 5. Stack Tecnológica e Arquitetura Oficial

Para atingir a performance e a previsibilidade de memória exigidas para 35.000 imagens (`RNF01` e `RNF04`), o projeto adota oficialmente uma **Stack Híbrida Local-First (TypeScript + Rust/WebAssembly)** dividida em três camadas:

| Camada | Tecnologias Oficiais | Responsabilidade e Justificativa Técnica |
| :--- | :--- | :--- |
| **1. Interface, Estado e Acesso ao Disco** | **React** (via **Vite**) + **TypeScript** + **Tailwind CSS**<br>• **`TanStack Virtual`**<br>• **`File System Access API`** | • Gerencia a UI reativa e as chamadas nativas do navegador (`showDirectoryPicker`) para leitura e gravação direta em disco sem tráfego de rede.<br>• `TanStack Virtual` garante renderização em janela (windowing) na galeria de conflitos, mantendo o uso de RAM da aba abaixo de 500 MB. |
| **2. Motor de Auditoria e Particionamento** | **Rust** compilado para **WebAssembly (`wasm-pack` / `wasm-bindgen`)**<br>• **Web Workers** + **`Comlink`**<br>• Crates: `image`, `img_hash` | • Executa em *pool* paralelo de *Web Workers* escalonado por `navigator.hardwareConcurrency`.<br>• Realiza validação de cabeçalhos binários (*magic bytes*), cálculo de *perceptual hash* (`dHash` 64-bit), indexação em *BK-Tree* (~280 KB de RAM para 35k imagens), parsing dos `.txt` YOLO e cálculo estratificado do Holdout sem pausas de *Garbage Collector*. |
| **3. Pipeline de Miniaturas e Empacotamento** | **`createImageBitmap`** (Web API)<br>• **`fflate`** (TypeScript) | • Decodifica miniaturas (`resizeWidth: 256`) sob demanda nos *Workers* apenas para os cards visíveis no *viewport*, liberando memória imediatamente via `bitmap.close()`.<br>• `fflate` gera o `holdout.zip` via *streaming* sem recompressão (`level: 0`), evitando gasto desnecessário de CPU/RAM com imagens já compactadas. |

## 6. Matriz de Critérios de Aceite (QA)

### 6.1. Upload e Estrutura YOLO

| ID | Cenário | Critério de Aceite |
| :--- | :--- | :--- |
| **CA-01** | Upload de estrutura válida | **Dado** que o usuário seleciona uma pasta raiz contendo `images/` e `labels/`, **quando** a leitura inicial finalizar, **então** o sistema deve mapear os ponteiros dos arquivos e habilitar a categoria Holdout. |
| **CA-02** | Upload de estrutura inválida | **Dado** que o usuário seleciona uma pasta sem `images/` ou sem `labels/`, **quando** o sistema validar a raiz, **então** deve bloquear o avanço e exibir mensagem indicando a ausência dos diretórios obrigatórios. |
| **CA-03** | Leitura de classes YOLO | **Dado** que existem arquivos `.txt` em `labels/`, **quando** o sistema ler o dataset, **então** deve extrair os IDs numéricos das classes e vinculá-los aos nomes em `classes.txt` / `data.yaml` (ou nomear como `Class 0`, `Class 1`, etc., na ausência do arquivo). |

### 6.2. Configuração do Holdout

| ID | Cenário | Critério de Aceite |
| :--- | :--- | :--- |
| **CA-04** | Seleção de split pré-definido | **Dado** que o usuário seleciona `70/15/15` ou `80/10/10` no dropdown, **quando** o modo de split (classe ou raiz) e um destino de saída estiverem definidos, **então** o botão **"Executar"** deve ficar habilitado. |
| **CA-05** | Configuração manual válida | **Dado** que o usuário seleciona `Outro` no dropdown, **quando** preencher os três campos numéricos com soma igual a `100` (ex: `70`, `20`, `10`), **então** o sistema deve validar a proporção como correta. |
| **CA-06** | Configuração manual inválida | **Dado** que o usuário seleciona `Outro`, **quando** a soma dos três campos for diferente de `100`, **então** o botão **"Executar"** deve permanecer desabilitado e exibir alerta indicando que a soma deve ser 100%. |

### 6.3. Motor de Diagnóstico

| ID | Cenário | Critério de Aceite |
| :--- | :--- | :--- |
| **CA-07** | Detecção de imagem corrompida | **Dado** que existe um arquivo em `images/` corrompido ou com 0 bytes, **quando** clicar em "Executar", **então** o sistema deve listá-lo na seção *"Imagens Ilegíveis"* e excluí-lo do split final. |
| **CA-08** | Conflito de pareamento (Órfãos) | **Dado** que existe uma imagem sem `.txt` correspondente (ou vice-versa), **quando** clicar em "Executar", **então** o sistema deve listar o arquivo em *"Incompatibilidade Imagem/Label"* indicando o par ausente. |
| **CA-09** | Imagem sem anotação | **Dado** que existe um par imagem + `.txt`, mas o `.txt` está vazio (0 bytes/linhas), **quando** clicar em "Executar", **então** o sistema deve listar o par em *"Imagens sem Anotação"* para decisão do usuário. |
| **CA-10** | Duplicidade e Multi-classe | **Dado** que existem imagens visualmente duplicadas ou um `.txt` com múltiplos IDs de classes diferentes, **quando** clicar em "Executar", **então** o sistema deve sinalizar esses itens no relatório. |
| **CA-11** | Alerta de desbalanceamento | **Dado** que o dataset possui disparidade acentuada entre o volume de amostras das classes, **quando** o diagnóstico concluir, **então** o sistema deve exibir gráfico/tabela destacando as classes minoritárias. |

### 6.4. Resolução Interativa de Conflitos

| ID | Cenário | Critério de Aceite |
| :--- | :--- | :--- |
| **CA-12** | Movimentação sincronizada | **Dado** que o usuário move `foto_x.jpg` da pasta `classe_A/images/` para `classe_B/images/`, **quando** confirmar a ação, **então** o sistema deve mover automaticamente `foto_x.txt` de `classe_A/labels/` para `classe_B/labels/`. |
| **CA-13** | Atualização do ID no `.txt` | **Dado** que `foto_x.txt` foi movido para `classe_B` (ID `1`), **quando** o `.txt` contiver apenas uma classe, **então** o sistema deve oferecer/executar a substituição do ID antigo pelo novo ID (`1`) nas linhas do arquivo `.txt`. |
| **CA-14** | Movimentação de imagem órfã | **Dado** que o usuário tenta mover uma imagem que não possui `.txt` associado, **quando** acionar a movimentação, **então** o sistema deve alertar sobre a ausência da label e perguntar se deseja criar um `.txt` vazio no destino ou mover apenas a imagem. |

### 6.5. Particionamento, Exportação e Escala

| ID | Cenário | Critério de Aceite |
| :--- | :--- | :--- |
| **CA-15** | Proporção exata por classe | **Dado** que uma classe possui `100` imagens válidas e o split escolhido foi `80/10/10` com *"Split por classe"* marcado, **quando** finalizar, **então** a saída deve conter `80` pares em `train/`, `10` em `val/` e `10` em `test/` para aquela classe. |
| **CA-16** | Exportação apenas local | **Dado** que o usuário selecionou um diretório local de saída e deixou o checkbox `.zip` **desmarcado**, **quando** clicar em "Executar", **então** o sistema deve gravar `holdout/` apenas no diretório local escolhido. |
| **CA-17** | Exportação híbrida (Local + ZIP) | **Dado** que o usuário selecionou um diretório local **e marcou** o checkbox `.zip`, **quando** clicar em "Executar", **então** o sistema deve gravar `holdout/` no diretório local **e** baixar o arquivo `holdout.zip`. |
| **CA-18** | Exportação apenas ZIP (Fallback) | **Dado** que o usuário **não selecionou** diretório local, mas **marcou** o checkbox `.zip`, **quando** clicar em "Executar", **então** o sistema deve processar o dataset e realizar apenas o download de `holdout.zip`. |
| **CA-19** | Bloqueio por ausência de destino | **Dado** que não há diretório local selecionado **e** o checkbox `.zip` está **desmarcado**, **quando** tentar executar, **então** o botão **"Executar"** deve permanecer desabilitado com orientação para escolha de destino. |
| **CA-20** | Integridade da árvore de saída | **Dado** que o processamento concluiu, **quando** o usuário inspecionar `holdout/`, **então** devem existir exatamente `images/train`, `images/val`, `images/test` e `labels/train`, `labels/val`, `labels/test` com pareamento 1:1 entre imagens e `.txt`. |
| **CA-21** | Estabilidade de memória em larga escala | **Dado** um dataset com 35.000 imagens contendo 5.000 conflitos listados na galeria, **quando** o usuário rolar rapidamente por toda a lista de conflitos, **então** o consumo de memória RAM da aba do navegador deve permanecer estável (abaixo de 500 MB) sem engasgos de interface. |