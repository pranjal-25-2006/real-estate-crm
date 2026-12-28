FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev && mkdir -p data && chown node data
USER node
ENV HOST=0.0.0.0 PORT=8787 DB_PATH=/app/data/plotline.db
VOLUME /app/data
EXPOSE 8787
CMD ["npm", "start"]
