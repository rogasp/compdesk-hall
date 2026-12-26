# SPDX-License-Identifier: GPL-3.0-or-later
# The hall program for a computer without a screen, such as a Raspberry Pi (64-bit), or any
# computer with Docker. No packages are installed: it is Node and this repository's source.
#   docker build -t compdesk-hall .
# Docker Official Image, all platforms, 2026-12-26 (Node 24 LTS).
FROM node:24-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202
WORKDIR /app
COPY LICENSE README.md package.json ./
COPY docs ./docs
COPY src ./src
COPY vendor ./vendor
RUN install -d -o node -g node /data
USER node
VOLUME /data
# Listening mode. JudoShiai mode: node --import ./src/hooks.ts src/main.ts --data /data
CMD ["node", "src/followMain.ts", "--data", "/data"]
# Any answer will do: without the code it is 401, and the program is alive.
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:4380/').then(() => process.exit(0), () => process.exit(1))"]
