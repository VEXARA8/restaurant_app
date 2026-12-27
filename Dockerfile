FROM node:24-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.js ./
COPY public ./public
ENV NODE_ENV=production PORT=3000
# Set TURSO_DATABASE_URL + TURSO_AUTH_TOKEN for the production database.
EXPOSE 3000
CMD ["node", "server.js"]
