# syntax=docker/dockerfile:1

# ==============================================================================
# Stage 1: Compila o motor Rust/WebAssembly (wasm-core)
# ==============================================================================
FROM rust:1-slim-bookworm AS wasm-builder

WORKDIR /app/wasm-core

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    && rm -rf /var/lib/apt/lists/* \
    && rustup target add wasm32-unknown-unknown \
    && curl -sSf https://rustwasm.github.io/wasm-pack/installer/init.sh | sh

COPY wasm-core/Cargo.toml wasm-core/Cargo.lock ./
COPY wasm-core/src ./src

RUN wasm-pack build --target web --out-dir pkg --release

# ==============================================================================
# Stage 2: Compila o frontend React + Vite + TypeScript
# ==============================================================================
FROM node:22-alpine AS frontend-builder

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tailwind.config.js postcss.config.js ./
COPY tsconfig.json tsconfig.app.json tsconfig.node.json ./
COPY src ./src
COPY --from=wasm-builder /app/wasm-core/pkg ./wasm-core/pkg

RUN npm run build

# ==============================================================================
# Stage 3: Servidor estático leve (Nginx) com suporte a .wasm e SPA
# ==============================================================================
FROM nginx:1.27-alpine AS runtime

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend-builder /app/dist /usr/share/nginx/html

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
