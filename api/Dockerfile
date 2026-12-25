# Imagem dos serviços Rust. O contexto é a pasta do serviço e BIN é o nome do binário:
#   docker build -f api/Dockerfile --build-arg BIN=buildsframe-api api/back
#   docker build -f api/Dockerfile --build-arg BIN=data_warframe api/data_warframe
FROM rust:1.100-bookworm AS build
ARG BIN
WORKDIR /app

# Cache das dependências: compila um projeto vazio com o mesmo Cargo.toml/Cargo.lock
COPY Cargo.toml Cargo.lock ./
RUN mkdir src && echo 'fn main() {}' > src/main.rs && touch src/lib.rs \
    && cargo build --release --locked \
    && rm -rf src

COPY migrations ./migrations
COPY src ./src
# toca nos fontes para o cargo recompilar o código de verdade
RUN touch src/main.rs src/lib.rs \
    && cargo build --release --locked \
    && cp "target/release/$BIN" /servico

FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 app
COPY --from=build /servico /usr/local/bin/servico
USER app
CMD ["servico"]
