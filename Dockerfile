FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY src ./src
ENV PORT=3000
ENV DATA_DIR=/data
EXPOSE 3000
CMD ["node", "src/index.js"]
