# --- Whisper (transcribe los videos y audios importados) -----------------------------------
# Se compila UNA vez (la primera actualizacion tarda ~10-15 min) y Docker lo guarda en cache.
# Si algo falla aqui, el copiloto igual se instala: solo quedan desactivados los videos.
FROM alpine:3.20 AS whisper
RUN apk add --no-cache git cmake make g++ linux-headers curl
RUN mkdir -p /out && ( \
      git clone --depth 1 --branch v1.7.4 https://github.com/ggml-org/whisper.cpp /w \
      && cd /w \
      && cmake -B build -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_OPENMP=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=OFF \
      && cmake --build build -j2 --config Release \
      && ( cp build/bin/whisper-cli /out/whisper-cli 2>/dev/null || cp build/bin/main /out/whisper-cli ) \
      && curl -fL --retry 3 -o /out/ggml-small.bin https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin \
    ) || echo "AVISO: no se pudo preparar Whisper; los videos quedaran desactivados"

# --- Copiloto ------------------------------------------------------------------------------
FROM node:22-alpine
RUN apk add --no-cache ffmpeg libstdc++
COPY --from=whisper /out/ /opt/whisper/
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY src ./src
ENV NODE_ENV=production PUBLIC_DIR=/app/public PORT=3000
USER node
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "src/server.js"]
