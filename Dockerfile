FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
# better-sqlite3 уже содержит готовую сборку, без --ignore-scripts npm стал бы компилировать её заново.
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src
COPY public ./public
COPY scripts ./scripts

ENV NODE_ENV=production HOST=0.0.0.0 PORT=3002 DATA_DIR=/app/data
RUN mkdir -p /app/data && chown node:node /app/data
USER node
EXPOSE 3002
CMD ["node", "src/server.js"]
