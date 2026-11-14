FROM node:24-alpine

ENV NODE_ENV=production
WORKDIR /app

# Install deps first so this layer is cached unless package*.json changes
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server.js ./
COPY public ./public

# Let the non-root user write state.json (the state backup) in /app
RUN chown node:node /app

USER node
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/stand.html || exit 1

CMD ["node", "server.js"]
