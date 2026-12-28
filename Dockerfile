FROM node:22-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev
USER node
ENV HOST=0.0.0.0 PORT=8787
EXPOSE 8787
CMD ["npm", "start"]
