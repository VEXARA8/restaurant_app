FROM node:24-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
ENV NODE_ENV=production PORT=3000 DATA_DIR=/data
# Attach a persistent volume at /data on your host (Railway Volumes / docker -v).
EXPOSE 3000
CMD ["node", "server.js"]
