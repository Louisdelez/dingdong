# --- Compilation ---
FROM rust:1-slim-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY migrations ./migrations
RUN cargo build --release --locked

# --- Exécution ---
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 dingdong
WORKDIR /app
COPY --from=build /app/target/release/dingdong /usr/local/bin/dingdong
COPY static ./static
ENV BIND=0.0.0.0:8080 STATIC_DIR=/app/static
USER dingdong
EXPOSE 8080
CMD ["dingdong"]
