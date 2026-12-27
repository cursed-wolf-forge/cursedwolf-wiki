FROM node:24-bookworm-slim AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json web/.npmrc ./
RUN npm ci --no-audit --no-fund
COPY web/ ./
RUN npm run build

FROM rust:1-bookworm AS server
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY server/ server/
COPY --from=web /src/web/dist web/dist
RUN cargo build --release --locked -p server

# meal-roulette's image copies /wiki out of this one and brings its own Tailscale.
FROM debian:bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates git openssh-client \
 && rm -rf /var/lib/apt/lists/*
COPY --from=server /src/target/release/server /wiki/server
COPY deploy/known_hosts /wiki/known_hosts
COPY hub/ /wiki/hub/
COPY --chmod=755 deploy/start.sh /wiki/start.sh
CMD ["/wiki/server"]
